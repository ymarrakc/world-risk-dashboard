import { INSUFFICIENT, NO_DATA, NOT_SCORED, rampOf, type Bins } from '../colors'
import { fmtValue } from '../format'
import type { Measure } from '../measures'

interface Props {
  measure: Measure
  bins: Bins
  coverageThreshold: number
}

export default function Legend({ measure, bins, coverageThreshold }: Props) {
  const RAMP = rampOf(measure.ramp)
  const edges = [bins.min, ...bins.breaks, bins.max]
  const short = (v: number) => (measure.tickPrefix ?? '') + (
    measure.unit === '% of GDP' ? `${v.toFixed(0)}%` : measure.unit === 'people' || measure.unit === 'US$'
      ? fmtValue(v, measure.unit) : measure.unit === 'score' ? v.toFixed(0) : v.toFixed(1))
  return (
    <div className="legend" aria-label="Map legend">
      <div className="legend-title">{measure.label}</div>
      <div className="legend-note">{measure.note}</div>
      <div className="legend-ramp" role="list">
        {RAMP.map((c, i) => (
          <div key={c + i} className="legend-bin" role="listitem"
            title={`${short(edges[i])} – ${short(edges[i + 1])}`}>
            <span className="swatch" style={{ background: c }} />
            {i === 0 || i === RAMP.length - 1 || bins.kind === 'linear' ? (
              <span className="legend-tick">{short(edges[i])}</span>
            ) : <span className="legend-tick" />}
          </div>
        ))}
      </div>
      <div className="legend-ends" aria-hidden>
        <span>{measure.ramp === 'context' ? 'lower' : measure.ramp === 'risk_reversed' ? '◂ more risk' : '◂ less risk'}</span>
        <span>{measure.ramp === 'context' ? 'higher' : measure.ramp === 'risk_reversed' ? 'less risk ▸' : 'more risk ▸'}</span>
      </div>
      <div className="legend-scale-note">
        {bins.kind === 'quantile'
          ? `${RAMP.length} quantile bins (equal number of countries per color), max ${short(bins.max)}`
          : 'Equal-width bins on 0–100'}
      </div>
      <div className="legend-specials">
        <span><i className="swatch" style={{ background: NO_DATA }} /> No data</span>
        {measure.id === 'overall' && (
          <span><i className="swatch hatched" style={{ background: INSUFFICIENT }} /> Insufficient data (&lt;{Math.round(coverageThreshold * 100)}% coverage)</span>
        )}
        <span><i className="swatch" style={{ background: NOT_SCORED, border: '1px solid #3a4150' }} /> Not a UN member state (not scored)</span>
      </div>
    </div>
  )
}
