// A3: one plain line under each pillar score, with the real numbers: how indicator scores become the pillar score.
// No new math: the pillar's raw value is the average of its indicator scores (Geopolitical: of its two sub-scores), and
// the pillar score is that average's percentile among the countries that have the pillar (pipeline/transform/score.py).
import type { Country, Meta, PillarId } from './types'

const f1 = (v: number) => v.toFixed(1)

export function pillarExplain(c: Pick<Country, 'pillars' | 'pillars_raw' | 'indicators' | 'subscores'>, pillar: PillarId, meta: Pick<Meta, 'scored_indicators'>): string | null {
  const raw = c.pillars_raw?.[pillar], score = c.pillars[pillar]
  if (raw == null || score == null) return null
  const then = `That average is higher than ${Math.round(score)}% of countries with this pillar, so the pillar score is ${Math.round(score)}.`
  if (pillar === 'geopolitical') {
    const s = c.subscores?.security, d = c.subscores?.dependency
    if (s == null || d == null) return null
    return `Average of its security (${f1(s)}) and dependency (${f1(d)}) sub-scores: ${f1(raw)}. ${then}`
  }
  const n = meta.scored_indicators.filter((i) => i.pillar === pillar && c.indicators[i.id]?.score != null).length
  return `Average of its ${n} indicator score${n === 1 ? '' : 's'}: ${f1(raw)}. ${then}`
}
