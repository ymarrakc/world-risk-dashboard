// Contagion backtests and sensitivity sweep. Runs the TypeScript model on the pipeline's pre-event matrices and observed
// disruption (data/validation/contagion_backtests_input.json). With WRITE_BACKTESTS=1 it writes the results; without, it
// checks that the committed results still match, so they cannot drift silently. Small samples and many causes: the
// numbers describe agreement in ranks, nothing more.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { chokepointShock, countryShock, matVec, runCascade, runLinear, spearman, spectralRadius, toDense, topOverlap, type Origin, type WFile } from './contagion'
import type { ExposureFile } from './disruption'

const VAL = join(__dirname, '../../data/validation')
const INPUT = join(VAL, 'contagion_backtests_input.json')
const OUT = join(VAL, 'contagion_backtests.json'), SENS = join(VAL, 'contagion_sensitivity.json'), CVL = join(VAL, 'contagion_cascade_vs_linear.json')
const PANEL = join(__dirname, '../public/data/contagion/validation.json')
const WRITE = process.env.WRITE_BACKTESTS === '1'
const r4 = (x: number | null) => (x == null ? null : Math.round(x * 1e4) / 1e4)

interface Ev {
  id: string; title: string; status: 'ok' | 'skipped'; reason?: string | null; network?: string; W_year?: number
  shock?: { type: 'countries'; origins: (Origin & { source: string })[] } | { type: 'chokepoint'; cp: Record<string, number>; seed: string }
  W?: Pick<WFile, 'nodes' | 'rows' | 'no_data' | 'only_non_node_partners'>; W_export?: Pick<WFile, 'nodes' | 'rows'>
  observed?: Record<string, number>; observed_def?: string; sources?: { source: string; url: string; license: string }[]; caveats?: string
}

