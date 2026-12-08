// Everything the globe can be colored by.
import type { Bins, RampId } from './colors'
import { linearBins, quantileBins } from './colors'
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
      value: (c, s) => (c.insufficient ? null : s.get(c.iso3)?.overall ?? null),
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
