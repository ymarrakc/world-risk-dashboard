// Networks panel (sidebar, only while Networks is on): picker, layout, strength mode, filters, legends,
// ranked metrics, ego view. Informational only: never part of the score.
import { useState } from 'react'
import { RISK_RAMP, INSUFFICIENT } from '../colors'
import {
  colorLegend, communityColor, fmtUsd, hasDependence, minSteps, PICKER, widthLegend,
  type NetDoc, type NetIndex, type Shown, type StrengthMode,
} from '../network'
import Info from './Info'

export type NetLayout = 'globe' | 'graph'
type RankKey = 'deg' | 'btw' | 'hhi'

interface Props {
  index: NetIndex | null
  doc: NetDoc | null
  pickerKey: string
  setPickerKey: (k: string) => void
  commodityId: string
  setCommodityId: (id: string) => void
  commodityLabels: Record<string, string>
  layout: NetLayout
  setLayout: (l: NetLayout) => void
  mode: StrengthMode
  setMode: (m: StrengthMode) => void
  k: number
  setK: (k: number) => void
  minIdx: number
  setMinIdx: (i: number) => void
  shown: Shown | null
  outline: boolean
  setOutline: (v: boolean) => void
  ego: string | null
  setEgo: (id: string | null) => void
  nameOf: (id: string) => string
  narrow: boolean
}

const fmtMetric = (doc: NetDoc, key: RankKey, v: number | null | undefined) =>
  v == null ? 'no data' : key === 'deg' ? (doc.unit === 'US$' ? fmtUsd(v) : `${v}`) : key === 'btw' ? v.toFixed(3) : v.toFixed(2)

