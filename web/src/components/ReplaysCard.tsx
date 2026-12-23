// "Replays" in the What if panel: real past disruptions. The map half is the existing Disruption scenario (model estimate);
// this card is the observed half: a dated chart from a named source and plain descriptive figures. Never scored.
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  figureText, gasRows, modelVsObserved, replayDates, replayLink, shipRows,
  type GasObserved, type Replay, type ReplaysFile, type ShipFigure, type ShipObserved,
} from '../replays'
import Info from './Info'

interface Props {
  doc: ReplaysFile | null
  failed: boolean
  activeId: string
  onOpen: (id: string) => void
  onClose: () => void
}

const AXIS = '#9c9c9c'
const LINE_COLORS = ['#22D3EE', '#B388FF', '#F2C94C'] // headline chokepoint first (the app's chokepoint cyan)
const monthTick = (d: string) => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1]} ${d.slice(2, 4)}`

function CopyLink({ id }: { id: string }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="link-btn small" title="A link that opens this replay"
      onClick={() => { navigator.clipboard?.writeText(replayLink(window.location.origin, window.location.pathname, id)).then(() => setDone(true), () => {}); window.setTimeout(() => setDone(false), 1800) }}>
      {done ? 'Copied' : 'Copy link'}
    </button>
  )
}

function Sources({ r }: { r: Replay }) {
  return (
    <ul className="rp-sources">
      {r.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <span className="muted">(accessed {s.as_of}{s.last_resort ? '; Wikipedia used as a last resort' : ''})</span></li>)}
    </ul>
  )
}

function ShipChart({ r }: { r: Replay }) {
  const o = r.observed_data as ShipObserved
  const ids = Object.keys(o.series)
  const head = r.observed.kind === 'portwatch' ? r.observed.headline : ids[0]
  const order = [head, ...ids.filter((x) => x !== head)]
  const figs = r.figures as Record<string, ShipFigure>
  const rows = shipRows(o)
  const end = r.end ?? o.to
  const gaps = ids.reduce((a, id) => a + o.series[id].gaps.length, 0)
  return (
    <>
      <div className="rp-chart" role="img" aria-label={`Daily transits, ${order.map((id) => o.series[id].name).join(', ')}, ${o.from} to ${o.to}`}>
        <ResponsiveContainer width="100%" height={190}>
          <LineChart data={rows} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis dataKey="date" tick={{ fill: AXIS, fontSize: 10 }} tickFormatter={monthTick} minTickGap={28} />
            <YAxis tick={{ fill: AXIS, fontSize: 10 }} width={42} />
            <ReferenceArea x1={r.start} x2={end} fill="#F87171" fillOpacity={0.24} stroke="#F87171" strokeOpacity={0.5} ifOverflow="extendDomain" />
            {figs[head]?.baseline.mean != null && <ReferenceLine y={figs[head].baseline.mean!} stroke={LINE_COLORS[0]} strokeDasharray="4 3" strokeOpacity={0.8} />}
            <Tooltip contentStyle={{ background: '#121823', border: '1px solid #2a3140', fontSize: 11 }} labelStyle={{ color: '#ddd' }}
              formatter={(v: unknown, k: unknown) => [v == null ? 'no data' : `${v} transits`, o.series[String(k)]?.name ?? String(k)]} />
            {order.map((id, i) => <Line key={id} dataKey={id} name={id} stroke={LINE_COLORS[i % 3]} dot={false} strokeWidth={i === 0 ? 1.6 : 1.1} connectNulls={false} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="rp-legend">
        {order.map((id, i) => <span key={id}><i style={{ background: LINE_COLORS[i % 3] }} />{o.series[id].name}</span>)}
        <span><i className="rp-shade" />event period{r.end ? '' : ' (ongoing)'}</span>
        <span><i className="rp-dash" style={{ borderColor: LINE_COLORS[0] }} />{o.series[head].name} baseline (90 days before)</span>
      </div>
      <p className="muted rp-small">Daily vessel transits (all ship types), IMF PortWatch {o.dataset}, {o.from} to {o.to}. {gaps ? `${gaps} missing days are left as gaps.` : 'No missing days in this window.'} AIS-based IMF estimates.</p>
      <ul className="rp-figs">{order.map((id) => <li key={id}>{figureText(o.series[id].name, figs[id])}</li>)}</ul>
    </>
  )
}

function GasChart({ r }: { r: Replay }) {
  const o = r.observed_data as GasObserved
  const rows = gasRows(o)
  const same = (r.figures as { same_month: { month: string; '2021': number | null; '2022': number | null; '2023': number | null }[] }).same_month
  const s = (v: number | null) => (v == null ? 'n/a' : `${v.toFixed(1)}%`)
  return (
    <>
      <div className="rp-chart" role="img" aria-label="EU27 monthly natural gas imports from outside the EU, 2021 to 2023: Russia, Ukraine and Belarus, other partners">
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={rows} margin={{ top: 6, right: 6, bottom: 0, left: -10 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis dataKey="month" tick={{ fill: AXIS, fontSize: 10 }} tickFormatter={(m: string) => monthTick(`${m}-01`)} minTickGap={20} />
            <YAxis tick={{ fill: AXIS, fontSize: 10 }} width={48} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
            <ReferenceArea x1="2022-01" x2="2022-12" fill="#F87171" fillOpacity={0.16} stroke="none" />
            <Tooltip contentStyle={{ background: '#121823', border: '1px solid #2a3140', fontSize: 11 }} labelStyle={{ color: '#ddd' }}
              formatter={(v: unknown, k: unknown) => [v == null ? 'not available' : `${Number(v).toLocaleString('en-US')} million m³`, k === 'russia' ? 'Russia' : k === 'ukraine_belarus' ? 'Ukraine and Belarus (recorded)' : 'Other extra-EU partners']} />
            <Bar dataKey="russia" stackId="g" fill="#22D3EE" isAnimationActive={false} />
            <Bar dataKey="ukraine_belarus" stackId="g" fill="#7c86a8" isAnimationActive={false} />
            <Bar dataKey="other" stackId="g" fill="#B388FF" isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="rp-legend">
        <span><i style={{ background: '#22D3EE' }} />Russia</span><span><i style={{ background: '#7c86a8' }} />Ukraine and Belarus (recorded partners)</span>
        <span><i style={{ background: '#B388FF' }} />other extra-EU partners</span><span><i className="rp-shade" />2022</span>
      </div>
      <p className="muted rp-small">EU27 monthly imports of natural gas from outside the EU (million m³; includes LNG), Eurostat nrg_ti_gasm, Jan 2021 – Dec 2023. {o.partner_note} A month with no published value is left empty.</p>
      <table className="rp-share">
        <caption>Russia&apos;s share of extra-EU gas imports, same month (Eurostat)</caption>
        <thead><tr><th>Month</th><th>2021</th><th>2022</th><th>2023</th></tr></thead>
        <tbody>{same.filter((m) => ['01', '04', '07', '10', '12'].includes(m.month)).map((m) => <tr key={m.month}><td>{monthTick(`2021-${m.month}-01`).slice(0, 3)}</td><td>{s(m['2021'])}</td><td>{s(m['2022'])}</td><td>{s(m['2023'])}</td></tr>)}</tbody>
      </table>
    </>
  )
}

export default function ReplaysCard({ doc, failed, activeId, onOpen, onClose }: Props) {
  if (failed) return <p className="muted">The replay data could not be loaded (replays.json). Nothing is shown rather than a guess.</p>
  if (!doc) return <p className="muted">Loading replays…</p>
  const r = doc.replays.find((x) => x.id === activeId)
  if (r) {
    return (
      <div className="rp-detail">
        <div className="rp-head">
          <button type="button" className="link-btn small" onClick={onClose}>← All replays (close)</button>
          <CopyLink id={r.id} />
        </div>
        <h3 className="rp-title">{r.title}</h3>
        <p className="muted rp-small">{replayDates(r)}{r.period_note ? ` · ${r.period_note}` : ''}</p>
        <p className="rp-summary">{r.summary} <a href={r.summary_source} target="_blank" rel="noreferrer">Source ↗</a></p>
        <section className="rp-block" aria-label="What the model says">
          <h4>What the model says</h4>
          <p className="rp-small">{r.scenario ? <>The map shows the existing What if scenario <b>{r.scenario_label}</b>: share of each country&apos;s 2024 trade exposed (estimate, not a forecast). {r.observed.kind === 'portwatch' && r.observed.headline !== 'panama' && 'Hatched grey countries are not estimated, which is not the same as zero.'}{r.observed.kind === 'portwatch' && r.observed.headline === 'panama' ? ' Panama has no country exposure estimate, so the map keeps the risk colors.' : ''}</> : 'No model estimate for this replay; observed data only.'}</p>
        </section>
        <section className="rp-block" aria-label="What actually happened">
          <h4>What actually happened
            <Info label="replay figures" sourceId="replays">
              <p>Baseline = mean daily transits over the 90 days before the start (missing days excluded). Event average = mean from start to end;
                for an ongoing event, the latest 90 days. Change = (event average − baseline) ÷ baseline. It describes the traffic seen, not its cause.</p>
              <p>Observed data and the model are shown side by side, not as a check on each other: the model is static 2024 trade (value), the chart counts ships.</p>
            </Info>
          </h4>
          {r.observed_data.kind === 'portwatch' ? <ShipChart r={r} /> : <GasChart r={r} />}
        </section>
        <p className="rp-mvo"><b>Model vs. observed:</b> {modelVsObserved(r)}</p>
        {r.caveat && <p className="muted rp-small">Note: {r.caveat}</p>}
        <Sources r={r} />
      </div>
    )
  }
  return (
    <div className="rp-list">
      <p className="muted rp-small">Real past disruptions: the map shows the matching What if estimate, the chart shows what was observed. Information only; nothing here is a forecast.</p>
      {doc.replays.map((x) => (
        <article key={x.id} className="rp-card">
          <button type="button" className="rp-open" onClick={() => onOpen(x.id)}>
            <span className="rp-card-title">{x.title}</span>
            <span className="muted rp-small">{replayDates(x)}</span>
          </button>
          <p className="rp-small">{x.summary}</p>
          <div className="rp-card-foot"><a href={x.sources[0].url} target="_blank" rel="noreferrer">{x.sources[0].title.split(',')[0]} ↗</a><CopyLink id={x.id} /></div>
        </article>
      ))}
    </div>
  )
}
