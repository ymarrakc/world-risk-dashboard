import type { ReactNode } from 'react'
import { INSUFFICIENT, NO_DATA, NOT_SCORED, rampOf, type Bins } from '../colors'
import { fmtValue } from '../format'
import type { Measure } from '../measures'
import Info from './Info'

interface Props {
  measure: Measure
  bins: Bins
  coverageThreshold: number
  /** extra one-line rows (conflict layer, region toggle, color-mode toggle) */
  children?: ReactNode
}

/** One-line compact legend: title, ramp with end labels; details behind ⓘ. */
export default function Legend({ measure, bins, coverageThreshold, children }: Props) {
  const RAMP = rampOf(measure.ramp)
  const edges = [bins.min, ...bins.breaks, bins.max]
  const short = (v: number) => (measure.tickPrefix ?? '') + (
    measure.unit === '% of GDP' ? `${v.toFixed(0)}%` : measure.unit === 'people' || measure.unit === 'US$'
      ? fmtValue(v, measure.unit) : measure.unit === 'score' ? v.toFixed(0) : v.toFixed(1))
  const lowLabel = measure.ramp === 'context' ? 'lower' : measure.ramp === 'risk_reversed' ? 'more risk' : 'less risk'
  const highLabel = measure.ramp === 'context' ? 'higher' : measure.ramp === 'risk_reversed' ? 'less risk' : 'more risk'
  return (
    <div className="legend compact" aria-label="Map legend">
      <div className="legend-line">
        <span className="legend-title" title={measure.label}>{measure.label}</span>
        <span className="legend-end">{short(edges[0])}</span>
        <span className="legend-strip" role="list">
          {RAMP.map((c, i) => (
            <span key={c + i} role="listitem" style={{ background: c }} title={`${short(edges[i])} – ${short(edges[i + 1])}`} />
          ))}
        </span>
        <span className="legend-end">{short(edges[edges.length - 1])}</span>
        <span className="legend-dir" aria-label={`left ${lowLabel}, right ${highLabel}`}>{lowLabel} → {highLabel}</span>
        <Info label="legend" sourceId={measure.id}>
          <p><b>{measure.label}.</b> {measure.note}. Left = {lowLabel}, right = {highLabel}.</p>
          <p>{bins.kind === 'quantile' ? `${RAMP.length} quantile bins (equal number of countries per color).` : 'Equal-width bins on 0–100.'}</p>
          <p className="legend-specials">
            <span><i className="swatch" style={{ background: NO_DATA }} /> No data</span>
            {measure.kind === 'score' && <span><i className="swatch" style={{ background: INSUFFICIENT }} /> Insufficient data (&lt;{Math.round(coverageThreshold * 100)}% coverage or &lt;3 pillars){measure.id === 'overall' ? '; on this map they show a provisional score, hatched (thin data)' : ''}</span>}
            <span><i className="swatch" style={{ background: NOT_SCORED, border: '1px solid #3a4150' }} /> Not a UN member state (not scored)</span>
          </p>
        </Info>
      </div>
      {children}
    </div>
  )
}