function evaluate(e: Ev, exposure: ExposureFile, alpha = 0.5, W0?: Pick<WFile, 'nodes' | 'rows'>) {
  const Wf = W0 ?? e.W!, nodes = Wf.nodes, W = toDense(Wf)
  const s = e.shock!.type === 'countries' ? countryShock(nodes, e.shock!.origins) : chokepointShock(nodes, exposure, e.shock!.cp)
  const res = runLinear(W, s, alpha, spectralRadius(W))
  const origins = new Set(e.shock!.type === 'countries' ? e.shock!.origins.map((o) => o.iso3) : [])
  const keys = Object.keys(e.observed!).filter((c) => nodes.includes(c) && !origins.has(c)).sort()
  const idx = keys.map((c) => nodes.indexOf(c))
  const model = idx.map((i) => res.impact[i]), obs = keys.map((c) => e.observed![c])
  // first round only: direct dependence on the origins (country shocks) or the Disruption seed itself (chokepoint shocks)
  const first = e.shock!.type === 'countries' ? matVec(W, s) : s
  const firstV = idx.map((i) => first[i])
  const top = (v: number[]) => keys.map((c, k) => [c, v[k]] as [string, number]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map((x) => x[0])
  return { keys, model, res, n: keys.length, spearman: spearman(model, obs), overlap10: topOverlap(keys, model, obs),
    firstRound: { spearman: spearman(firstV, obs), overlap10: topOverlap(keys, firstV, obs) }, modelTop10: top(model), observedTop10: top(obs), rounds: res.rounds }
}

describe.runIf(existsSync(INPUT))('contagion backtests (pre-event W, observed disruption)', () => {
  const input = JSON.parse(readFileSync(INPUT, 'utf8')) as { events: Ev[] }
  const exposure = JSON.parse(readFileSync(join(__dirname, '../public/data/disruption/exposure.json'), 'utf8')) as ExposureFile

  const backtests = input.events.map((e) => {
    if (e.status !== 'ok') return { id: e.id, title: e.title, status: 'skipped', reason: e.reason ?? 'data not available' }
    const r = evaluate(e, exposure)
    return { id: e.id, title: e.title, status: 'ok', network: e.network, W_year: e.W_year, alpha: 0.5, normalization: 'import', n: r.n,
      spearman: r4(r.spearman), overlap10: r.overlap10, first_round: { spearman: r4(r.firstRound.spearman), overlap10: r.firstRound.overlap10 },
      model_top10: r.modelTop10, observed_top10: r.observedTop10, rounds: r.rounds,
      shock: e.shock!.type === 'countries' ? e.shock!.origins.map((o) => ({ iso3: o.iso3, severity: r4(o.severity), source: o.source })) : { chokepoint: e.shock!.cp, seed: e.shock!.seed },
      observed_def: e.observed_def, caveats: e.caveats, sources: e.sources }
  })

  // sensitivity sweep on the wheat 2022 backtest: alpha x normalization, compared with the default run (alpha 0.5, import)
  const wheat = input.events.find((e) => e.id === 'wheat_2022' && e.status === 'ok')
  const sensitivity = wheat ? (() => {
    const base = evaluate(wheat, exposure, 0.5)
    const rows = []
    for (const norm of ['import', 'export'] as const) for (const a of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const r = evaluate(wheat, exposure, a, norm === 'import' ? wheat.W : wheat.W_export)
      rows.push({ alpha: a, normalization: norm, spearman_vs_default: r4(spearman(r.model, base.model)), overlap10_vs_default: topOverlap(base.keys, r.model, base.model),
        spearman_vs_observed: r4(r.spearman), overlap10_vs_observed: r.overlap10 })
    }
    return { event: 'wheat_2022', n: base.n, default: { alpha: 0.5, normalization: 'import' }, rows }
  })() : null

  it('every backtest either ran on enough countries or is marked skipped with a reason', () => {
    for (const b of backtests) {
      if (b.status === 'ok') { expect(b.n, b.id).toBeGreaterThanOrEqual(10); expect(b.spearman, b.id).not.toBeNull() }
      else expect((b as { reason: string }).reason.length).toBeGreaterThan(0)
    }
  })
  it('the backtests use their own matrices from before the event (never the app’s 2024 W), as specified per event', () => {
    // wheat and gas: the year before (2021 for a 2022 event); Ever Given (Mar 2021) and Abqaiq (Sep 2019): that year's
    // annual matrix, the closest the annual data allows
    const want: Record<string, number> = { wheat_2022: 2021, gas_2022: 2021, ever_given: 2021, abqaiq_2019: 2019 }
    for (const e of input.events) if (e.status === 'ok') expect(e.W_year, e.id).toBe(want[e.id])
  })
  it('the sensitivity sweep includes the default run, which matches itself exactly', () => {
    const d = sensitivity!.rows.find((r) => r.alpha === 0.5 && r.normalization === 'import')!
    expect(d.spearman_vs_default).toBe(1); expect(d.overlap10_vs_default).toBe(10)
  })
  it(WRITE ? 'writes the results' : 'committed results still match a fresh run (no silent drift)', () => {
    const doc = { note: 'Contagion backtests: Spearman rank correlation and top-10 overlap between the model (alpha 0.5, import side, pre-event W) and observed disruption. Small samples and many causes; not a validation of causation.', backtests }
    const sens = { note: 'How much the ranking depends on alpha and the normalization (judgment calls).', ...sensitivity }
    if (WRITE) {
      writeFileSync(OUT, JSON.stringify(doc, null, 1) + '\n')
      writeFileSync(SENS, JSON.stringify(sens, null, 1) + '\n')
      writeFileSync(PANEL, JSON.stringify({ note: doc.note, backtests: backtests.map((b) => ({ id: b.id, title: b.title, status: b.status, reason: (b as { reason?: string }).reason ?? null,
        n: (b as { n?: number }).n ?? null, spearman: (b as { spearman?: number | null }).spearman ?? null, overlap10: (b as { overlap10?: number }).overlap10 ?? null,
        first_round: (b as { first_round?: unknown }).first_round ?? null, W_year: (b as { W_year?: number }).W_year ?? null })), sensitivity: sens.rows ?? null }) + '\n')
    }
    expect(JSON.parse(readFileSync(OUT, 'utf8'))).toEqual(JSON.parse(JSON.stringify(doc)))
    expect(JSON.parse(readFileSync(SENS, 'utf8'))).toEqual(JSON.parse(JSON.stringify(sens)))
  })
  it(WRITE ? 'writes cascade vs linear (alpha 0.9) on a wheat shock' : 'cascade vs linear side-by-side still matches', () => {
    // side by side, no claim about which is right: RUS full shock in the shipped 2024 wheat W
    const f = JSON.parse(readFileSync(join(__dirname, '../public/data/contagion/W_commodity_wheat_import.json'), 'utf8')) as WFile
    const W = toDense(f), s = countryShock(f.nodes, [{ iso3: 'RUS', severity: 1 }])
    const lin = runLinear(W, s, 0.9, spectralRadius(W)).impact, cas = runCascade(W, s).impact
    const top = (v: number[]) => f.nodes.map((c, i) => [c, v[i]] as [string, number]).filter(([c]) => c !== 'RUS').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([c, x]) => [c, r4(x)])
    const keys = f.nodes.filter((c) => c !== 'RUS'), li = keys.map((c) => lin[f.nodes.indexOf(c)]), ca = keys.map((c) => cas[f.nodes.indexOf(c)])
    const doc = { note: 'Cascade (DebtRank-style, each country passes stress on once) vs linear (alpha 0.9): Russia full shock, wheat, 2024 W, import side. Side by side; no claim about which is right.',
      linear_top10: top(lin), cascade_top10: top(cas), overlap10: topOverlap(keys, li, ca), spearman: r4(spearman(li, ca)) }
    if (WRITE) writeFileSync(CVL, JSON.stringify(doc, null, 1) + '\n')
    expect(JSON.parse(readFileSync(CVL, 'utf8'))).toEqual(JSON.parse(JSON.stringify(doc)))
  })
})
