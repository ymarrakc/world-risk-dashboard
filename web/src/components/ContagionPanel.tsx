// Contagion panel (Networks view, lazy chunk): a stylized exposure model, not a forecast. Shock origins or a chokepoint,
// the pass-on share alpha, Run, a round stepper, the most affected countries with their main channel, and spreader /
// fragility scores. Information only: never part of the risk score.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  cascadeChannels, channelSentence, channels, chokepointShock, countryShock, inverse, runCascade, type CascadeResult, noDataSet, runLinear, spectralRadius, spreaderFragility,
  toDense, transmitting, type LinearResult, type Origin, type WFile,
} from '../contagion'
import { CONTAGION_LABEL, IMPACT_NO_DATA, IMPACT_NONE, IMPACT_NOT_EST, IMPACT_RAMP, impactBinLabels, type ContagionView, type CtgModel } from '../contagionView'
import { contagionBias, COVERAGE_FAILED, loadCoverage, type CoverageFile } from '../coverage'
import { levelLabel, type ExposureFile } from '../disruption'
import { reducedMotion } from '../motion'

export type ShockType = 'countries' | 'chokepoint'
interface Props {
  base: string
  network: string; networkLabel: string
  networks: { id: string; label: string }[]
  setNetwork: (id: string) => void
  nameOf: (iso3: string) => string
  /** countries for the keyboard-accessible "Add origin" field (the graph click is mouse-only) */
  countries: { iso3: string; name: string; full?: string }[]
  origins: Origin[]; setOrigins: (o: Origin[]) => void
  type: ShockType; setType: (t: ShockType) => void
  cp: { id: string; r: number }; setCp: (c: { id: string; r: number }) => void
  alpha: number; setAlpha: (a: number) => void
  model: CtgModel; setModel: (m: CtgModel) => void
  chokepoints: { id: string; name: string }[]
  methodologyUrl: string
  onView: (v: ContagionView | null, caption: { network: string; origin: string; alpha: number; model?: CtgModel } | null) => void
  onOpenCountry: (iso3: string) => void
  /** a ?ctg= link or Back/Forward: run once as soon as the data is there */
  autoRun?: boolean
  onAutoRunDone?: () => void
}

const wCache = new Map<string, Promise<WFile>>()
function loadW(base: string, network: string): Promise<WFile> {
  const key = `${base}|${network}`
  if (!wCache.has(key)) wCache.set(key, fetch(`${base}data/contagion/W_${network}_import.json`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<WFile> })
    .catch((e) => { wCache.delete(key); throw e }))
  return wCache.get(key)!
}
let exposureP: Promise<ExposureFile> | null = null
const loadExposure = (base: string) => (exposureP ??= fetch(`${base}data/disruption/exposure.json`).then((r) => r.json() as Promise<ExposureFile>).catch((e) => { exposureP = null; throw e }))

