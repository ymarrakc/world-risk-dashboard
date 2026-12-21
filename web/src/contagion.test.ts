// Contagion (linear model): exact checks against a direct solve, convergence, monotonicity, no-data rows, the chokepoint
// seed = the Disruption exposure, channels, spreader and fragility.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ALPHA_MAX, channels, chokepointShock, countryShock, directSolve, inverse, matVec, maxRowSum, noDataSet, runLinear, spectralRadius,
  spreaderFragility, toDense, transmitting, type Matrix, type WFile,
} from './contagion'
import { exposureOf, rankExposure, type ExposureFile } from './disruption'

const load = (f: string) => JSON.parse(readFileSync(join(__dirname, '../public/data/contagion', f), 'utf8')) as WFile
const index = JSON.parse(readFileSync(join(__dirname, '../public/data/contagion/index.json'), 'utf8')) as { networks: { file: string }[] }
const trade = load('W_trade_import.json'), wheat = load('W_commodity_wheat_import.json')
const exposure = JSON.parse(readFileSync(join(__dirname, '../public/data/disruption/exposure.json'), 'utf8')) as ExposureFile
const close = (a: number[], b: number[], tol: number) => a.every((v, i) => Math.abs(v - b[i]) < tol)
// a 3-country fixture: B buys 50% from A; C buys 40% from A and 30% from B; A buys 20% from C
const F: Matrix = [[0, 0, 0.2], [0.5, 0, 0], [0.4, 0.3, 0]]

