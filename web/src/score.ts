// Live re-scoring when the weight sliders move. Must match pipeline/transform/score.py:
//   overall = Σ w_p · P_p / Σ w_p   over the pillars the country has (missing pillars skipped),
//   where P_p is the pillar's percentile among countries (computed in the pipeline).
// Ranks: 1 = LEAST risky (lowest overall), N = riskiest; countries with fewer than 3 of 4 pillars are not ranked.
import type { Country, PillarId, Weights } from './types'

export const PILLARS: PillarId[] = ['economic', 'fiscal', 'governance', 'geopolitical']

export function normalizeWeights(w: Weights): Weights {
  const total = PILLARS.reduce((s, p) => s + Math.max(0, w[p] ?? 0), 0)
  if (total <= 0) throw new Error('weights must not all be zero')
  return Object.fromEntries(PILLARS.map((p) => [p, Math.max(0, w[p] ?? 0) / total])) as Weights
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
  /** thin data: a provisional score (from the pillars available), placed against the official ranks; rank stays null */
  thin?: boolean
  placedRank?: number | null
}

/** Overall score + rank (1 = least risky) for every country under the given weights. Ties share a rank ("min"). */
export function scoreAll(countries: Country[], weights: Weights): Map<string, Scored> {
  const out = new Map<string, Scored>()
  const rankable: { iso3: string; overall: number }[] = []
  for (const c of countries) {
    // fewer than 3 of 4 pillars: no overall score (same rule as the pipeline)
    const overall = c.insufficient ? null : overallScore(c.pillars, weights)
    out.set(c.iso3, { overall, rank: null })
    if (!c.insufficient && overall !== null) rankable.push({ iso3: c.iso3, overall })
  }
  rankable.sort((a, b) => a.overall - b.overall)
  let prev: number | null = null
  let prevRank = 0
  rankable.forEach((r, i) => {
    const rank = prev !== null && r.overall === prev ? prevRank : i + 1
    out.get(r.iso3)!.rank = rank
    prev = r.overall
    prevRank = rank
  })
  // thin-data countries (METHODOLOGY §5): provisional score under the same weights, from the pillars they have (the
  // Geopolitical pillar may be security-only); placed against the official scores, so no official rank moves:
  // placed rank = 1 + the number of ranked countries with a lower score
  const official = rankable.map((r) => r.overall)
  for (const c of countries) {
    if (!c.insufficient || !c.provisional || c.provisional.score == null) continue
    const overall = overallScore(c.provisional.pillars, weights)
    if (overall === null) continue
    out.set(c.iso3, { overall, rank: null, thin: true, placedRank: 1 + official.filter((v) => v < overall).length })
  }
  return out
}
