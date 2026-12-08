import { CONTEXT_RAMP, DENSITY_BREAKS } from '../colors'
import { compact, fmtValue } from '../format'
import type { Admin1File, Country } from '../types'
import Info from './Info'

export type RegionMode = 'density' | 'plain'

interface Props {
  country: Country
  data: Admin1File
  mode: RegionMode
  hasDensity: boolean
  onMode: (m: RegionMode) => void
}

/** Compact card for the focus view: region coloring toggle, density legend, largest cities. */
export default function RegionCard({ country, data, mode, hasDensity, onMode }: Props) {
  const n = data.regions.features.length
  const cd = country.indicators.pop_density
  const ds = data.sources.density
  const edges = ['<1', ...DENSITY_BREAKS.slice(1).map(String), '100+']
  return (
    <div className="card region-card" aria-label="Regions">
      <div className="card-head">
        <h2>{country.name}: {n > 1 ? `${n} regions` : 'regions'}</h2>
        <div className="seg" role="group" aria-label="Region coloring">
          <button className={mode === 'density' ? 'on' : ''} disabled={!hasDensity} onClick={() => onMode('density')}
            title={hasDensity ? 'Color regions by population density' : 'No official regional density data for this country'}>Density</button>
          <button className={mode === 'plain' ? 'on' : ''} onClick={() => onMode('plain')}>Plain</button>
        </div>
      </div>
      {mode === 'density' && ds ? (
        <>
          <div className="dens-ramp">
            {CONTEXT_RAMP.map((c, i) => <span key={c} style={{ background: c }} title={`${edges[i]} per km²`} />)}
          </div>
          <div className="dens-ticks"><span>&lt;1</span><span>5</span><span>10</span><span>25</span><span>50</span><span>100+ people/km²</span></div>
          <div className="hint">
            {ds.source}{ds.source.includes(String(ds.year)) ? '' : ` (${ds.year})`}{' '}
            <Info label="regional density"><p>People per km² of land area, as published by the national statistics office. US figures are published per square mile and converted (÷ 2.59).</p>
              <p>Regional density is shown only where an official source publishes it (US, Canada). Nothing is estimated.</p></Info>
          </div>
        </>
      ) : (
        <div className="hint">
          {hasDensity ? 'Regions in the country\'s current map color.' : <>No official regional density data for {country.name}.</>}
          {cd && <> Country: <b>{fmtValue(cd.value, 'per km²')}</b> <span className="muted">({cd.source.replace('World Bank, ', 'WB ')}, {cd.year})</span></>}
        </div>
      )}
      {data.cities.length > 0 && (
        <div className="cities">
          Largest cities: {data.cities.map((c, i) => (
            <span key={c.name}>{i > 0 && ' · '}{c.name}{c.capital && <span className="muted"> (capital)</span>} <span className="muted">{compact(c.pop_max)}</span></span>
          ))}{' '}
          <Info label="cities"><p>The three places with the largest population estimate (pop_max, urban area) in Natural Earth populated places. Estimates are approximate and not from a census.</p></Info>
        </div>
      )}
    </div>
  )
}
