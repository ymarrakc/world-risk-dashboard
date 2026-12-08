// Live re-scoring when the weight sliders move. Must match pipeline/transform/score.py:
//   overall = Σ w_p · pillar_p / Σ w_p   over the pillars the country has (missing pillars skipped)
// Ranks: 1 = highest overall; countries flagged "insufficient" are not ranked.
import type { Country, PillarId, Weights } from './types'

export const PILLARS: PillarId[] = ['economic', 'governance', 'conflict']

export function normalizeWeights(w: Weights): Weights {
  const total = PILLARS.reduce((s, p) => s + Math.max(0, w[p] ?? 0), 0)
  if (total <= 0) throw new Error('weights must not all be zero')
  return {
    economic: Math.max(0, w.economic) / total,
    governance: Math.max(0, w.governance) / total,
    conflict: Math.max(0, w.conflict) / total,
  }
}

export function overallScore(pillars: Record<PillarId, number | null>, weights: Weights): number | null {
  const w = normalizeWeights(weights)
  let num = 0
  let den = 0
  for (const p of PILLARS) {
    const v = pillars[p]
    if (v === null || v === undefined || Number.isNaN(v)) continue
    num += w[p] * v
    den += w[p]
  }
  return den > 0 ? num / den : null
}

export interface Scored {
  overall: number | null
  rank: number | null
}

/** Overall score + rank for every country under the given weights. Ties share the lower rank ("min"). */
export function scoreAll(countries: Country[], weights: Weights): Map<string, Scored> {
  const out = new Map<string, Scored>()
  const rankable: { iso3: string; overall: number }[] = []
  for (const c of countries) {
    const overall = overallScore(c.pillars, weights)
    out.set(c.iso3, { overall, rank: null })
    if (!c.insufficient && overall !== null) rankable.push({ iso3: c.iso3, overall })
  }
  rankable.sort((a, b) => b.overall - a.overall)
  let prev: number | null = null
  let prevRank = 0
  rankable.forEach((r, i) => {
    const rank = prev !== null && r.overall === prev ? prevRank : i + 1
    out.get(r.iso3)!.rank = rank
    prev = r.overall
    prevRank = rank
  })
  return out
}