describe('linear model', () => {
  it('zero shock gives zero impact in every round', () => {
    const r = runLinear(toDense(wheat), new Array(193).fill(0), 0.5)
    expect(r.history.every((x) => x.every((v) => v === 0))).toBe(true)
  })
  it('the iteration matches the direct solve within 1e-6 (fixture, real Trade and wheat)', () => {
    const r = runLinear(F, [1, 0, 0], 0.5)
    expect(close(r.impact, directSolve(F, [1, 0, 0], 0.5), 1e-6)).toBe(true)
    for (const f of [trade, wheat]) {
      const W = toDense(f), s = countryShock(f.nodes, [{ iso3: 'RUS', severity: 1 }, { iso3: 'CHN', severity: 0.5 }])
      const rho = spectralRadius(W)
      for (const a of [0.1, 0.5, 0.9]) {
        const x = runLinear(W, s, a, rho)
        expect(x.converged, `${f.network} ${a}`).toBe(true)
        // stopping at a change below 1e-6 leaves an error of at most 1e-6 * q / (1 - q), q = alpha * rho (a contraction bound);
        // at alpha <= 0.5 that is below 1e-6, at 0.9 on Trade (rho 0.97) it is about 7e-6
        const q = a * rho.rho, tol = Math.max(1e-6, 1e-6 * q / (1 - q) * 1.01)
        expect(close(x.impact, directSolve(W, s, a), tol), `${f.network} ${a} tol ${tol}`).toBe(true)
        if (a <= 0.5) expect(close(x.impact, directSolve(W, s, a), 1e-6), `${f.network} ${a}`).toBe(true)
      }
    }
  })
  it('hand calculation on the fixture: round 1 and the closed form', () => {
    const r = runLinear(F, [1, 0, 0], 0.5)
    expect(r.history[1]).toEqual([1, 0.25, 0.2]) // B: 0.5*0.5*1; C: 0.5*0.4*1
    // closed form: xA = 1 + 0.1 xC, xB = 0.25 xA, xC = 0.2 xA + 0.15 xB -> xA = 1 / (1 - 0.1*(0.2 + 0.0375))
    const xA = 1 / (1 - 0.1 * 0.2375)
    expect(r.impact[0]).toBeCloseTo(xA, 6); expect(r.impact[1]).toBeCloseTo(0.25 * xA, 6); expect(r.impact[2]).toBeCloseTo(0.2375 * xA, 6)
  })
  it('power iteration matches a hand-computed spectral radius (2x2, 3x3)', () => {
    // [[0, 0.5],[0.8, 0]] has eigenvalues ±sqrt(0.4): |lambda| equal, so power iteration may oscillate -> safe bound used
    const two = spectralRadius([[0.3, 0.2], [0.1, 0.4]]) // eigenvalues 0.5 and 0.2
    expect(two.settled).toBe(true); expect(two.rho).toBeCloseTo(0.5, 8)
    const three = spectralRadius([[0.2, 0.1, 0.1], [0.1, 0.2, 0.1], [0.1, 0.1, 0.2]]) // constant row sums 0.4 -> rho = 0.4
    expect(three.rho).toBeCloseTo(0.4, 8)
    const osc = spectralRadius([[0, 0.5], [0.8, 0]])
    expect(osc.rho).toBeLessThanOrEqual(osc.bound); expect(osc.rho).toBeGreaterThanOrEqual(Math.sqrt(0.4) - 1e-9) // safe (upper) value
  })
  it('alpha * rho >= 1 is clamped and returns a warning; real W with alpha <= 0.9 never needs it', () => {
    const W: Matrix = [[0, 1], [1, 0]] // rho = 1 (oscillating: the bound 1 is used)
    const r = runLinear(W, [1, 0], 1.2, spectralRadius(W))
    expect(r.alpha).toBeCloseTo(0.99, 9); expect(r.warning).toMatch(/lowered from 1\.20 to 0\.99/)
    expect(r.impact.every(Number.isFinite)).toBe(true) // bounded (alpha * rho = 0.99 converges slowly, but never blows up)
    for (const e of index.networks) {
      const f = load(e.file), W2 = toDense(f), rho = spectralRadius(W2)
      expect(rho.rho, e.file).toBeLessThanOrEqual(1 + 1e-12)
      expect(runLinear(W2, countryShock(f.nodes, [{ iso3: 'USA', severity: 1 }]), ALPHA_MAX, rho).warning, e.file).toBeNull()
    }
  })
  it('rows of every shipped W sum to at most 1 (web-side check)', () => {
    for (const e of index.networks) expect(maxRowSum(toDense(load(e.file))), e.file).toBeLessThanOrEqual(1 + 1e-12)
  })
  it('monotonic: a higher severity or a higher alpha never lowers any impact', () => {
    const W = toDense(wheat)
    const lo = runLinear(W, countryShock(wheat.nodes, [{ iso3: 'RUS', severity: 0.4 }]), 0.5).impact
    const hiS = runLinear(W, countryShock(wheat.nodes, [{ iso3: 'RUS', severity: 0.8 }]), 0.5).impact
    const hiA = runLinear(W, countryShock(wheat.nodes, [{ iso3: 'RUS', severity: 0.4 }]), 0.8).impact
    expect(hiS.every((v, i) => v >= lo[i] - 1e-12)).toBe(true); expect(hiA.every((v, i) => v >= lo[i] - 1e-12)).toBe(true)
  })
  it('a country with an all-zero row gets only its own shock and is flagged as no data', () => {
    const nd = noDataSet(wheat)
    expect(nd.size).toBeGreaterThan(0)
    const W = toDense(wheat), s = countryShock(wheat.nodes, [{ iso3: 'RUS', severity: 1 }])
    const iso = [...nd][0], i = wheat.nodes.indexOf(iso)
    s[i] = 0.3
    const r = runLinear(W, s, 0.9)
    expect(W[i].every((w) => w === 0)).toBe(true); expect(r.impact[i]).toBeCloseTo(0.3, 12)
  })
  it("a chokepoint shock's round 0 equals the Disruption exposure exactly", () => {
    const cp = { suez: 1 }
    const s = chokepointShock(trade.nodes, exposure, cp)
    const top = rankExposure(exposure, cp).slice(0, 10)
    for (const r of top) expect(s[trade.nodes.indexOf(r.iso3)]).toBe(r.share)
    for (const [iso, c] of Object.entries(exposure.countries)) if (trade.nodes.includes(iso)) expect(s[trade.nodes.indexOf(iso)]).toBe(exposureOf(c, cp, iso).share)
    expect(runLinear(toDense(trade), s, 0.5).history[0]).toEqual(s)
    // the same headline the What if panel shows: Malta first for Suez
    expect(top[0].iso3).toBe('MLT')
  })
  it('channel shares sum to 1 for every country with passed-on impact', () => {
    const W = toDense(wheat), r = runLinear(W, countryShock(wheat.nodes, [{ iso3: 'RUS', severity: 1 }]), 0.5)
    for (let i = 0; i < W.length; i++) {
      if (!(r.passedOn[i] > 1e-12)) continue
      const all = channels(W, r.impact, r.alpha, i, 1000)
      expect(all.reduce((a, c) => a + c.share, 0)).toBeCloseTo(1, 9)
      // and the passed-on part equals the sum of the channel values
      expect(all.reduce((a, c) => a + c.value, 0)).toBeCloseTo(r.passedOn[i], 6)
    }
  })
  it('spreader and fragility equal the column and row sums of a brute-force run (one full shock per origin)', () => {
    const M = inverse(F, 0.5), { spreader, fragility } = spreaderFragility(M)
    const cols = [0, 1, 2].map((j) => directSolve(F, [0, 1, 2].map((k) => (k === j ? 1 : 0)), 0.5))
    for (let j = 0; j < 3; j++) expect(spreader[j]).toBeCloseTo(cols[j].reduce((a, v) => a + v, 0) - 1, 9)
    const all = directSolve(F, [1, 1, 1], 0.5)
    for (let i = 0; i < 3; i++) expect(fragility[i]).toBeCloseTo(all[i] - 1, 9)
    // M times s equals the direct solve
    expect(close(matVec(M, [1, 0, 0]), directSolve(F, [1, 0, 0], 0.5), 1e-12)).toBe(true)
  })
  it('transmitting edges: supplier -> buyer, at least 1% of the largest flow in the round', () => {
    const e = transmitting(F, [1, 0, 0], 0.5)
    expect(e.map((x) => [x.from, x.to])).toEqual([[0, 1], [0, 2]]) // A -> B (0.25), A -> C (0.2)
    expect(e[0].value).toBeCloseTo(0.25, 12)
  })
})

