// Contagion: a stylized exposure model, not a forecast. Pure functions, plain arrays, no library, no React, no fetch.
// It uses 2024 trade shares and ignores prices, stocks, rerouting and substitution. Never part of the risk score.
//
// Linear model:  x = s + alpha * W * x, iterated x(0) = s, x(t+1) = s + alpha * W * x(t).
//   W[i][j] = share of what country i buys in this network that comes from j (rows sum to at most 1).
//   s[i]    = the shock to country i (a country shock, or the Disruption chokepoint exposure share, unchanged).
//   x[i]    = the total hit to i: its own shock plus alpha times the hits of its suppliers, weighted by how much i
//             depends on each, plus what reaches those suppliers in turn. Each extra step is multiplied by alpha again.
import { exposureOf, type ExposureFile } from './disruption'

export interface WFile {
  network: string; label: string; year: number; normalization: 'import' | 'export'; source: string; source_url: string; license: string
  nodes: string[]; rows: Record<string, [number, number][]>; no_data: string[]; only_non_node_partners: string[]
  row_sum: { min: number | null; median: number | null; max: number | null }
}
export type Matrix = number[][]

// Cap 300 rounds, not 100: Trade's spectral radius is about 0.97, so at alpha 0.9 each round shrinks the change by about
// 0.87 and reaching 1e-6 takes up to about 100 rounds (85 for a Russia + China shock); the margin is logged in AGENT_LOG.
export const TOL = 1e-6, MAX_ROUNDS = 300
export const ALPHA_DEFAULT = 0.5, ALPHA_MIN = 0.1, ALPHA_MAX = 0.9

/** Dense n x n matrix from the sparse file (193 x 193 is small). Countries without a row stay all zero. */
export function toDense(f: Pick<WFile, 'nodes' | 'rows'>): Matrix {
  const n = f.nodes.length, idx = new Map(f.nodes.map((c, k) => [c, k]))
  const W = Array.from({ length: n }, () => new Array<number>(n).fill(0))
  for (const [c, row] of Object.entries(f.rows)) { const i = idx.get(c); if (i == null) continue; for (const [j, w] of row) W[i][j] = w }
  return W
}
/** Countries shown as "no data in this network" (no flows, or flows only with non-node economies). */
export const noDataSet = (f: Pick<WFile, 'no_data' | 'only_non_node_partners'>) => new Set([...f.no_data, ...(f.only_non_node_partners ?? [])])

// ---- shocks ------------------------------------------------------------------------------------------------------
export interface Origin { iso3: string; severity: number }
/** Country shock: s[origin] = severity (clamped to [0, 1]), every other country 0. */
export function countryShock(nodes: string[], origins: Origin[]): number[] {
  const s = new Array<number>(nodes.length).fill(0)
  for (const o of origins) { const i = nodes.indexOf(o.iso3); if (i >= 0) s[i] = Math.min(1, Math.max(0, o.severity)) }
  return s
}
/** Chokepoint shock (Trade): s[i] = the Disruption exposure share of country i, CALLED from disruption.ts (round 0 of the
 *  contagion = exactly what the Disruption map shows). Countries absent from the exposure file get 0. */
export function chokepointShock(nodes: string[], exposure: ExposureFile, cp: Record<string, number>): number[] {
  return nodes.map((iso) => { const c = exposure.countries[iso]; return c ? exposureOf(c, cp, iso).share : 0 })
}

// ---- linear algebra ----------------------------------------------------------------------------------------------
export const matVec = (W: Matrix, x: number[]) => W.map((row) => row.reduce((a, w, j) => (w ? a + w * x[j] : a), 0))
export const maxRowSum = (W: Matrix) => W.reduce((m, row) => Math.max(m, row.reduce((a, w) => a + w, 0)), 0)

/** Spectral radius rho(W) by power iteration (at most 500 steps, tolerance 1e-9), with the exact bound rho <= max row sum.
 *  If the iteration does not settle (it can oscillate on some matrices), the bound is returned as the safe value. */
export function spectralRadius(W: Matrix, maxSteps = 500, tol = 1e-9): { rho: number; bound: number; settled: boolean; steps: number } {
  const n = W.length, bound = maxRowSum(W)
  if (!n || bound === 0) return { rho: 0, bound, settled: true, steps: 0 }
  let x = new Array<number>(n).fill(1 / Math.sqrt(n)), lam = 0
  for (let k = 1; k <= maxSteps; k++) {
    const y = matVec(W, x)
    const norm = Math.hypot(...y)
    if (norm === 0) return { rho: 0, bound, settled: true, steps: k }
    const next = norm // ||W x|| with ||x|| = 1
    x = y.map((v) => v / norm)
    if (Math.abs(next - lam) < tol) return { rho: Math.min(next, bound), bound, settled: true, steps: k }
    lam = next
  }
  return { rho: bound, bound, settled: false, steps: maxSteps }
}

