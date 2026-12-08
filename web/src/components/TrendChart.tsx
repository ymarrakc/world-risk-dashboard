import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fmtValue } from '../format'

interface Props {
  points: [number, number][]
  unit: string
}

export default function TrendChart({ points, unit }: Props) {
  if (!points || points.length < 2) return <div className="trend-empty">Not enough history for a trend</div>
  const data = points.map(([year, value]) => ({ year, value }))
  return (
    <div className="trend" aria-label="10-year trend">
      <ResponsiveContainer width="100%" height={70}>
        <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
          <XAxis dataKey="year" tick={{ fill: '#9c9c9c', fontSize: 10 }} tickLine={false}
            axisLine={{ stroke: '#474747' }} interval="preserveStartEnd" minTickGap={24} />
          <YAxis hide domain={['auto', 'auto']} />
          <Tooltip
            cursor={{ stroke: '#474747' }}
            contentStyle={{ background: '#151b26', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 6, fontSize: 12 }}
            labelStyle={{ color: '#efefef' }}
            itemStyle={{ color: '#efefef' }}
            formatter={(v) => [fmtValue(Number(v), unit), '']}
            separator=""
          />
          <Line type="monotone" dataKey="value" stroke="#6aabf1" strokeWidth={2}
            dot={false} activeDot={{ r: 4, stroke: '#0b0f17', strokeWidth: 2 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
