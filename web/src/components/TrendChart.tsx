import {
  CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { fmtValue } from '../format'
import type { Benchmark } from '../types'

interface Props {
  points: [number, number][]
  unit: string
  /** dashed reference lines (cited conventions, e.g. 60% debt, WGI world average 0) */
  benchmarks?: Benchmark[]
  /** regional / EU median per year */
  medianPoints?: [number, number][]
  medianLabel?: string
  countryName?: string
}

const AXIS = '#9c9c9c'
const COUNTRY = '#6aabf1'
const MEDIAN = '#b8b8b8'
const BENCH = '#e0a43a'

/** Merge series on year. Years missing from a series stay null (a visible gap, never interpolated). */
export function mergeSeries(points: [number, number][], median: [number, number][] = []) {
  const years = [...new Set([...points.map((p) => p[0]), ...median.map((p) => p[0])])].sort((a, b) => a - b)
  const v = new Map(points), m = new Map(median)
  const first = points[0]?.[0] ?? years[0]
  const last = points[points.length - 1]?.[0] ?? years[years.length - 1]
  return years
    .filter((y) => y >= first && y <= last)
    .map((year) => ({ year, value: v.get(year) ?? null, median: m.get(year) ?? null }))
}

function tickFmt(unit: string) {
  return (v: number) => {
    if (unit === 'fatalities' || unit === 'count') return Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v))
    if (unit.startsWith('index')) return v.toFixed(1)
    return Math.abs(v) >= 100 ? v.toFixed(0) : String(Number(v.toFixed(1)))
  }
}

export default function TrendChart({ points, unit, benchmarks = [], medianPoints = [], medianLabel, countryName }: Props) {
  if (!points || points.length < 2) return <div className="trend-empty">Not enough history for a trend</div>
  const data = mergeSeries(points, medianPoints)
  const hasMedian = data.some((d) => d.median !== null)
  return (
    <div className="trend" aria-label={`Trend ${points[0][0]}–${points[points.length - 1][0]}`}>
      <ResponsiveContainer width="100%" height={112}>
        <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#262c37" />
          <XAxis dataKey="year" tick={{ fill: AXIS, fontSize: 10 }} tickLine={false}
            axisLine={{ stroke: '#474747' }} interval="preserveStartEnd" minTickGap={26} />
          <YAxis width={34} tick={{ fill: AXIS, fontSize: 10 }} tickLine={false} axisLine={false}
            tickCount={4} domain={['auto', 'auto']} tickFormatter={tickFmt(unit)} />
          {benchmarks.map((b) => (
            <ReferenceLine key={b.label} y={b.value} stroke={BENCH} strokeDasharray="2 3" strokeWidth={1.2}
              ifOverflow="extendDomain" />
          ))}
          <Tooltip
            cursor={{ stroke: '#474747' }}
            contentStyle={{ background: '#151b26', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, fontSize: 12 }}
            labelStyle={{ color: '#efefef' }}
            itemStyle={{ color: '#efefef' }}
            formatter={(v, name) => [fmtValue(Number(v), unit), name === 'median' ? `${medianLabel} median` : countryName ?? '']}
            separator=": "
          />
          {hasMedian && (
            <Line type="linear" dataKey="median" stroke={MEDIAN} strokeWidth={1.5} strokeDasharray="5 3"
              dot={false} activeDot={false} isAnimationActive={false} connectNulls={false} />
          )}
          <Line type="linear" dataKey="value" stroke={COUNTRY} strokeWidth={2} connectNulls={false}
            dot={false} activeDot={{ r: 4, stroke: '#0b0f17', strokeWidth: 2 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
      <div className="trend-key">
        <span><i className="kl country" />{countryName ?? 'Country'}</span>
        {hasMedian && <span><i className="kl median" />{medianLabel} median</span>}
        {benchmarks.map((b) => (
          <span key={b.label}><i className="kl bench" /><a href={b.source_url} target="_blank" rel="noreferrer" title={b.source}>{b.label}</a></span>
        ))}
      </div>
    </div>
  )
}