/** Solve (I - alpha W) x = s by Gaussian elimination with partial pivoting. Used by the tests to check the iteration. */
export function directSolve(W: Matrix, s: number[], alpha: number): number[] {
  const n = W.length
  const A = W.map((row, i) => [...row.map((w, j) => (i === j ? 1 : 0) - alpha * w), s[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    if (p !== c) [A[p], A[c]] = [A[c], A[p]]
    const piv = A[c][c]
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / piv
      if (f) for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) { let v = A[r][n]; for (let k = r + 1; k < n; k++) v -= A[r][k] * x[k]; x[r] = v / A[r][r] }
  return x
}

/** M = (I - alpha W)^-1 by Gauss-Jordan with partial pivoting. Column j = the model's answer to a full shock on j. */
export function inverse(W: Matrix, alpha: number): Matrix {
  const n = W.length
  const A = W.map((row, i) => [...row.map((w, j) => (i === j ? 1 : 0) - alpha * w), ...row.map((_, j) => (i === j ? 1 : 0))])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    if (p !== c) [A[p], A[c]] = [A[c], A[p]]
    const piv = A[c][c]
    for (let k = 0; k < 2 * n; k++) A[c][k] /= piv
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = A[r][c]
      if (f) for (let k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k]
    }
  }
  return A.map((row) => row.slice(n))
}

// ---- the model ---------------------------------------------------------------------------------------------------
export interface LinearResult {
  alpha: number; alphaRequested: number; rho: number; rhoSettled: boolean; warning: string | null
  history: number[][]            // x(0) = s, x(1), ... (every round, for the stepper)
  rounds: number; converged: boolean
  impact: number[]; direct: number[]; passedOn: number[]
}
/** Iterate x(t+1) = s + alpha W x(t) until max |change| < 1e-6 or MAX_ROUNDS rounds. If alpha * rho >= 1, alpha is clamped to
 *  0.99 / rho and a warning is returned (with the import normalization this does not happen for alpha <= 0.9). */
export function runLinear(W: Matrix, s: number[], alphaRequested: number, rhoInfo = spectralRadius(W)): LinearResult {
  let alpha = alphaRequested, warning: string | null = null
  if (alpha * rhoInfo.rho >= 1) {
    alpha = 0.99 / rhoInfo.rho
    warning = `The pass-on share was lowered from ${alphaRequested.toFixed(2)} to ${alpha.toFixed(2)} so the model converges (spectral radius ${rhoInfo.rho.toFixed(3)}).`
  }
  const history = [s.slice()]
  let x = s.slice(), converged = false
  for (let t = 0; t < MAX_ROUNDS; t++) {
    const wx = matVec(W, x)
    const next = s.map((v, i) => v + alpha * wx[i])
    const change = next.reduce((m, v, i) => Math.max(m, Math.abs(v - x[i])), 0)
    history.push(next); x = next
    if (change < TOL) { converged = true; break }
  }
  return { alpha, alphaRequested, rho: rhoInfo.rho, rhoSettled: rhoInfo.settled, warning, history, rounds: history.length - 1, converged,
    impact: x, direct: s.slice(), passedOn: x.map((v, i) => v - s[i]) }
}

/** Where i's passed-on impact comes from: c[i][j] = alpha W[i][j] x[j], as shares of the sum over j (largest first). */
export function channels(W: Matrix, x: number[], alpha: number, i: number, top = 5): { j: number; share: number; value: number }[] {
  const c = W[i].map((w, j) => ({ j, value: alpha * w * x[j] })).filter((e) => e.value > 0)
  const sum = c.reduce((a, e) => a + e.value, 0)
  if (!(sum > 0)) return []
  return c.map((e) => ({ ...e, share: e.value / sum })).sort((a, b) => b.share - a.share).slice(0, top)
}

/** Spreader(j) = column sum of M minus 1: total passed-on impact across all countries if j alone gets a full shock.
 *  Fragility(i) = row sum of M minus 1: passed-on impact reaching i if every country gets the same full shock. */
export function spreaderFragility(M: Matrix): { spreader: number[]; fragility: number[] } {
  const n = M.length
  const spreader = new Array<number>(n).fill(0), fragility = new Array<number>(n).fill(0)
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { spreader[j] += M[i][j]; fragility[i] += M[i][j] }
  return { spreader: spreader.map((v) => v - 1), fragility: fragility.map((v) => v - 1) }
}

/** Edges passing on impact in round t (from x(t-1)): flow j -> i = alpha W[i][j] x_prev[j]; kept when at least `share`
 *  (Assumption: 1%) of the largest flow in that round. Returned as supplier -> buyer pairs. */
export function transmitting(W: Matrix, xPrev: number[], alpha: number, share = 0.01): { from: number; to: number; value: number }[] {
  const out: { from: number; to: number; value: number }[] = []
  let max = 0
  for (let i = 0; i < W.length; i++) for (let j = 0; j < W.length; j++) {
    const v = alpha * W[i][j] * xPrev[j]
    if (v > 0 && i !== j) { out.push({ from: j, to: i, value: v }); if (v > max) max = v }
  }
  return out.filter((e) => e.value >= share * max).sort((a, b) => b.value - a.value)
}

