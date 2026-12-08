import { fmtValue } from '../format'
import { positionPct } from '../stats'

interface Props {
  value: number
  lo: number
  hi: number
  fixed: boolean
  unit: string
  worldMedian: number | null
  groupMedian: number | null
  groupLabel: string | null
  countryName: string
}

/** The whole scale, with the country (dot), the world median (solid tick) and the
 *  regional / EU median (hollow tick). Values off the scale are pinned to the edge. */
export default function PositionBar(p: Props) {
  const me = positionPct(p.value, p.lo, p.hi)
  const w = p.worldMedian === null ? null : positionPct(p.worldMedian, p.lo, p.hi)
  const g = p.groupMedian === null ? null : positionPct(p.groupMedian, p.lo, p.hi)
  const short = (v: number) => fmtValue(v, p.unit).replace(' of GDP', '').replace(' months', ' mo')
  return (
    <div className="posbar" aria-label={`${p.countryName} on the scale`}>
      <div className="posbar-track">
        {w && <span className="pb-tick world" style={{ left: `${w.pct}%` }} title={`World median: ${short(p.worldMedian!)}`} />}
        {g && <span className="pb-tick group" style={{ left: `${g.pct}%` }} title={`${p.groupLabel} median: ${short(p.groupMedian!)}`} />}
        <span className={`pb-dot ${me.out ? 'pinned' : ''}`} style={{ left: `${me.pct}%` }}
          title={`${p.countryName}: ${short(p.value)}${me.out ? ' (beyond the scale shown)' : ''}`}>
          {me.out === 1 ? '▸' : me.out === -1 ? '◂' : ''}
        </span>
      </div>
      <div className="posbar-ends">
        <span>{p.fixed ? '' : '≤'}{short(p.lo)}</span>
        <span className="posbar-key">
          <i className="k-dot" />{p.countryName}
          {p.worldMedian !== null && <><i className="k-world" />World {short(p.worldMedian)}</>}
          {p.groupMedian !== null && <><i className="k-group" />{p.groupLabel} {short(p.groupMedian)}</>}
        </span>
        <span>{p.fixed ? '' : '≥'}{short(p.hi)}</span>
      </div>
    </div>
  )
}
