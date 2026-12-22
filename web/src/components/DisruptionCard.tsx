// "Disruption (what if)" card in the sidebar (collapsed by default). An EXPOSURE estimate, not a forecast; never scored.
import { useMemo, useState } from 'react'
import { COVERAGE_FAILED, CSV_HEADER, exposureCsvRows, groupUnestimated, leftOutNote, rankEstimated, sharePct as pct, unestimated, type CoverageFile } from '../coverage'
import { activeBypasses, encodeScenario, hasMaritime, hasNetwork, isEmpty, LEVELS, levelLabel, notEstimated, PRESETS,
  toCsv, topClasses, type ExposureFile, type NetworkImpact, type ProductClass, type RoutesWithBypasses, type Scenario } from '../disruption'
import { useSessionOpen } from '../ui'
import Info from './Info'

const CLASS_LABEL: Record<ProductClass, string> = { oil: 'oil', lng: 'LNG', grain: 'grain', manufactures: 'manufactures (containers)', other: 'other goods' }
export const EXPOSURE_RAMP = ['#4a2340', '#6b2a57', '#8e3270', '#b23c88', '#d2539f', '#ea76b6', '#f7a8d0']
export const EXPOSURE_BINS = [0.02, 0.05, 0.1, 0.2, 0.35, 0.5] // share of trade: 7 bins
export const EXPOSURE_ZERO = '#3a4252' // no exposed trade (distinct from "no data")
export const EXPOSURE_NOT_EST = '#667080' // not estimated: a lighter grey, hatched on the globe and in the legend (never "none" or "no data")
export const EXPOSURE_NOT_EST_HATCH = '#1b2230'
export const exposureColor = (share: number | null | undefined, none: string) =>
  share == null ? none : share <= 0 ? EXPOSURE_ZERO : EXPOSURE_RAMP[EXPOSURE_BINS.filter((b) => share >= b).length]
const binLabels = () => ['under 2%', ...EXPOSURE_BINS.slice(0, -1).map((b, i) => `${b * 100}–${EXPOSURE_BINS[i + 1] * 100}%`), `${EXPOSURE_BINS.at(-1)! * 100}% or more`]

/** Legend while a scenario colors the globe: share of trade exposed (chokepoints) or lost (network). */
export function DisruptionLegend({ mode, onBack, none }: { mode: 'maritime' | 'network'; onBack: () => void; none: string }) {
  const labels = binLabels()
  return (
    <div className="legend compact dis-legend" aria-label="Disruption legend">
      <div className="legend-line"><span className="legend-title">{mode === 'maritime' ? 'Trade exposed to the disruption' : 'Trade lost in the scenario'}</span></div>
      <div className="legend-sub muted small">{mode === 'maritime' ? 'Share of 2024 goods trade through the disrupted chokepoints' : 'Share of 2024 goods trade removed'} · estimate, not a forecast</div>
      <div className="legend-sub cm-ramp">
        {EXPOSURE_RAMP.map((c, i) => <i key={c} className="swatch" title={labels[i]} style={{ background: c }} />)}
        <span className="muted">low → high</span> <i className="swatch" style={{ background: EXPOSURE_ZERO }} /> <span className="muted">none</span>
        <i className="swatch" style={{ background: none }} /> <span className="muted">no data</span>
        {mode === 'maritime' && <span className="dis-key-ne"><i className="swatch not-est" /> <span className="muted">not estimated</span></span>}
        <Info label="how disruption works" sourceId="disruption">{HOW_IT_WORKS}<p className="muted">Bins: {labels.join(', ')}.</p></Info>
      </div>
      <div className="legend-sub"><button type="button" className="link-btn small" onClick={onBack}>Back to risk score (reset scenario)</button></div>
    </div>
  )
}
/** Named goods first (oil, LNG, grain, manufactures), "other goods" only when nothing named is significant. */
const mainGoods = (r: Parameters<typeof topClasses>[0]) => {
  const named = topClasses(r, 5).filter(([k, v]) => k !== 'other' && v >= 0.05 * r.value).slice(0, 2)
  return named.length ? named.map(([k]) => CLASS_LABEL[k]).join(', ') : CLASS_LABEL.other
}
const usd = (millions: number) => (millions >= 1000 ? `$${(millions / 1000).toFixed(1)}B` : `$${millions.toFixed(0)}M`)

