// Side panel for a clicked chokepoint (information only; never part of any score).
import { fmtDwt, pctShare, vesselMix, type Chokepoint } from '../chokepoints'
import { COVERAGE_FAILED, type CoverageFile } from '../coverage'
import Info from './Info'

interface Props {
  c: Chokepoint
  /** which countries have no estimate; the dependence list waits for it */
  coverage: CoverageFile | null
  coverageFailed?: boolean
  nameOf: (iso3: string) => string
  onSelectCountry: (iso3: string) => void
  onClose: () => void
}

export default function ChokepointCard({ c, coverage, coverageFailed, nameOf, onSelectCountry, onClose }: Props) {
  const t = c.traffic.last_12_months
  const mix = vesselMix(c)
  const dep = c.dependence
  const missing = coverage?.chokepoints[c.id]?.not_estimated ?? []
  const rows = dep.rows.filter((r) => !missing.some((m) => m.iso3 === r.iso3)) // e.g. Türkiye at the Bosphorus: a partial share is not an estimate
  const coast = missing.filter((m) => m.kind === 'coast'), unplaced = missing.filter((m) => m.kind === 'not_placed')
  const byName = (a: { iso3: string }, b: { iso3: string }) => nameOf(a.iso3).localeCompare(nameOf(b.iso3))
  const maxDep = Math.max(...rows.map((r) => r.share), 1e-9)
  return (
    <aside className="panel choke-panel" aria-label={`${c.name} details`}>
      <header className="panel-head">
        <div>
          <h2>{c.name}</h2>
          <div className="panel-sub">Maritime chokepoint · information only, not part of any risk score</div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close panel">×</button>
      </header>
      <div className="panel-body">
        <div className="prof-block">
          <div className="prof-title">What moves through it <span className="muted">(last 12 months, {t.from} to {t.to})</span>{' '}
            <Info label="chokepoint traffic" sourceId="chokepoints"><p>Transits and carrying capacity (deadweight tonnes) from AIS ship-position data, summed over {t.days} days.
              PortWatch reports vessel types, not cargo: tankers carry crude, products or gas; dry bulk carries grain, ores or coal.</p>
              <p className="muted">Source: {c.traffic.source}, {c.traffic.license}.</p></Info></div>
          <p><b>{t.transits.toLocaleString('en-US')}</b> transits · <b>{fmtDwt(t.capacity_dwt)}</b> capacity</p>
          {mix.map((m) => (
            <div key={m.type} className="prof-row"><span className="prof-name">{m.label}</span><span className="prof-bar"><i style={{ width: `${m.share * 100}%` }} /></span><span className="prof-val">{pctShare(m.share)}</span></div>
          ))}
          <p className="muted small">Average {c.traffic.avg_yearly_transits.total.toLocaleString('en-US')} transits a year in {c.traffic.avg_period}.
            {c.top_industries.length > 0 && <> Top industries (PortWatch estimate, not official statistics): {c.top_industries.join(', ')}.</>}</p>
          <p className="muted small">Share of world flow: <b>not available</b>. {c.world_share_note}</p>
        </div>

        <div className="prof-block">
          <div className="prof-title">Bordering countries <span className="muted">· average risk of bordering countries {c.risk.value == null ? 'not available' : c.risk.value.toFixed(1)}</span>{' '}
            <Info label="chokepoint risk" sourceId="chokepoints"><p>{c.risk.basis}. The facts shown beside each country (conflict deaths, sanction points, interstate conflicts) come from the app&apos;s existing UCDP and sanctions data.</p>
              <p className="muted">{c.bordering_method}.</p></Info></div>
          <ul className="plain choke-border">
            {c.bordering.map((b) => {
              const r = c.risk.bordering.find((x) => x.iso3 === b.iso3)
              return (
                <li key={b.iso3}>
                  {b.un_member ? <button type="button" className="link-btn row-link" onClick={() => onSelectCountry(b.iso3)}>{nameOf(b.iso3)}</button> : <span>{b.name}</span>}
                  <span className="muted"> · {!b.un_member ? 'not a UN member state: not scored' : r?.overall == null ? 'not ranked (insufficient data)' : `risk ${r.overall.toFixed(1)}, rank #${r.rank}`}</span>
                  {r && (r.conflict_fatalities || r.sanction_points || r.interstate_conflicts) ? <div className="muted small">
                    {r.conflict_fatalities ? `${r.conflict_fatalities.toLocaleString('en-US')} conflict deaths (UCDP ${r.conflict_year})` : ''}
                    {r.sanction_points ? `${r.conflict_fatalities ? ' · ' : ''}sanction points ${r.sanction_points}` : ''}
                    {r.interstate_conflicts ? ` · ${r.interstate_conflicts} interstate conflict${r.interstate_conflicts > 1 ? 's' : ''}` : ''}</div> : null}
                </li>
              )
            })}
          </ul>
        </div>

        <div className="prof-block">
          <div className="prof-title">Countries that depend on it <span className="badge info">estimated</span>{' '}
            <Info label="chokepoint dependence" sourceId="chokepoints"><p><b>Estimated, not reported.</b> {dep.method ?? ''}{dep.route_note ? ` (${dep.route_note}).` : ''}</p>
              <p className="muted">{dep.source ?? ''}</p></Info></div>
          {dep.rows.length > 0 && !coverage ? <p className="muted">{coverageFailed ? COVERAGE_FAILED : 'Loading…'}</p> : rows.length ? rows.slice(0, 10).map((r) => (
            <div key={r.iso3} className="prof-row">
              <button type="button" className="link-btn row-link prof-name" onClick={() => onSelectCountry(r.iso3)}>{nameOf(r.iso3)}</button>
              <span className="prof-bar"><i style={{ width: `${(100 * r.share) / maxDep}%` }} /></span><span className="prof-val">{pctShare(r.share)}</span>
            </div>
          )) : <p className="muted">Not estimated: {dep.not_estimated_reason}.</p>}
          {dep.rows.length > 0 && <p className="muted small">Share of the country&apos;s 2024 goods trade estimated to pass this chokepoint.</p>}
          {missing.length > 0 && (
            <details className="dis-ne">
              <summary>Not estimated ({missing.length})</summary>
              <ul className="plain">
                {[...coast].sort(byName).map((m) => <li key={m.iso3}><button type="button" className="link-btn row-link" onClick={() => onSelectCountry(m.iso3)}>{nameOf(m.iso3)}</button> <span className="muted">{m.reason}</span></li>)}
                {unplaced.length > 0 && <li><span className="muted">On neither side in the route rules:</span> {[...unplaced].sort(byName).map((m) => nameOf(m.iso3)).join(', ')}</li>}
              </ul>
            </details>
          )}
        </div>
        <p className="muted small">As of {c.as_of}. Information only: chokepoints never change a country&apos;s risk score or the weights.</p>
      </div>
    </aside>
  )
}