describe('validation helpers', () => {
  it('ranks average ties; Spearman matches hand values', async () => {
    const { ranks, spearman, topOverlap } = await import('./contagion')
    expect(ranks([10, 20, 20, 5])).toEqual([2, 3.5, 3.5, 1])
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1, 12)
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1, 12)
    // d = rank differences (0, -1, 1, 0, 0): 1 - 6*2/(5*24) = 0.9 (no ties, so Pearson on ranks = the classic formula)
    expect(spearman([1, 2, 3, 4, 5], [1, 3, 2, 4, 5])).toBeCloseTo(0.9, 12)
    expect(spearman([1, 1, 1], [1, 2, 3])).toBeNull()
    expect(topOverlap(['a', 'b', 'c', 'd'], [4, 3, 2, 1], [1, 4, 3, 2], 2)).toBe(1) // top2 by a: a,b; by b: b,c
  })
})

describe('cascade (DebtRank-style)', () => {
  it('chain fixture: the rounds match a hand calculation, then it stops', async () => {
    const { runCascade } = await import('./contagion')
    // B buys 50% from A, C buys 40% from B. Shock A = 1.
    const W: Matrix = [[0, 0, 0], [0.5, 0, 0], [0, 0.4, 0]]
    const r = runCascade(W, [1, 0, 0])
    expect(r.history).toEqual([[1, 0, 0], [1, 0.5, 0], [1, 0.5, 0.2], [1, 0.5, 0.2]])
    expect(r.converged).toBe(true); expect(r.transmissions).toEqual([1, 1, 1])
  })
  it('stress never exceeds 1; zero shock gives zero; each country passes stress on at most once (real wheat)', async () => {
    const { runCascade } = await import('./contagion')
    const W = toDense(wheat)
    const r = runCascade(W, countryShock(wheat.nodes, [{ iso3: 'RUS', severity: 1 }, { iso3: 'UKR', severity: 1 }, { iso3: 'USA', severity: 1 }]))
    expect(r.history.every((h) => h.every((v) => v >= 0 && v <= 1 + 1e-12))).toBe(true)
    expect(r.transmissions.every((t) => t <= 1)).toBe(true)
    const z = runCascade(W, new Array(193).fill(0))
    expect(z.impact.every((v) => v === 0)).toBe(true); expect(z.rounds).toBe(0)
  })
  it('a loop does not bounce: A and B buy everything from each other, the hit goes round once', async () => {
    const { runCascade } = await import('./contagion')
    const r = runCascade([[0, 1], [1, 0]], [0.6, 0])
    expect(r.impact).toEqual([1, 0.6]) // A 0.6 (own), B gets 0.6, A gets 0.6 back once (capped at 1), then nobody is active
    expect(r.transmissions).toEqual([1, 1])
  })
})