interface Props {
  scenario: Scenario
  setScenario: (s: Scenario) => void
  chokepoints: { id: string; name: string }[]
  exposure: ExposureFile | null
  /** which countries have no estimate; loaded together with `exposure` */
  coverage: CoverageFile | null
  coverageFailed?: boolean
  routes: RoutesWithBypasses | null
  /** trade lost per country after the network removals (all 24,519 BACI flows), null while loading or when no removal */
  netImpact: NetworkImpact | null
  nameOf: (id: string) => string
  countries: { iso3: string; name: string }[]
  onSelect: (iso3: string) => void
  onOpen?: () => void
  /** shown inside a rail panel: always open, no own header */
  embedded?: boolean
}

export const HOW_IT_WORKS = (
  <>
    <p><b>An exposure estimate, not a forecast.</b> It shows how much of each country&apos;s 2024 goods trade would be touched, not what would happen to prices, GDP or supply.</p>
    <p><b>Chokepoints.</b> Each pair of countries&apos; trade (CEPII BACI 2024, from UN Comtrade) is assigned to the chokepoints it would cross by sea, with the curated side rules of the chokepoint layer (land neighbours and intra-EU trade cross nothing). A country&apos;s exposure = trade through the disrupted chokepoints × the reduction you set, ÷ its total trade. Trade that crosses two disrupted chokepoints counts once, at the larger reduction. Panama, the Cape, the Taiwan Strait and Lombok have no country estimate (the rules can&apos;t assign them honestly).</p>
    <p><b>Not estimated is not zero.</b> Some countries have coasts on both sides of a chokepoint, or are on neither side in the route rules, so their share can&apos;t be estimated; they are hatched grey and never ranked. The estimates for the other countries also miss their trade with these left-out countries: India&apos;s Hormuz figure, for example, excludes its trade with Saudi Arabia and Iran, and counts all its trade with the UAE.</p>
    <p><b>Alternatives.</b> Added distance is measured on the stylized lines; added days assume 14 knots. Rough, for orientation only.</p>
    <p><b>Networks.</b> Removing a country, a bloc or a pair deletes those trade flows; each remaining country&apos;s loss = the deleted flows that touched it, also as a share of its total trade. &quot;Sanctioned&quot; cuts the target&apos;s trade with every country that sanctions it in the app&apos;s sanctions data (EU senders expanded to members).</p>
    <p className="muted">Limits: static trade shares; no price effects; no rerouting by third parties; no stockpiles or substitution; values, not tonnage. Never part of the risk score.</p>
  </>
)

/** "Not estimated (N)": every country the scenario has no estimate for, with the reason and any part that is known. */
export function NotEstimated({ groups, n, nameOf, onSelect }: { groups: ReturnType<typeof groupUnestimated>; n: number; nameOf: (id: string) => string; onSelect: (iso3: string) => void }) {
  return (
    <details className="dis-ne">
      <summary>Not estimated ({n})</summary>
      <p className="muted small">Not zero: the route rules can&apos;t say how much of these countries&apos; trade passes.</p>
      <ul className="plain">{groups.map((g) => (
        <li key={g.reason}><span className="muted">{g.reason.charAt(0).toUpperCase() + g.reason.slice(1)}:</span>{' '}
          {[...g.items].sort((a, b) => nameOf(a.iso3).localeCompare(nameOf(b.iso3))).map((x, i) => (
            <span key={x.iso3}>{i > 0 && ', '}<button type="button" className="link-btn row-link" onClick={() => onSelect(x.iso3)}>{nameOf(x.iso3)}</button>{x.atLeast && <span className="muted"> ({x.atLeast})</span>}</span>))}</li>))}</ul>
    </details>
  )
}