interface Validation {
  note: string
  backtests: { id: string; title: string; status: string; reason: string | null; n: number | null; spearman: number | null; overlap10: number | null; first_round: { spearman: number | null; overlap10: number } | null; W_year: number | null }[]
  sensitivity: { alpha: number; normalization: string; spearman_vs_default: number | null; overlap10_vs_default: number }[] | null
}
/** "How this was checked": the backtest and sensitivity table from VALIDATION.md, loaded only when opened. */
function Checked({ base }: { base: string }) {
  const [v, setV] = useState<Validation | null>(null)
  const [err, setErr] = useState(false)
  const f = (x: number | null | undefined) => (x == null ? 'n/a' : x.toFixed(2))
  return (
    <details className="ctg-checked" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !v) fetch(`${base}data/contagion/validation.json`).then((r) => r.json()).then(setV).catch(() => setErr(true)) }}>
      <summary>How this was checked</summary>
      {err && <p className="muted ctg-small">The validation table could not be loaded.</p>}
      {v && (
        <>
          <p className="muted ctg-small">Model (α 0.5, matrix from before each event) vs. observed disruption: Spearman rank correlation and how many of the model&apos;s top 10 are in the observed top 10. Small samples and many causes; agreement in ranks only.</p>
          <table className="ctg-table">
            <thead><tr><th className="left">Event</th><th>n</th><th>Spearman</th><th>Top 10</th><th>1st round</th></tr></thead>
            <tbody>{v.backtests.map((b) => b.status === 'ok'
              ? <tr key={b.id}><td className="left">{b.title}</td><td>{b.n}</td><td>{f(b.spearman)}</td><td>{b.overlap10}/10</td><td>{f(b.first_round?.spearman)}</td></tr>
              : <tr key={b.id}><td className="left">{b.title}</td><td colSpan={4} className="muted">Skipped: {b.reason}</td></tr>)}</tbody>
          </table>
          {v.sensitivity && <p className="muted ctg-small">Sensitivity (wheat 2022): with the import side, α from 0.1 to 0.9 keeps the ranking close to the default (Spearman {f(Math.min(...v.sensitivity.filter((r) => r.normalization === 'import').map((r) => r.spearman_vs_default ?? 1)))} or more); the export side gives a different ranking (Spearman about {f(v.sensitivity.find((r) => r.normalization === 'export' && r.alpha === 0.5)?.spearman_vs_default)}).</p>}
        </>
      )}
    </details>
  )
}

const NOUN: Record<string, string> = {
  trade: 'goods imports', commodity_crude_oil: 'crude oil imports', commodity_natural_gas: 'natural gas imports', commodity_coal: 'coal imports',
  commodity_wheat: 'wheat imports', commodity_soybeans: 'soybean imports', commodity_maize: 'maize imports',
}
const fmt = (v: number) => (v >= 0.1 ? v.toFixed(2) : v >= 0.001 ? v.toFixed(3) : v > 0 ? '<0.001' : '0')