/** One plain sentence for the top channel, e.g. "60% of the passed-on impact comes through wheat imports from Russia". */
export function channelSentence(share: number, networkNoun: string, supplierName: string): string {
  return `${Math.round(share * 100)}% of the passed-on impact comes through ${networkNoun} from ${supplierName}`
}

// ---- validation helpers (backtests and the sensitivity sweep) ---------------------------------------------------------
/** Ranks with ties averaged (1 = smallest). */
export function ranks(v: number[]): number[] {
  const idx = v.map((x, i) => [x, i] as [number, number]).sort((a, b) => a[0] - b[0])
  const r = new Array<number>(v.length)
  for (let k = 0; k < idx.length;) {
    let e = k
    while (e + 1 < idx.length && idx[e + 1][0] === idx[k][0]) e++
    const avg = (k + e) / 2 + 1
    for (let m = k; m <= e; m++) r[idx[m][1]] = avg
    k = e + 1
  }
  return r
}
/** Spearman rank correlation: Pearson correlation of the two rank vectors (ties averaged). null if undefined. */
export function spearman(a: number[], b: number[]): number | null {
  if (a.length !== b.length || a.length < 3) return null
  const ra = ranks(a), rb = ranks(b), n = a.length
  const ma = ra.reduce((s, x) => s + x, 0) / n, mb = rb.reduce((s, x) => s + x, 0) / n
  let num = 0, da = 0, db = 0
  for (let i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2 }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : null
}
/** How many of the top k keys by `a` are also in the top k by `b` (ties broken by key, so the result is reproducible). */
export function topOverlap(keys: string[], a: number[], b: number[], k = 10): number {
  const top = (v: number[]) => new Set(keys.map((c, i) => [c, v[i]] as [string, number]).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, k).map((e) => e[0]))
  const A = top(a), B = top(b)
  return [...A].filter((c) => B.has(c)).length
}

// ---- Cascade (DebtRank-style): each country passes its stress on once ------------------------------------------------
// h[i] in [0, 1]; round 0: h = s, the shocked countries are active. In each round the active countries pass their new
// stress dh on once (h_i += W[i][j] * dh_j, capped at 1), then become inactive for good; a country that gets stress for
// the first time becomes active in the next round. Inactive countries can still receive stress but never pass it on.
// Why: in the linear model a hit can cycle (A -> B -> A) and overstate loops; the once-only rule removes that.
export interface CascadeResult extends LinearResult {
  model: 'cascade'
  transmissions: number[]                                    // how often each country passed stress on (0 or 1)
  edgesByRound: { from: number; to: number; value: number }[][] // edgesByRound[t] = transmissions from round t to t + 1
  contrib: Map<number, Map<number, number>>                 // passed-on stress received by i from j, summed over rounds
}
export function runCascade(W: Matrix, s: number[], maxRounds = MAX_ROUNDS): CascadeResult {
  const n = W.length
  let h = s.map((v) => Math.min(1, Math.max(0, v)))
  const state = h.map((v) => (v > 0 ? 'D' : 'U')) as ('U' | 'D' | 'I')[]
  let dh = h.slice()
  const history = [h.slice()], transmissions = new Array<number>(n).fill(0), edgesByRound: { from: number; to: number; value: number }[][] = []
  const contrib = new Map<number, Map<number, number>>()
  for (let t = 0; t < maxRounds && state.includes('D'); t++) {
    const active = state.map((st, j) => (st === 'D' ? j : -1)).filter((j) => j >= 0)
    const next = h.slice(), edges: { from: number; to: number; value: number }[] = []
    for (let i = 0; i < n; i++) {
      let add = 0
      for (const j of active) {
        const v = W[i][j] * dh[j]
        if (v > 0 && i !== j) {
          add += v; edges.push({ from: j, to: i, value: v })
          const m = contrib.get(i) ?? new Map<number, number>(); m.set(j, (m.get(j) ?? 0) + v); contrib.set(i, m)
        }
      }
      next[i] = Math.min(1, h[i] + add)
    }
    for (const j of active) { state[j] = 'I'; transmissions[j]++ }
    const newDh = new Array<number>(n).fill(0)
    for (let i = 0; i < n; i++) if (state[i] === 'U' && next[i] > 0) { state[i] = 'D'; newDh[i] = next[i] - h[i] }
    edgesByRound.push(edges.sort((a, b) => b.value - a.value))
    h = next; dh = newDh; history.push(h.slice())
  }
  return { model: 'cascade', alpha: 1, alphaRequested: 1, rho: 0, rhoSettled: true, warning: null, history, rounds: history.length - 1,
    converged: !state.includes('D'), impact: h, direct: s.slice(), passedOn: h.map((v, i) => v - s[i]), transmissions, edgesByRound, contrib }
}
/** Cascade channels for country i: its received stress by supplier, as shares (largest first). */
export function cascadeChannels(r: CascadeResult, i: number, top = 5): { j: number; share: number; value: number }[] {
  const m = r.contrib.get(i)
  if (!m) return []
  const sum = [...m.values()].reduce((a, v) => a + v, 0)
  return [...m.entries()].map(([j, value]) => ({ j, value, share: value / sum })).sort((a, b) => b.share - a.share).slice(0, top)
}