export default function DisruptionCard(p: Props) {
  const embedded = p.embedded
  const [openRaw, setOpen] = useSessionOpen('disruption')
  // inside a rail panel the card is always open and its own header is hidden (the panel has the title)
  const open = !!embedded || openRaw
  const [all, setAll] = useState(false)
  const [cutA, setCutA] = useState(''), [cutB, setCutB] = useState('')
  const sc = p.scenario
  const mar = useMemo(() => (p.exposure && p.coverage && hasMaritime(sc) ? rankEstimated(p.exposure, p.coverage, sc.cp) : []), [p.exposure, p.coverage, sc])
  // a scenario with only chokepoints that have no estimate at all (Panama…) lists no countries: the warning above the table says it
  const missing = useMemo(() => (p.exposure && p.coverage && Object.keys(sc.cp).some((id) => sc.cp[id] > 0 && p.exposure!.estimated.includes(id))
    ? unestimated(p.exposure, p.coverage, sc.cp) : []), [p.exposure, p.coverage, sc])
  const ne = p.exposure && hasMaritime(sc) ? notEstimated(p.exposure, sc.cp) : []
  const leftOut = p.exposure && p.coverage ? leftOutNote(p.exposure, p.coverage, sc.cp) : ''
  const byp = p.routes && hasMaritime(sc) ? activeBypasses(p.routes, sc.cp) : []
  const noAlt = p.routes?.no_sea_alternative ?? {}
  const netRows = (p.netImpact?.nodes ?? []).filter((n) => n.lost > 0 && !n.removed)
  const presetId = PRESETS.find((x) => encodeScenario(x.scenario) === encodeScenario(sc))?.id ?? (isEmpty(sc) ? '' : 'custom')
  const isoOf = (txt: string) => p.countries.find((c) => c.name.toLowerCase() === txt.trim().toLowerCase() || c.iso3 === txt.trim().toUpperCase())?.iso3

  const setCp = (id: string, r: number) => {
    const cp = { ...sc.cp }
    if (r > 0) cp[id] = r; else delete cp[id]
    p.setScenario({ ...sc, cp })
  }
  const exportCsv = () => {
    const rows: (string | number | null)[][] = []
    if (mar.length || missing.length) rows.push(...exposureCsvRows(p.exposure!, p.coverage!, sc.cp, p.nameOf))
    for (const n of netRows) rows.push(['network', n.id, p.nameOf(n.id), +(n.lostShare * 100).toFixed(2), +(n.lost / 1e3).toFixed(1), +(n.before / 1e3).toFixed(1),
      +(n.after / 1e3).toFixed(1), n.isolated ? 'yes' : '', null, null])
    const csv = `# Disruption scenario: ${encodeScenario(sc)} | exposure estimate, not a forecast | ${p.exposure?.source ?? 'CEPII BACI'} ${p.exposure?.year ?? 2024}, ${p.exposure?.license ?? 'Etalab 2.0'}${leftOut && ` | ${leftOut}`}\n`
      + toCsv(CSV_HEADER, rows)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `disruption-${encodeScenario(sc) || 'none'}.csv`; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const shown = all ? mar : mar.slice(0, 15)

  return (
    <section className={`card collapsible disruption-card ${open ? 'open' : ''}`} aria-label="Disruption (what if)">
      <button type="button" className="coll-head" aria-expanded={open} onClick={() => { if (!open) p.onOpen?.(); setOpen(!open) }}>
        <span className="acc-caret">{open ? '▾' : '▸'}</span><h2>Disruption (what if)</h2>
        <span className="muted small">{isEmpty(sc) ? 'exposure estimate' : 'scenario on'}</span>
      </button>
      {open && (
        <div className="coll-body dis-body">
          <div className="hint">Exposure estimate, not a forecast{' '}
            <Info label="how disruption works" sourceId="disruption"><p>Break something (close a chokepoint, cut trade) and see who is exposed. Never part of the score.</p>{HOW_IT_WORKS}</Info></div>
          <div className="dis-presets" role="group" aria-label="Scenario presets">
            {PRESETS.map((x) => (
              <button key={x.id} type="button" className={`link-btn small ${presetId === x.id ? 'on' : ''}`} aria-pressed={presetId === x.id}
                onClick={() => p.setScenario(presetId === x.id ? { cp: {}, nodes: [], cuts: [], sanc: [] } : x.scenario)}>{x.label}</button>))}
            {presetId === 'custom' && <span className="badge info">custom</span>}
          </div>

          {/* closed until the user opens it, so the results are in view; the summary names what is disrupted */}
          <details className="dis-sub">
            <summary>Chokepoints{hasMaritime(sc) && <span className="dis-on"> · {p.chokepoints.filter((c) => sc.cp[c.id] > 0).map((c) => `${c.name} ${levelLabel(sc.cp[c.id])}`).join(', ')}</span>}</summary>
            <ul className="plain dis-cps">
              {p.chokepoints.map((c) => (
                <li key={c.id}><label>{c.name}
                  <select value={sc.cp[c.id] ?? 0} onChange={(e) => setCp(c.id, Number(e.target.value))} aria-label={`${c.name} level`}>
                    {LEVELS.map((r) => <option key={r} value={r}>{levelLabel(r)}</option>)}
                  </select></label></li>))}
            </ul>
          </details>

          <details className="dis-sub" open={hasNetwork(sc)}>
            <summary>Trade network</summary>
            <div className="dis-chips">
              {sc.nodes.map((n) => <span key={n} className="chip">removed {p.nameOf(n)} <button type="button" aria-label={`Restore ${p.nameOf(n)}`} onClick={() => p.setScenario({ ...sc, nodes: sc.nodes.filter((x) => x !== n) })}>×</button></span>)}
              {sc.cuts.map(([a, b]) => <span key={a + b} className="chip">cut {p.nameOf(a)} – {p.nameOf(b)} <button type="button" aria-label="Restore pair" onClick={() => p.setScenario({ ...sc, cuts: sc.cuts.filter(([x, y]) => !(x === a && y === b)) })}>×</button></span>)}
              {sc.sanc.map((n) => <span key={n} className="chip">{p.nameOf(n)} cut off from its sanction senders <button type="button" aria-label="Restore" onClick={() => p.setScenario({ ...sc, sanc: sc.sanc.filter((x) => x !== n) })}>×</button></span>)}
              {!hasNetwork(sc) && <span className="muted small">Remove a country from its panel (“Remove from trade network”), or cut a pair:</span>}
            </div>
            <form className="dis-cut" onSubmit={(e) => { e.preventDefault(); const a = isoOf(cutA), b = isoOf(cutB); if (a && b && a !== b) { p.setScenario({ ...sc, cuts: [...sc.cuts, [a, b]] }); setCutA(''); setCutB('') } }}>
              <input list="dis-countries" value={cutA} onChange={(e) => setCutA(e.target.value)} placeholder="Country" aria-label="First country" />
              <input list="dis-countries" value={cutB} onChange={(e) => setCutB(e.target.value)} placeholder="Country" aria-label="Second country" />
              <button type="submit" className="link-btn small">Cut trade</button>
              <datalist id="dis-countries">{p.countries.map((c) => <option key={c.iso3} value={c.name} />)}</datalist>
            </form>
          </details>

          {!isEmpty(sc) && (
            <div className="dis-actions">
              <button type="button" className="link-btn small" onClick={() => p.setScenario({ cp: {}, nodes: [], cuts: [], sanc: [] })}>Reset</button>
              <button type="button" className="link-btn small" onClick={() => { navigator.clipboard?.writeText(window.location.href).catch(() => {}) }} title="The scenario is stored in the page address">Copy share link</button>
              <button type="button" className="link-btn small" onClick={exportCsv} disabled={!mar.length && !missing.length && !netRows.length}>Export CSV</button>
            </div>
          )}

          {hasMaritime(sc) && (
            <div className="dis-results">
              <div className="cm-list-title">Most exposed countries <span className="badge info">approximate</span>{' '}
                <Info label="exposure table" sourceId="disruption"><p>Share of each country&apos;s 2024 goods trade assigned to the disrupted chokepoints × the reduction. {p.exposure?.source}, {p.exposure?.year}.</p></Info></div>
              {ne.map((x) => <p key={x.id} className="muted small">⚠ {p.chokepoints.find((c) => c.id === x.id)?.name ?? x.id}: country exposure not estimated ({x.reason}).</p>)}
              {leftOut && <p className="dis-left-out"><b>{leftOut}</b></p>}
              {!p.coverage && p.coverageFailed ? <p role="status">{COVERAGE_FAILED}</p> : !p.exposure || !p.coverage ? <p className="muted">Loading…</p> : !mar.length ? <p className="muted small">No country exposure estimated for this scenario.</p> : (
                <>
                  <table className="dis-table"><thead><tr><th>#</th><th>Country</th><th>Exposed</th><th>Value</th><th>Main goods</th></tr></thead>
                    <tbody>{shown.map((r, i) => (
                      <tr key={r.iso3}><td>{i + 1}</td><td><button type="button" className="link-btn row-link" onClick={() => p.onSelect(r.iso3)}>{p.nameOf(r.iso3)}</button></td>
                        <td>{pct(r.share)}</td><td>{usd(r.value)}</td><td className="muted">{mainGoods(r)}</td></tr>))}</tbody></table>
                  {mar.length > 15 && <button type="button" className="link-btn small" onClick={() => setAll(!all)}>{all ? 'Show top 15' : `Show all ${mar.length}`}</button>}
                </>
              )}
              {missing.length > 0 && <NotEstimated groups={groupUnestimated(missing)} n={missing.length} nameOf={p.nameOf} onSelect={p.onSelect} />}
              {(byp.length > 0 || Object.keys(sc.cp).some((id) => noAlt[id])) && (
                <div className="dis-alt"><div className="cm-list-title">Alternatives (green dashed on the globe)</div>
                  <ul className="plain">
                    {byp.map((b) => <li key={b.id}><b>{b.name}</b>: +{Math.round(b.addedKm).toLocaleString('en-US')} km, about +{b.addedDays.toFixed(1)} days at {p.routes?.speed_knots ?? 14} knots <span className="muted">({b.note})</span></li>)}
                    {Object.keys(sc.cp).filter((id) => noAlt[id]).map((id) => <li key={id} className="muted">{p.chokepoints.find((c) => c.id === id)?.name}: {noAlt[id]}</li>)}
                  </ul>
                  <p className="muted small">{p.routes?.speed_note}</p></div>
              )}
            </div>
          )}

          {hasNetwork(sc) && (
            <div className="dis-results">
              <div className="cm-list-title">Trade lost (network)</div>
              {!p.netImpact ? <p className="muted">Loading…</p> : (
                <>
                  <p className="muted small">{p.netImpact.removedEdges.toLocaleString('en-US')} flows removed, {usd(p.netImpact.lostTotal / 1e3)} of trade · connected components {p.netImpact.componentsBefore} → {p.netImpact.componentsAfter}
                    {p.netImpact.isolated.length ? ` · isolated: ${p.netImpact.isolated.map(p.nameOf).join(', ')}` : ' · no country isolated'} · {p.exposure?.source ?? 'CEPII BACI'} 2024, all flows between UN members.</p>
                  <table className="dis-table"><thead><tr><th>Country</th><th>Before</th><th>After</th><th>Lost</th><th>% of trade</th></tr></thead>
                    <tbody>{(all ? netRows : netRows.slice(0, 15)).map((n) => (
                      <tr key={n.id}><td><button type="button" className="link-btn row-link" onClick={() => p.onSelect(n.id)}>{p.nameOf(n.id)}</button>{n.isolated && <span className="badge warn"> isolated</span>}</td>
                        <td>{usd(n.before / 1e3)}</td><td>{usd(n.after / 1e3)}</td><td>{usd(n.lost / 1e3)}</td><td>{pct(n.lostShare)}</td></tr>))}</tbody></table>
                  {netRows.length > 15 && <button type="button" className="link-btn small" onClick={() => setAll(!all)}>{all ? 'Show top 15' : `Show all ${netRows.length}`}</button>}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