export default function ContagionPanel(p: Props) {
  const [W, setW] = useState<{ file: WFile; dense: number[][]; rho: ReturnType<typeof spectralRadius> } | null>(null)
  const [failed, setFailed] = useState(false)
  const [cpFailed, setCpFailed] = useState(false)
  const [exposure, setExposure] = useState<ExposureFile | null>(null)
  const [coverage, setCoverage] = useState<CoverageFile | null>(null)
  const [result, setResult] = useState<{ res: LinearResult | CascadeResult; key: string } | null>(null)
  const [round, setRound] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [focus, setFocus] = useState<string | null>(null)
  const [addText, setAddText] = useState('')
  const timer = useRef<number | null>(null)

  useEffect(() => {
    let live = true
    setW(null); setResult(null); setFailed(false)
    loadW(p.base, p.network).then((f) => { if (!live) return; const dense = toDense(f); setW({ file: f, dense, rho: spectralRadius(dense) }) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [p.base, p.network])
  // the exposure shares and the list of countries without an estimate arrive together: a missing estimate never shows as 0
  useEffect(() => { if (p.type === 'chokepoint' && !exposure) Promise.all([loadExposure(p.base), loadCoverage(p.base)]).then(([e, c]) => { setCoverage(c); setExposure(e); setCpFailed(false) }).catch(() => setCpFailed(true)) }, [p.type, exposure, p.base])

  const isTrade = p.network === 'trade'
  const type: ShockType = isTrade ? p.type : 'countries'
  const cpEstimated = (id: string) => !!exposure?.estimated.includes(id)
  // chokepoint origin: countries whose direct hit has no estimate. The model numbers are not changed, only labelled.
  const unknown = useMemo<Record<string, string>>(() => (type === 'chokepoint' && coverage && exposure
    ? Object.fromEntries((coverage.chokepoints[p.cp.id]?.not_estimated ?? []).filter((r) => exposure.countries[r.iso3]).map((r) => [r.iso3, `${r.reason}. ${contagionBias(r)}`])) : {}), [type, coverage, exposure, p.cp.id])
  const nUnknown = Object.keys(unknown).length
  const over = (coverage?.chokepoints[p.cp.id]?.not_estimated ?? []).filter((r) => r.in_route_group && unknown[r.iso3]).map((r) => p.nameOf(r.iso3)).join(', ')
  const settingsKey = JSON.stringify([p.network, type, p.origins, p.cp, p.model === 'cascade' ? 'cascade' : p.alpha])
  const stale = !!result && result.key !== settingsKey

  const run = () => {
    if (!W) return
    const s = type === 'chokepoint' ? (exposure && cpEstimated(p.cp.id) ? chokepointShock(W.file.nodes, exposure, { [p.cp.id]: p.cp.r }) : null) : countryShock(W.file.nodes, p.origins)
    if (!s || !s.some((v) => v > 0)) return
    const res = p.model === 'cascade' ? runCascade(W.dense, s) : runLinear(W.dense, s, p.alpha, W.rho)
    setResult({ res, key: settingsKey }); setRound(res.rounds); setPlaying(false)
  }
  useEffect(() => {
    if (p.autoRun && W && (type === 'countries' || exposure)) { run(); p.onAutoRunDone?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.autoRun, W, exposure, type])
  const reset = () => { setResult(null); setRound(0); setPlaying(false); p.setOrigins([]); setFocus(null) }

  // spreader and fragility: M = (I - alpha W)^-1 for this network and alpha
  const isCascade = (r: LinearResult | CascadeResult): r is CascadeResult => (r as CascadeResult).model === 'cascade'
  const scores = useMemo(() => (W && result && !isCascade(result.res) ? spreaderFragility(inverse(W.dense, result.res.alpha)) : null), [W, result])
  const noData = useMemo(() => (W ? noDataSet(W.file) : new Set<string>()), [W])

  const originIsos = type === 'countries' ? p.origins.map((o) => o.iso3) : []
  const originText = type === 'chokepoint' ? `${p.chokepoints.find((c) => c.id === p.cp.id)?.name ?? p.cp.id} ${levelLabel(p.cp.r)}` : p.origins.map((o) => p.nameOf(o.iso3)).join(', ') || 'none'

  // what the graph shows for the current round
  useEffect(() => {
    if (!W || !result || stale) { p.onView(null, { network: p.networkLabel, origin: originText, alpha: p.alpha, model: p.model }); return }
    const { res } = result, nodes = W.file.nodes, x = res.history[Math.min(round, res.history.length - 1)]
    const impact: Record<string, number> = {}
    nodes.forEach((c, i) => { if (x[i] > 0 && !(round <= 0 && unknown[c])) impact[c] = x[i] }) // round 0: a partial direct hit is not colored like an estimate
    const edges = round <= 0 ? [] : isCascade(res) ? (() => { const e = res.edgesByRound[round - 1] ?? []; const max = e[0]?.value ?? 0; return e.filter((x) => x.value >= 0.01 * max) })() : transmitting(W.dense, res.history[round - 1], res.alpha)
    const hot = edges.slice(0, 80).map((e) => `${nodes[e.from]}>${nodes[e.to]}`)
    p.onView({ impact, noData: [...noData], origins: originIsos, hot, notEstimated: unknown }, { network: p.networkLabel, origin: originText, alpha: res.alpha, model: isCascade(res) ? 'cascade' : 'linear' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, result, round, stale, originText, p.networkLabel])
  useEffect(() => () => p.onView(null, null), []) // eslint-disable-line react-hooks/exhaustive-deps

  // Play: one round every 450 ms; with reduced motion it jumps to the last round
  useEffect(() => {
    if (!playing || !result) return
    if (reducedMotion()) { setRound(result.res.rounds); setPlaying(false); return }
    timer.current = window.setInterval(() => setRound((r) => { if (r >= result.res.rounds) { setPlaying(false); return r } return r + 1 }), 450)
    return () => { if (timer.current) window.clearInterval(timer.current) }
  }, [playing, result])

  const top = useMemo(() => {
    if (!W || !result) return []
    const { res } = result, nodes = W.file.nodes, r = Math.min(round, res.rounds), x = res.history[r]
    const prev = r > 0 ? res.history[r - 1] : null
    return nodes.map((c, i) => ({ c, i, v: x[i], direct: res.direct[i], passed: x[i] - res.direct[i] }))
      .filter((e) => e.v > 0 && !originIsos.includes(e.c)).sort((a, b) => b.v - a.v).slice(0, 10)
      .map((e) => { const ch = isCascade(res) ? (r > 0 ? cascadeChannels(res, e.i, 1)[0] : undefined) : prev ? channels(W.dense, prev, res.alpha, e.i, 1)[0] : undefined; return { ...e, ch } })
  }, [W, result, round, originIsos])

  const setSeverity = (iso: string, sev: number) => p.setOrigins(p.origins.map((o) => (o.iso3 === iso ? { ...o, severity: sev } : o)))
  const focusIso = focus ?? top[0]?.c ?? null

  return (
    <section className="ctg-panel" aria-label="Contagion">
      <p className="ctg-label" role="note">{CONTAGION_LABEL}</p>
      <div className="ctg-row">
        <label>Network <select value={p.network} onChange={(e) => p.setNetwork(e.target.value)} aria-label="Contagion network">
          {p.networks.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select></label>
      </div>
      <div className="ctg-row">
        <span className="muted">Shock</span>
        <div className="seg" role="group" aria-label="Shock type">
          <button type="button" className={`seg-btn ${type === 'countries' ? 'on' : ''}`} aria-pressed={type === 'countries'} onClick={() => p.setType('countries')}>Countries</button>
          <button type="button" className={`seg-btn ${type === 'chokepoint' ? 'on' : ''}`} aria-pressed={type === 'chokepoint'} disabled={!isTrade}
            title={isTrade ? 'Seed the shock with the Disruption exposure of a chokepoint' : 'Chokepoint shocks run on Trade only in this version'} onClick={() => p.setType('chokepoint')}>Chokepoint</button>
        </div>
      </div>
      {type === 'countries' ? (
        <div className="ctg-origins">
          {p.origins.length === 0 && <p className="muted ctg-small">Click a country in the graph to set the origin of the shock; Shift-click adds or removes more.</p>}
          <input className="ctg-add" list="ctg-countries" placeholder="Add origin…" aria-label="Add an origin country" value={addText}
            onChange={(e) => {
              const v = e.target.value, q = v.trim().toLowerCase(), hit = p.countries.find((c) => c.name.toLowerCase() === q || c.full?.toLowerCase() === q || c.iso3.toLowerCase() === q)
              if (hit) { if (!p.origins.some((o) => o.iso3 === hit.iso3)) p.setOrigins([...p.origins, { iso3: hit.iso3, severity: 1 }]); setAddText('') } else setAddText(v)
            }} />
          <datalist id="ctg-countries">{p.countries.map((c) => <option key={c.iso3} value={c.name} />)}</datalist>
          {p.origins.map((o) => (
            <div key={o.iso3} className="ctg-chip">
              <span className="ctg-chip-name">{p.nameOf(o.iso3)}</span>
              <input type="range" min={0} max={1} step={0.05} value={o.severity} aria-label={`Severity for ${p.nameOf(o.iso3)}`} onChange={(e) => setSeverity(o.iso3, Number(e.target.value))} />
              <span className="ctg-num">{o.severity.toFixed(2)}</span>
              <button type="button" className="icon-btn" aria-label={`Remove ${p.nameOf(o.iso3)}`} onClick={() => p.setOrigins(p.origins.filter((x) => x.iso3 !== o.iso3))}>×</button>
            </div>
          ))}
        </div>
      ) : (
        <div className="ctg-row ctg-cp">
          <select value={p.cp.id} onChange={(e) => p.setCp({ ...p.cp, id: e.target.value })} aria-label="Chokepoint">
            {p.chokepoints.map((c) => <option key={c.id} value={c.id} disabled={!!exposure && !cpEstimated(c.id)}>{c.name}{exposure && !cpEstimated(c.id) ? ' (no estimate)' : ''}</option>)}
          </select>
          <div className="seg" role="group" aria-label="Reduction">
            {[0.25, 0.5, 1].map((r) => <button key={r} type="button" className={`seg-btn ${p.cp.r === r ? 'on' : ''}`} aria-pressed={p.cp.r === r} onClick={() => p.setCp({ ...p.cp, r })}>{r * 100}%</button>)}
          </div>
          {exposure && !cpEstimated(p.cp.id) && <p className="muted ctg-small">No estimate: {exposure.not_estimated[p.cp.id]}</p>}
        </div>
      )}
      <div className="ctg-row">
        <label className="ctg-alpha">Pass-on share α <input type="range" min={0.1} max={0.9} step={0.1} value={p.alpha} disabled={p.model === 'cascade'} onChange={(e) => p.setAlpha(Number(e.target.value))} aria-label="Pass-on share alpha" />
          <span className="ctg-num">{p.alpha.toFixed(1)}</span></label>
      </div>
      <div className="ctg-row">
        <span className="muted">Model</span>
        <div className="seg" role="group" aria-label="Model">
          <button type="button" className={`seg-btn ${p.model === 'linear' ? 'on' : ''}`} aria-pressed={p.model === 'linear'} onClick={() => p.setModel('linear')} title="Each country passes a share α of its total hit on, every round">Linear</button>
          <button type="button" className={`seg-btn ${p.model === 'cascade' ? 'on' : ''}`} aria-pressed={p.model === 'cascade'} onClick={() => p.setModel('cascade')} title="DebtRank-style: each country passes its stress on only once (no loops); α does not apply">Cascade</button>
        </div>
        {p.model === 'cascade' && <span className="muted ctg-small">α does not apply: each country passes its stress on once.</span>}
      </div>
      <div className="ctg-row">
        <button type="button" className="btn-primary" onClick={run} disabled={!W || (type === 'countries' ? !p.origins.length : !(exposure && cpEstimated(p.cp.id)))}>Run</button>
        <button type="button" className="link-btn small" onClick={reset}>Reset</button>
        {stale && <span className="muted ctg-small">Settings changed: press Run</span>}
        {failed && <span className="muted ctg-small">The exposure matrix could not be loaded.</span>}
        {cpFailed && type === 'chokepoint' && !exposure && <span className="muted ctg-small" role="status">{COVERAGE_FAILED}</span>}
      </div>
      {result && !stale && (
        <div className="ctg-stepper" role="group" aria-label="Rounds">
          <button type="button" className="icon-btn" aria-label="Previous round" disabled={round <= 0} onClick={() => { setPlaying(false); setRound(round - 1) }}>‹</button>
          <span className="ctg-round" aria-live="polite">round {round} of {result.res.rounds}</span>
          <button type="button" className="icon-btn" aria-label="Next round" disabled={round >= result.res.rounds} onClick={() => { setPlaying(false); setRound(round + 1) }}>›</button>
          <button type="button" className="link-btn small" onClick={() => { if (!playing && round >= result.res.rounds) setRound(0); setPlaying(!playing) }}>{playing ? 'Pause' : 'Play'}</button>
          {!result.res.converged && <span className="muted ctg-small">stopped at the round limit</span>}
          {isCascade(result.res) && <span className="muted ctg-small">cascade</span>}
        </div>
      )}
      {result?.res.warning && <p className="ctg-warn" role="status">{result.res.warning}</p>}

      <div className="ctg-legend" aria-label="Contagion legend">
        <div className="ctg-legend-title">Impact index, model estimate. Not risk.</div>
        <div className="ctg-ramp">{IMPACT_RAMP.map((c, i) => <i key={c} title={impactBinLabels()[i]} style={{ background: c }} />)}<span className="muted">low → high</span></div>
        <div className="ctg-legend-keys"><span><i style={{ background: IMPACT_NONE }} />not reached</span><span><i style={{ background: IMPACT_NO_DATA }} />no data in this network</span><span><i className="ctg-ring" />origin</span>{nUnknown > 0 && <span><i style={{ background: IMPACT_NOT_EST }} />direct hit not estimated</span>}</div>
      </div>

      {result && !stale && W && (
        <>
          <h4 className="ctg-h">Most affected (round {round}, origins excluded)</h4>
          {nUnknown > 0 && (
            <details className="dis-ne">
              <summary>Direct hit not estimated ({nUnknown})</summary>
              <p className="muted ctg-small">{Object.keys(unknown).map(p.nameOf).sort((a, b) => a.localeCompare(b)).join(', ')}</p>
            </details>
          )}
          {nUnknown > 0 && <p className="muted ctg-small">For {nUnknown} countries the route rules give no reliable direct hit, so their impact, and what they pass on to others, is understated{over && ` (for ${over} it may be overstated)`}.</p>}
          {top.length ? (
            <table className="ctg-table">
              <thead><tr><th className="left">Country</th><th>Impact</th><th>Direct</th><th>Passed on</th></tr></thead>
              <tbody>{top.map((e) => (
                <tr key={e.c} className={focusIso === e.c ? 'on' : ''} onClick={() => setFocus(e.c)} title={e.ch ? channelSentence(e.ch.share, NOUN[p.network] ?? 'imports', p.nameOf(W.file.nodes[e.ch.j])) : ''}>
                  <td className="left">{p.nameOf(e.c)}{unknown[e.c] && <span className="muted"> · direct hit not estimated</span>}</td><td>{fmt(e.v)}</td><td>{unknown[e.c] ? <span className="muted" title={`Not estimated: ${unknown[e.c]}`}>n/e</span> : fmt(e.direct)}</td><td>{fmt(e.passed)}</td></tr>))}</tbody>
            </table>
          ) : <p className="muted ctg-small">Nothing passed on yet in this round.</p>}
          {focusIso && (() => {
            const e = top.find((t) => t.c === focusIso)
            const i = W.file.nodes.indexOf(focusIso)
            return (
              <div className="ctg-focus">
                <p><b>{p.nameOf(focusIso)}</b>{noData.has(focusIso) ? ': no data in this network' : ''} <button type="button" className="link-btn small" onClick={() => p.onOpenCountry(focusIso)}>Open country</button></p>
                {e?.ch && <p className="ctg-small">{channelSentence(e.ch.share, NOUN[p.network] ?? 'imports', p.nameOf(W.file.nodes[e.ch.j]))}.</p>}
                {unknown[focusIso] && <p className="ctg-small">Direct hit not estimated: {unknown[focusIso]}.</p>}
                {scores && i >= 0 && <p className="ctg-small"><b>Fragility {scores.fragility[i].toFixed(2)}</b>: passed-on impact reaching {p.nameOf(focusIso)} if every country got the same full shock ({p.networkLabel}, α {result.res.alpha.toFixed(1)}).</p>}
              </div>
            )
          })()}
          {isCascade(result.res) && <p className="muted ctg-small">Spreader and fragility scores are defined for the linear model.</p>}
          {scores && type === 'countries' && p.origins.slice(0, 3).map((o) => {
            const j = W.file.nodes.indexOf(o.iso3)
            return j >= 0 ? <p key={o.iso3} className="ctg-small"><b>Spreader score of {p.nameOf(o.iso3)}: {scores.spreader[j].toFixed(2)}</b>: total passed-on impact across all countries if {p.nameOf(o.iso3)} alone got a full shock ({p.networkLabel}, α {result.res.alpha.toFixed(1)}).</p> : null
          })}
        </>
      )}
      <Checked base={p.base} />
      <p className="ctg-small"><a href={p.methodologyUrl} target="_blank" rel="noreferrer">How this works ↗</a> · {W ? `${W.file.source}; ${W.file.license}` : ''}</p>
    </section>
  )
}

