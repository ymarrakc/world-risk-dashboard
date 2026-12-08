// Everything the globe can be colored by.
import type { Bins } from './colors'
import { linearBins, quantileBins } from './colors'
import type { Country, IndicatorDef, Meta, PillarId } from './types'
import type { Scored } from './score'

export interface Measure {
  id: string
  label: string
  group: 'Score' | 'Economic' | 'Governance' | 'Conflict & sanctions' | 'Context'
  unit: string
  /** shown in the legend: what "higher" means */
  note: string
  kind: 'score' | 'raw'
  value: (c: Country, scored: Map<string, Scored>) => number | null
  year?: (c: Country) => number | null
  source?: (c: Country) => string | null
}

const PILLAR_LABEL: Record<PillarId, string> = {
  economic: 'Economic pillar',
  governance: 'Governance pillar',
  conflict: 'Conflict & sanctions pillar',
}

const DIRECTION_NOTE: Record<string, string> = {
  higher_worse: 'Higher value = more risk',
  higher_better: 'Higher value = less risk',
  distance_from_target: 'Risk = distance from 2.5% (both directions)',
}

function indicatorMeasure(def: IndicatorDef, group: Measure['group'], scored: boolean): Measure {
  return {
    id: def.id,
    label: def.label,
    group,
    unit: def.unit,
    note: scored ? DIRECTION_NOTE[def.direction ?? 'higher_worse'] : 'Context only: not part of the score',
    kind: 'raw',
    value: (c) => c.indicators[def.id]?.value ?? null,
    year: (c) => c.indicators[def.id]?.year ?? null,
    source: (c) => c.indicators[def.id]?.source ?? null,
  }
}

export function buildMeasures(meta: Meta): Measure[] {
  const out: Measure[] = [
    {
      id: 'overall', label: 'Overall risk score', group: 'Score', unit: 'score', kind: 'score',
      note: '0 = lowest risk, 100 = highest (percentile-based)',
      value: (c, s) => (c.insufficient ? null : s.get(c.iso3)?.overall ?? null),
    },
  ]
  for (const p of meta.pillars) {
    out.push({
      id: `pillar_${p}`, label: PILLAR_LABEL[p], group: 'Score', unit: 'score', kind: 'score',
      note: '0 = lowest risk, 100 = highest (percentile-based)',
      value: (c) => c.pillars[p],
    })
  }
  const groupOf: Record<PillarId, Measure['group']> = {
    economic: 'Economic', governance: 'Governance', conflict: 'Conflict & sanctions',
  }
  for (const def of meta.scored_indicators) out.push(indicatorMeasure(def, groupOf[def.pillar!], true))
  for (const def of meta.context_indicators) out.push(indicatorMeasure(def, 'Context', false))
  return out
}

export function binsFor(m: Measure, countries: Country[], scored: Map<string, Scored>): Bins {
  if (m.kind === 'score') return linearBins(0, 100)
  const vals = countries.map((c) => m.value(c, scored)).filter((v): v is number => v !== null)
  return quantileBins(vals)
}