export default function NetworkPanel(p: Props) {
  const [rank, setRank] = useState<RankKey>('deg')
  const doc = p.doc
  const cleanCommodities = (p.index?.networks ?? []).filter((n) => n.family === 'commodity').map((n) => n.commodity!)
  const skipped = p.index?.skipped_commodities.find((s) => s.id === p.commodityId)
  const steps = minSteps(doc, p.mode)
  const minIdx = Math.min(p.minIdx, steps.length - 1)
  const tradeLike = !!doc && doc.family !== 'relations'
  const ranked = doc ? Object.entries(doc.metrics).filter(([, m]) => (rank === 'hhi' ? m.hhi != null : true))
    .sort((a, b) => (rank === 'hhi' ? (a[1].hhi ?? 1) - (b[1].hhi ?? 1) : (b[1][rank] ?? 0) - (a[1][rank] ?? 0))).slice(0, 10) : []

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
        <div className="seg" role="group" aria-label="Layout">
          <button className={p.layout === 'globe' ? 'on' : ''} aria-pressed={p.layout === 'globe'} onClick={() => p.setLayout('globe')}>Globe arcs</button>
          <button className={p.layout === 'graph' ? 'on' : ''} aria-pressed={p.layout === 'graph'} onClick={() => p.setLayout('graph')}>Graph</button>
        </div>
        {hasDependence(doc) && (
          <div className="seg" role="group" aria-label="Edge strength">
            <button className={p.mode === 'absolute' ? 'on' : ''} aria-pressed={p.mode === 'absolute'} onClick={() => p.setMode('absolute')}>Absolute</button>
            <button className={p.mode === 'dependence' ? 'on' : ''} aria-pressed={p.mode === 'dependence'} onClick={() => p.setMode('dependence')}>Dependence</button>
          </div>
        )}
      </div>
      <label className="net-slider">
        <span>Top K edges</span>
        <input type="range" min={25} max={500} step={25} value={p.k} onChange={(e) => p.setK(Number(e.target.value))} aria-label="Top K edges" disabled={!!p.ego} />
        <b>{p.k}</b>
      </label>
      <label className="net-slider">
        <span>Min. strength</span>
        <input type="range" min={0} max={steps.length - 1} step={1} value={minIdx} onChange={(e) => p.setMinIdx(Number(e.target.value))} aria-label="Minimum edge strength"
          aria-valuetext={steps[minIdx].label} />
        <b>{steps[minIdx].label}</b>
      </label>
    </>
  )

  return (
    <section className="card net-panel" aria-label="Networks">
      <div className="net-head"><h2>Networks</h2>
        <Info label="networks" sourceId="networks"><p>Each network is a set of nodes and edges with a weight and a direction. Edges are <b>annual flows</b>
          (or recorded relationships), not vessel or shipment movements. Networks are informational and never enter the risk score.</p>
          <p>Esc leaves the ego view, then Networks.</p></Info></div>
      {p.narrow ? <details className="net-menu"><summary>{PICKER.find((x) => x.key === p.pickerKey)?.label} · {p.layout === 'globe' ? 'Globe arcs' : 'Graph'}</summary>{controls}</details> : controls}

      {!doc && p.pickerKey === 'commodity' && (
        skipped ? <p className="muted small">No {p.commodityLabels[skipped.id] ?? skipped.id} network: {skipped.reason}.</p>
          : <p className="muted small">Pick a commodity (shared with the Commodities card).</p>
      )}
      {!doc && p.pickerKey !== 'commodity' && <p className="muted small">Loading…</p>}

      {doc && p.shown && (
        <>
          <p className="net-count" aria-live="polite">Showing {p.shown.edges.length} of {doc.edges_total.toLocaleString('en-US')} edges
            {p.ego ? ` (ego view: ${p.nameOf(p.ego)})` : ''}</p>
          {p.ego && <div className="net-ego"><span>Ego view: <b>{p.nameOf(p.ego)}</b>, top partners in and out</span>
            <button type="button" className="link-btn small" onClick={() => p.setEgo(null)}>Exit ego view (Esc)</button></div>}
          <div className="net-legend">
            {widthLegend(doc, p.mode).length > 0 && (
              <div className="net-leg-row"><span className="muted">Width{p.mode === 'dependence' ? ' (larger of the two shares)' : ''}:</span>
                {widthLegend(doc, p.mode).map((w) => <span key={w.label} className="net-w"><i style={{ height: Math.max(1, w.px) }} />{w.label}</span>)}</div>
            )}
            <div className="net-leg-row">{colorLegend(doc).map((c) => <span key={c.label}><i className={`net-line ${c.dashed ? 'dashed' : ''}`} style={{ borderColor: c.color }} />{c.label}</span>)}</div>
            <div className="net-leg-row"><span className="muted">Nodes: color = overall risk</span>
              <span className="net-ramp">{RISK_RAMP.map((c) => <i key={c} style={{ background: c }} />)}</span>
              <span><i className="swatch" style={{ background: INSUFFICIENT }} /> unranked</span><span className="muted">· size = weighted degree</span></div>
            {tradeLike && (
              <label className="toggle small"><input type="checkbox" checked={p.outline} onChange={(e) => p.setOutline(e.target.checked)} /> Community outline (Louvain)</label>
            )}
            {p.outline && tradeLike && <div className="net-leg-row">{[...new Set(Object.values(doc.metrics).map((m) => m.community).filter((c): c is number => c != null))].sort().map((c) => (
              <span key={c}><i className="swatch" style={{ background: 'transparent', border: `2px solid ${communityColor(c)}` }} /> {c + 1}</span>))}</div>}
          </div>

          <div className="net-rank">
            <div className="net-rank-head">
              <span>Ranked by</span>
              <select value={rank} onChange={(e) => setRank(e.target.value as RankKey)} aria-label="Rank countries by">
                <option value="deg">Weighted degree</option><option value="btw">Betweenness</option><option value="hhi">Partner concentration (lowest first)</option>
              </select>
              <Info label="network metrics" sourceId="networks">
                <p><b>Weighted degree</b>: the sum of a node&apos;s edge weights (in + out): total volume through the country.</p>
                <p><b>Partner concentration (HHI)</b>: the sum of squared partner shares, 0–1. Squaring makes one dominant partner count far more than many small ones, so it measures exposure to a single counterparty.</p>
                <p><b>Betweenness</b>: the share of weighted shortest paths that pass through a node, with distance = 1 / weight so strong ties are short: which countries act as hubs or brokers.</p>
                <p><b>Communities</b> (trade networks): Louvain modularity groups: sets of countries trading more with each other than expected by chance.</p>
                <p>All metrics use the full network ({doc.edges_total.toLocaleString('en-US')} edges), not only the edges drawn.</p></Info>
            </div>
            <ol>
              {ranked.map(([id, m], i) => (
                <li key={id}><button type="button" className={`cm-row ${p.ego === id ? 'on' : ''}`} onClick={() => p.setEgo(p.ego === id ? null : id)} aria-pressed={p.ego === id}
                  title={`Ego view: ${p.nameOf(id)}`}><span className="cm-rank">{i + 1}</span><span className="cm-name">{p.nameOf(id)}</span><span className="cm-val wide">{fmtMetric(doc, rank, m[rank])}</span></button></li>
              ))}
            </ol>
          </div>
          <div className="hint">{doc.meaning}. Source: {doc.source} ({doc.year}, {doc.license}). {doc.family === 'relations' ? 'Edges are recorded relationships' : 'Edges are annual flows'}, not vessel movements.{' '}
            <Info label="network source" sourceId="networks"><p>{doc.label}: {doc.weight}{doc.directed ? ', directed' : ', undirected'}.</p>
              {doc.hs6 && <p className="muted">HS 6-digit codes: {Array.isArray(doc.hs6) ? doc.hs6.join(', ') : Object.entries(doc.hs6).map(([f, c]) => `${f} ${c.join(', ')}`).join('; ')}.</p>}
              <p className="muted">Shipped: the {doc.edges_shipped.toLocaleString('en-US')} strongest edges of {doc.edges_total.toLocaleString('en-US')}; metrics use all of them.</p></Info></div>
        </>
      )}
    </section>
  )
}
