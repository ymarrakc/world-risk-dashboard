// US state panel (lazy-loaded): values with period, rank among the 50 states, a small trend chart, shares of US totals.
// Information only: never part of the risk score.
import { useState } from 'react'
import { currentValue, fmtStateValue, toYear, type UsStatesFile } from '../usStates'
import Info from './Info'
import TrendChart from './TrendChart'

const SHARE_ROWS: [string, string][] = [['oil_gas_va', 'Oil and gas extraction (value added)'], ['corn_receipts', 'Corn cash receipts'],
  ['soy_receipts', 'Soybean cash receipts'], ['wheat_receipts', 'Wheat cash receipts']]

export default function StatePanel({ file, id, onClose }: { file: UsStatesFile; id: string; onClose: () => void }) {
  const st = file.states[id]
  const [chart, setChart] = useState('gdp')
  if (!st) return null
  const m = file.measures.find((x) => x.id === chart)!
  // readable axis: dollars in billions, people in millions
  const k = m.unit === 'US$ million' ? 1000 : m.unit === 'people' ? 1e6 : 1
  const chartUnit = m.unit === 'US$ million' ? 'US$ billion' : m.unit === 'people' ? 'million people' : m.unit
  const pts = (st.series[chart] ?? []).map(([p, v]) => [toYear(p), +(v / k).toFixed(2)] as [number, number])
  const src = (k: string) => file.sources[k]
  return (
    <aside className="panel state-panel" aria-label={`${st.name} state data`}>
      <div className="panel-head">
        <div>
          <h2>{st.name}</h2>
          <div className="panel-sub">US state ({st.usps}) · information only, not part of any risk score</div>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close the state panel">×</button>
      </div>
      <div className="panel-body">
        <table className="state-table">
          <tbody>
            {file.measures.map((x) => {
              const v = st.values[x.id]
              const r = st.ranks[x.id]
              const stale = v && currentValue(file, st, x.id) == null
              return (
                <tr key={x.id} className={chart === x.id ? 'on' : ''}>
                  <th scope="row"><button type="button" className="link-btn row-link" onClick={() => setChart(x.id)} title={`${x.help}. Show the trend`}>{x.label}</button></th>
                  <td className="num"><b>{fmtStateValue(v?.value, x.unit)}</b> <span className="muted">{v ? (v.year ?? v.period) : ''}</span></td>
                  <td className="muted">{r ? `#${r} of 50` : st.usps === 'DC' ? 'DC: not ranked' : stale ? `not ranked (latest ${v?.year ?? v?.period})` : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="state-chart">
          <div className="prof-title">{m.label} <span className="muted">({chartUnit}{chart === 'unemployment' ? ', monthly' : ''})</span></div>
          {pts.length > 1 ? <TrendChart points={pts} unit={chartUnit} countryName={st.name} /> : <p className="muted small">No time series for this measure.</p>}
          <p className="muted small">Source: {src(m.source).source}, as of {src(m.source).as_of}. {file.ranking_note}</p>
        </div>
        <div className="prof-block">
          <div className="prof-title">Share of the US total{' '}
            <Info label="state shares" sourceId="us_states"><p>The state&apos;s share of the sum over the 50 states and DC for the latest common year. Oil and gas is BEA value added
              (dollars), not production volumes: EIA state production data could not be fetched without a key. Crops are USDA ERS cash receipts (dollars), not tonnes.</p></Info></div>
          <ul className="plain">
            {SHARE_ROWS.map(([k, label]) => {
              const sh = file.shares[k]
              const v = currentValue(file, st, k)
              const share = v != null && sh?.total_of_states ? v / sh.total_of_states : null
              const older = share == null && st.values[k] ? (st.values[k]!.year ?? st.values[k]!.period) : null
              return <li key={k}><span className="muted">{label}:</span> {share == null ? (older ? `not in the ${sh?.year} data (latest ${older})` : 'no data') : `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}% (${fmtStateValue(v, 'US$ million')})`}
                {st.ranks[k] ? <span className="muted"> · #{st.ranks[k]} of 50</span> : null} <span className="muted">{sh?.year ?? ''}</span></li>
            })}
          </ul>
        </div>
        <p className="muted small">{file.note}</p>
      </div>
    </aside>
  )
}
