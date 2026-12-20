// Networks panel (sidebar, only while Networks is on): picker, layout, strength mode, filters, legends,
// ranked metrics, ego view. Informational only: never part of the score.
import { useState } from 'react'
import { RISK_RAMP, INSUFFICIENT } from '../colors'
import {
  colorLegend, communityColor, fmtUsd, hasDependence, K_STEPS, kLabel, minLabel, minSteps, PICKER, rankOptions, widthLegend,
  type NetDoc, type NetIndex, type Shown, type StrengthMode, type TabSettings,
} from '../network'
import Info from './Info'

type RankKey = 'deg' | 'btw' | 'hhi'

interface Props {
  index: NetIndex | null
  doc: NetDoc | null
  pickerKey: string
  setPickerKey: (k: string) => void
  commodityId: string
  setCommodityId: (id: string) => void
  commodityLabels: Record<string, string>
  mode: StrengthMode
  setMode: (m: StrengthMode) => void
  /** this tab's own slider state (per tab and per mode) */
  settings: TabSettings
  setSettings: (patch: Partial<TabSettings>) => void
  /** weighted degree over the edges shown, in the current strength mode (ranking in Dependence mode) */
  shownDeg: Map<string, number>
  shortOf: (id: string) => string
  shown: Shown | null
  outline: boolean
  setOutline: (v: boolean) => void
  ego: string | null
  setEgo: (id: string | null) => void
  nameOf: (id: string) => string
  narrow: boolean
}

const fmtMetric = (doc: NetDoc, key: RankKey, v: number | null | undefined, dep: boolean) =>
  v == null ? 'no data' : dep ? `Σ ${(v * 100).toFixed(0)}%` : key === 'deg' ? (doc.unit === 'US$' ? fmtUsd(v) : doc.unit === 'points' ? `${v} pts` : `${v}`)
    : key === 'btw' ? v.toFixed(3) : v.toFixed(2)

