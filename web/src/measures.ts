// Everything the globe can be colored by.
import type { Bins, RampId } from './colors'
import { linearBins, quantileBins } from './colors'
import { currencyKind, fxChange } from './profile'
import type { Country, IndicatorDef, Meta, PillarId } from './types'
import type { Scored } from './score'

export interface Measure {
  id: string
  label: string
  group: string
  unit: string
  /** shown in the legend: what "higher" means */
  note: string
  kind: 'score' | 'raw'
  /** which color ramp: risk (high = dark red), risk_reversed (high value = less risk), context */
  ramp: RampId
  value: (c: Country, scored: Map<string, Scored>) => number | null
  /** value used for the color when it differs from the shown value (inflation: distance from target) */
  colorValue?: (c: Country, scored: Map<string, Scored>) => number | null
  /** legend tick prefix, e.g. "±" for a distance */
  tickPrefix?: string
  year?: (c: Country) => number | null
  source?: (c: Country) => string | null
}


const DIRECTION_NOTE: Record<string, string> = {
  higher_worse: 'Higher value = more risk',
  higher_better: 'Higher value = less risk',
  distance_from_target: 'Risk = distance from 2.5% (both directions)',
}

function indicatorMeasure(def: IndicatorDef, group: Measure['group'], scored: boolean, target: number): Measure {
  const value = (c: Country) => c.indicators[def.id]?.value ?? null
  const dist = def.direction === 'distance_from_target'
  return {
    id: def.id,
    label: def.label,
    group,
    unit: def.unit,
    note: scored ? (dist ? `Colored by distance from ${target}% (deflation is a risk too)` : DIRECTION_NOTE[def.direction ?? 'higher_worse']) : 'Context only: not part of the score',
    kind: 'raw',
    ramp: !scored ? 'context' : def.direction === 'higher_better' ? 'risk_reversed' : 'risk',
    value,
    ...(dist ? {
      colorValue: (c: Country) => { const v = value(c); return v === null ? null : Math.abs(v - target) },
      tickPrefix: '±',
    } : {}),
    year: (c) => c.indicators[def.id]?.year ?? null,
    source: (c) => c.indicators[def.id]?.source ?? null,
  }
}

export function buildMeasures(meta: Meta): Measure[] {
  const out: Measure[] = [
    {
      id: 'overall', label: 'Overall risk score', group: 'Score', unit: 'score', kind: 'score', ramp: 'risk',
      note: '0 = lowest risk, 100 = highest (percentile-based)',
      // thin-data countries: the provisional score (hatched on the map); none when even that is missing
      value: (c, s) => (c.insufficient && !s.get(c.iso3)?.thin ? null : s.get(c.iso3)?.overall ?? null),
    },
  ]
  const label = (p: PillarId) => meta.pillar_labels?.[p] ?? p
  for (const p of meta.pillars) {
    out.push({
      id: `pillar_${p}`, label: `${label(p)} pillar`, group: 'Score', unit: 'score', kind: 'score', ramp: 'risk',
      note: '0 = lowest risk, 100 = highest (percentile among countries)',
      value: (c) => c.pillars[p],
    })
  }
  for (const [k, name] of Object.entries(meta.subscores ?? {})) {
    out.push({
      id: `sub_${k}`, label: `${name} (sub-score)`, group: 'Score', unit: 'score', kind: 'score', ramp: 'risk',
      note: k === 'security' ? '0 = no conflict, neighbour war or sanctions; 100 = worst (highest component)'
        : '0 = least dependent, 100 = most (average of percentiles)',
      value: (c) => (c.subscores as Record<string, number | null> | undefined)?.[k] ?? null,
    })
  }
  const groupOf = (p: PillarId) => label(p)
  for (const def of meta.scored_indicators) out.push(indicatorMeasure(def, groupOf(def.pillar!), true, meta.inflation_target))
  for (const def of meta.context_indicators) out.push(indicatorMeasure(def, 'Context', false, meta.inflation_target))
  const ei = meta.scored_indicators.find((d) => d.id === 'energy_imports')
  if (ei) out.push({ ...indicatorMeasure(ei, 'Energy', true, meta.inflation_target), id: 'energy_import_dependence', label: 'Energy import dependence' })
  if (meta.context_indicators.some((d) => d.id === 'fx_rate')) {
    out.push({
      id: 'fx_change_5y', label: 'Currency change vs USD (5-year)', group: 'Context', unit: '%', kind: 'raw', ramp: 'risk_reversed',
      note: 'Change in the currency\'s US-dollar value over 5 years; measures stability, not strength. Euro and US-dollar users: no own trend',
      value: (c) => (currencyKind(c) === 'own' ? fxChange(c.history.fx_rate, 5)?.pct ?? null : null),
      year: (c) => c.indicators.fx_rate?.year ?? null,
      source: (c) => c.indicators.fx_rate?.source ?? null,
    })
  }
  return out
}

export function binsFor(m: Measure, countries: Country[], scored: Map<string, Scored>): Bins {
  if (m.kind === 'score') return linearBins(0, 100)
  const vals = countries.map((c) => colorValueOf(m, c, scored)).filter((v): v is number => v !== null)
  return quantileBins(vals)
}

export function colorValueOf(m: Measure, c: Country, scored: Map<string, Scored>): number | null {
  return (m.colorValue ?? m.value)(c, scored)
}
