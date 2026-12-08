import type { ReactNode } from 'react'
import { CONTEXT_RAMP } from '../colors'
import type { Admin1File, Country } from '../types'
import Info from './Info'

export type RegionMode = 'density' | 'plain'

/** Region coloring toggle (only shown where official regional density exists: US, Canada). */
export function RegionToggle({ mode, onMode }: { mode: RegionMode; onMode: (m: RegionMode) => void }) {
  return (
    <div className="legend-sub">
      <span className="muted">Regions</span>
      <div className="seg" role="group" aria-label="Region coloring">
        <button className={mode === 'density' ? 'on' : ''} onClick={() => onMode('density')}>Density</button>
        <button className={mode === 'plain' ? 'on' : ''} onClick={() => onMode('plain')}>Plain</button>
      </div>
    </div>
  )
}

/** Density legend: replaces the generic legend in the focus view (never stacked with it). */
export default function RegionCard({ country, data, onMode, children }: {
  country: Country; data: Admin1File; onMode: (m: RegionMode) => void; children?: ReactNode
}) {
  const ds = data.sources.density!
  return (
    <div className="legend compact region-card" aria-label="Population density legend">
      <div className="legend-line">
        <span className="legend-title">Population density · {country.name}</span>
        <span className="legend-end">&lt;1</span>
        <span className="legend-strip">{CONTEXT_RAMP.map((c) => <span key={c} style={{ background: c }} />)}</span>
        <span className="legend-end">100+ /km²</span>
        <Info label="regional density" sourceId="regional_density">
          <p>People per km² of land area by region, breaks at 1, 5, 10, 25, 50 and 100. As published by {ds.source} ({ds.year}).
            US figures are published per square mile and converted (÷ 2.59).</p>
          <p>Regional density is shown only where an official statistics office publishes it (US, Canada). Nothing is estimated.</p>
        </Info>
      </div>
      <RegionToggle mode="density" onMode={onMode} />
      {children}
    </div>
  )
}