export default function NetworkPanel(p: Props) {
  const [rank, setRank] = useState<RankKey>('deg')
  const doc = p.doc
  const cleanCommodities = (p.index?.networks ?? []).filter((n) => n.family === 'commodity').map((n) => n.commodity!)
  const skipped = p.index?.skipped_commodities.find((s) => s.id === p.commodityId)
  const steps = minSteps(doc, p.mode)
  const minIdx = Math.min(p.settings.minIdx, steps.length - 1)
  const kIdx = Math.min(p.settings.kIdx, K_STEPS.length - 1)
  const opts = rankOptions(doc)
  const rk: RankKey = opts.includes(rank) ? rank : 'deg'
  const depRank = p.mode === 'dependence' && rk === 'deg' // rank by the measure shown on screen
  const tradeLike = !!doc && doc.family !== 'relations'
  const ranked: [string, number | null][] = !doc ? [] : depRank
    ? [...p.shownDeg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
    : Object.entries(doc.metrics).filter(([, m]) => (rk === 'hhi' ? m.hhi != null : true))
      .sort((a, b) => (rk === 'hhi' ? (a[1].hhi ?? 1) - (b[1].hhi ?? 1) : (b[1][rk] ?? 0) - (a[1][rk] ?? 0))).slice(0, 10)
      .map(([id, m]) => [id, m[rk]])

  const controls = (
    <>
      <div className="seg net-picker" role="group" aria-label="Network">
        {PICKER.map((x) => <button key={x.key} className={p.pickerKey === x.key ? 'on' : ''} aria-pressed={p.pickerKey === x.key} onClick={() => p.setPickerKey(x.key)}>{x.label}</button>)}
      </div>
      {p.pickerKey === 'commodity' && (
        <label className="ctl">
          <span>Commodity</span>
          <select value={p.commodityId} onChange={(e) => p.setCommodityId(e.target.value)} aria-label="Commodity (shared with the Commodities card)">
            <option value="">Choose…</option>
            {cleanCommodities.map((c) => <option key={c} value={c}>{p.commodityLabels[c] ?? c}</option>)}
            {(p.index?.skipped_commodities ?? []).map((s) => <option key={s.id} value={s.id}>{p.commodityLabels[s.id] ?? s.id} (no network)</option>)}
          </select>
        </label>
      )}
      <div className="net-row">
        {hasDependence(doc) && (
          <div className="seg" role="group" aria-label="Edge strength">
            <button className={p.mode === 'absolute' ? 'on' : ''} aria-pressed={p.mode === 'absolute'} onClick={() => p.setMode('absolute')}>Absolute</button>
            <button className={p.mode === 'dependence' ? 'on' : ''} aria-pressed={p.mode === 'dependence'} onClick={() => p.setMode('dependence')}>Dependence</button>
          </div>
        )}
      </div>
      <label className="net-slider">
        <span>Top K edges</span>
        <input type="range" min={0} max={K_STEPS.length - 1} step={1} value={kIdx} onChange={(e) => p.setSettings({ kIdx: Number(e.target.value) })}
          aria-label="Top K edges" aria-valuetext={kLabel(K_STEPS[kIdx], doc?.edges_total ?? 0)} />
        <b>{kLabel(K_STEPS[kIdx], doc?.edges_total ?? 0)}</b>
      </label>
      <label className="net-slider">
        <span>Min. strength</span>
        <input type="range" min={0} max={steps.length - 1} step={1} value={minIdx} onChange={(e) => p.setSettings({ minIdx: Number(e.target.value) })} aria-label="Minimum edge strength"
          aria-valuetext={minLabel(doc, p.mode, steps[minIdx].value)} />
        <b>{minLabel(doc, p.mode, steps[minIdx].value)}</b>
      </label>
    </>
  )

  return (
    <section className="card net-panel" aria-label="Networks">
      <div className="net-head"><h2>Networks</h2>
        <Info label="networks" sourceId="networks"><p>Each network is a set of nodes and edges with a weight and a direction. Edges are <b>annual flows</b>
          (or recorded relationships), not vessel or shipment movements. Networks are informational and never enter the risk score.</p>
          <p>The graph replaces the globe: drag a node to pin it, scroll to zoom, drag the background to pan, click a node to highlight it.
            Esc clears the highlight, then returns to the globe.</p>
          <p><b>2D / 3D</b> (graph toolbar): the 3D view draws the same network with the same colors, sizes and filters. Height = the overall risk score
            (low risk lower, high risk higher; unranked countries on a shelf below the floor, blocs on top); switch it off for a pure 3D layout.
            Drag to orbit, scroll to zoom, right-drag to pan (touch works too); double-click a node to fly to it; Top view and Side view frame the layout.
            The choice is remembered and kept in the link.</p></Info></div>
      {p.narrow ? <details className="net-menu"><summary>{PICKER.find((x) => x.key === p.pickerKey)?.label}</summary>{controls}</details> : controls}

      {!doc && p.pickerKey === 'commodity' && (
        skipped ? <p className="muted small">No {p.commodityLabels[skipped.id] ?? skipped.id} network: {skipped.reason}.</p>
          : <p className="muted small">Pick a commodity. Copper, lithium, cobalt and rare earths have no network (their trade codes don&apos;t map cleanly to one product).</p>
      )}
      {!doc && p.pickerKey !== 'commodity' && <p className="muted small">Loading…</p>}

      {doc && p.shown && (
        <>
          <p className="net-count" aria-live="polite">Showing {p.shown.edges.length} of {doc.edges_total.toLocaleString('en-US')} edges</p>
          {p.ego && <div className="net-ego"><span>Highlighted: <b>{p.nameOf(p.ego)}</b>, its edges and neighbours</span>
            <button type="button" className="link-btn small" onClick={() => p.setEgo(null)}>Clear (Esc)</button></div>}
          <div className="net-legend">
            {widthLegend(doc, p.mode).length > 0 && (
              <div className="net-leg-row"><span className="muted">Width{p.mode === 'dependence' ? ' (larger of the two shares)' : ''}:</span>
                {widthLegend(doc, p.mode).map((w) => <span key={w.label} className="net-w"><i style={{ height: Math.max(1, w.px) }} />{w.label}</span>)}</div>
            )}
            <div className="net-leg-row">{colorLegend(doc).map((c) => <span key={c.label}><i className={`net-line ${c.dashed ? 'dashed' : ''}`} style={{ borderColor: c.color }} />{c.label}</span>)}</div>
            <div className="net-leg-row"><span className="muted">Nodes: color = overall risk</span>
              <span className="net-ramp">{RISK_RAMP.map((c) => <i key={c} style={{ background: c }} />)}</span>
              <span><i className="swatch" style={{ background: INSUFFICIENT }} /> unranked</span><span className="muted">· size = weighted degree</span></div>
            {doc.family === 'relations' && <div className="net-leg-row"><span><i className="net-shape sq" /> square = bloc or organization</span><span><i className="net-shape ci" /> circle = country</span></div>}
            {tradeLike && (
              <label className="toggle small"><input type="checkbox" checked={p.outline} onChange={(e) => p.setOutline(e.target.checked)} /> Community outline (Louvain)</label>
            )}
            {p.outline && tradeLike && <div className="net-leg-row">{[...new Set(Object.values(doc.metrics).map((m) => m.community).filter((c): c is number => c != null))].sort().map((c) => (
              <span key={c}><i className="swatch" style={{ background: 'transparent', border: `2px solid ${communityColor(c)}` }} /> {c + 1}</span>))}</div>}
          </div>

          <div className="net-rank">
            <div className="net-rank-head">
              <span>Ranked by</span>
              <select value={rk} onChange={(e) => setRank(e.target.value as RankKey)} aria-label="Rank countries by">
                {opts.includes('deg') && <option value="deg">{doc.id === 'alliances' ? 'Memberships' : p.mode === 'dependence' ? 'Dependence (edges shown)' : 'Weighted degree'}</option>}
                {opts.includes('btw') && <option value="btw">Betweenness</option>}
                {opts.includes('hhi') && <option value="hhi">Partner concentration (lowest first)</option>}
              </select>
              <Info label="network metrics" sourceId="networks">
                <p><b>Weighted degree</b>: the sum of a node&apos;s edge weights (in + out): total volume through the country.</p>
                <p><b>Partner concentration (HHI)</b>: the sum of squared partner shares, 0–1. Squaring makes one dominant partner count far more than many small ones, so it measures exposure to a single counterparty.</p>
                <p><b>Betweenness</b>: the share of weighted shortest paths that pass through a node, with distance = 1 / weight so strong ties are short: which countries act as hubs or brokers.</p>
                <p><b>Communities</b> (trade networks): Louvain modularity groups: sets of countries trading more with each other than expected by chance.</p>
                <p>All metrics use the full network ({doc.edges_total.toLocaleString('en-US')} edges), not only the edges drawn.</p></Info>
            </div>
            <ol>
              {ranked.map(([id, v], i) => (
                <li key={id}><button type="button" className={`cm-row ${p.ego === id ? 'on' : ''}`} onClick={() => p.setEgo(p.ego === id ? null : id)} aria-pressed={p.ego === id}
                  title={`Highlight ${p.nameOf(id)} and open its panel`}><span className="cm-rank">{i + 1}</span><span className="cm-name">{p.shortOf(id)}</span><span className="cm-val wide">{fmtMetric(doc, rk, v, depRank)}</span></button></li>
              ))}
            </ol>
          </div>
          <div className="hint">{doc.meaning}. Source: {doc.source} ({doc.year}, {doc.license}).{doc.id === 'alliances' ? '' : doc.family === 'relations' ? ' Edges are recorded relationships, not vessel movements.' : ' Edges are annual flows, not vessel movements.'}{' '}
            <Info label="network source" sourceId="networks"><p>{doc.label}: {doc.weight}{doc.directed ? ', directed' : ', undirected'}.</p>
              {doc.hs6 && <p className="muted">HS 6-digit codes: {Array.isArray(doc.hs6) ? doc.hs6.join(', ') : Object.entries(doc.hs6).map(([f, c]) => `${f} ${c.join(', ')}`).join('; ')}.</p>}
              <p className="muted">Shipped: the {doc.edges_shipped.toLocaleString('en-US')} strongest edges of {doc.edges_total.toLocaleString('en-US')}; metrics use all of them.</p></Info></div>
        </>
      )}
    </section>
  )
}
