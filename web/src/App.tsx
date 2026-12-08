import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AboutScore from './components/AboutScore'
import CountryPanel, { type Tab } from './components/CountryPanel'
import GlobeView, { type MarkerDatum, type PointDatum } from './components/GlobeView'
import RelationsLegend from './components/RelationsLegend'
import RegionCard, { type RegionMode } from './components/RegionCard'
import HowItWorks from './components/HowItWorks'
import Legend from './components/Legend'
import RankTable from './components/RankTable'
import WeightSliders from './components/WeightSliders'
import {
  colorFor, CONFLICT_COLOR, densityColor, INSUFFICIENT, mix, NOT_SCORED, plainRegionColor, rampOf, RELATION_NONE,
  RELATION_SELF, relationShade, SURFACE,
} from './colors'
import { dirLabel, KIND_LABEL, relationView } from './relations'
import { buildAnchors, focusAltitude, loadAdmin1, loadDataset } from './data'
import { escapeHtml, fmtValue } from './format'
import { binsFor, buildMeasures, colorValueOf } from './measures'
import { scoreAll } from './score'
import type { Admin1File, Dataset, RegionFeature, Weights } from './types'

const REPO = 'https://github.com/ymarrakc/world-risk-dashboard'
const TWEEN_MS = 650

function useHashView(): ['map' | 'how', (v: 'map' | 'how') => void] {
  const read = () => (window.location.hash.startsWith('#/how') ? 'how' : 'map')
  const [view, setView] = useState<'map' | 'how'>(read)
  useEffect(() => {
    const on = () => setView(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [view, (v) => { window.location.hash = v === 'how' ? '#/how' : '#/' }]
}

export default function App() {
  const [ds, setDs] = useState<Dataset | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { loadDataset().then(setDs).catch((e) => setError(String(e))) }, [])

  if (error) return <div className="loading">Could not load data: {error}</div>
  if (!ds) return <div className="loading"><div className="spinner" />Loading data…</div>
  return <Dashboard ds={ds} />
}

function Dashboard({ ds }: { ds: Dataset }) {
  const { meta, countries } = ds
  const [view, setView] = useHashView()
  const measures = useMemo(() => buildMeasures(meta), [meta])
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const [measureId, setMeasureId] = useState(() => params.get('measure') ?? 'overall')
  const measure = measures.find((m) => m.id === measureId) ?? measures[0]
  const [weights, setWeights] = useState<Weights>({ ...meta.default_weights })
  const [selected, setSelected] = useState<string | null>(() => {
    const m = window.location.hash.match(/^#\/c\/([A-Z]{3})/)
    return m && countries.some((c) => c.iso3 === m[1]) ? m[1] : null
  })
  const [hovered, setHovered] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>(() => {
    const m = window.location.hash.match(/^#\/c\/[A-Z]{3}\/(\w+)/)
    const ok: Tab[] = ['overview', 'economy', 'governance', 'conflict', 'geopolitics', 'alliances']
    return m && ok.includes(m[1] as Tab) ? (m[1] as Tab) : 'overview'
  })
  const [autoRotate, setAutoRotate] = useState(true)
  const [focus, setFocus] = useState<{ lat: number; lng: number; key: number; altitude?: number } | null>(null)
  const [showAbout, setShowAbout] = useState(false)
  const [blocId, setBlocId] = useState<string>(() => params.get('bloc') ?? '')
  const [showConflict, setShowConflict] = useState(() => (params.get('layers') ?? '').includes('conflict'))
  // Phase 5: 'relations' colors the world by relation to the selected country (auto when zoomed out)
  const [colorMode, setColorMode] = useState<'risk' | 'relations'>('risk')
  const manualMode = useRef(false)
  const [search, setSearch] = useState('')
  const [admin1, setAdmin1] = useState<Admin1File | null>(null)
  const [regionMode, setRegionMode] = useState<RegionMode>('density')

  const byIso = useMemo(() => new Map(countries.map((c) => [c.iso3, c])), [countries])
  const anchors = useMemo(() => buildAnchors(ds), [ds])
  const scored = useMemo(() => {
    try { return scoreAll(countries, weights) } catch { return scoreAll(countries, meta.default_weights) }
  }, [countries, weights, meta.default_weights])
  const bins = useMemo(() => binsFor(measure, countries, scored), [measure, countries, scored])

  const blocMembers = useMemo(() => {
    const b = ds.alliances?.blocs.find((x) => x.id === blocId)
    return b ? new Set(b.members.map((m) => m.iso3)) : null
  }, [ds.alliances, blocId])

  const nameOf = useCallback((code: string) => {
    const c = byIso.get(code)
    if (c) return c.name
    const bloc = ds.relations?.blocs[code]
    if (bloc) return bloc.name
    const f = ds.geo.features.find((x) => x.properties.iso3 === code)
    return f ? f.properties.name : code
  }, [byIso, ds.relations, ds.geo])

  // ---------- relations view (replaces arcs) ----------
  const relView = useMemo(() => (selected ? relationView(selected, ds.relations) : null), [selected, ds.relations])
  const relationsOn = !!selected && !!ds.relations && colorMode === 'relations'
  useEffect(() => { manualMode.current = false; setColorMode('risk') }, [selected])
  const onAltitude = useCallback((alt: number) => {
    if (!selected || manualMode.current) return
    if (alt > 1.6) setColorMode('relations')       // zoomed out to a world view
    else if (alt < 1.2) setColorMode('risk')        // back in the focus view
  }, [selected])
  const pickMode = (m: 'risk' | 'relations') => { manualMode.current = true; setColorMode(m) }
  const worldView = () => {
    const a = selected ? anchors.get(selected) : null
    manualMode.current = false
    if (a) setFocus({ lat: a.lat, lng: a.lng, altitude: 2.35, key: Date.now() })
  }

  // ---------- target colors + smooth recolor tween ----------
  const target = useMemo(() => {
    const m = new Map<string, string>()
    if (relationsOn && relView) {
      for (const c of countries) {
        const r = relView.byCountry.get(c.iso3)
        m.set(c.iso3, c.iso3 === selected ? RELATION_SELF : r ? relationShade(r.kind, r.dir) : RELATION_NONE)
      }
      return m
    }
    const ramp = rampOf(measure.ramp)
    for (const c of countries) {
      if (measure.id === 'overall' && c.insufficient) m.set(c.iso3, INSUFFICIENT)
      else m.set(c.iso3, colorFor(colorValueOf(measure, c, scored), bins, ramp))
    }
    return m
  }, [countries, measure, scored, bins, relationsOn, relView, selected])

  const [shown, setShown] = useState<Map<string, string>>(target)
  const shownRef = useRef(shown)
  useEffect(() => {
    const from = new Map(shownRef.current)
    const start = performance.now()
    let raf = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / TWEEN_MS)
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2 // ease in-out
      const next = new Map<string, string>()
      target.forEach((to, iso) => next.set(iso, mix(from.get(iso) ?? to, to, e)))
      shownRef.current = next
      setShown(next)
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target])

  const colorOf = useCallback((iso3: string, unMember: boolean) => {
    if (!unMember) return NOT_SCORED
    const base = shown.get(iso3) ?? NOT_SCORED
    if (blocMembers && !blocMembers.has(iso3)) return mix(base, SURFACE, 0.72)
    return base
  }, [shown, blocMembers])

  const altitudeOf = useCallback((iso3: string, unMember: boolean) => {
    if (!unMember) return iso3 === hovered ? 0.012 : 0.006
    if (iso3 === hovered) return 0.07
    if (iso3 === selected) return 0.05
    if (blocMembers?.has(iso3)) return 0.03
    return 0.012
  }, [hovered, selected, blocMembers])

  const labelOf = useCallback((iso3: string, name: string, unMember: boolean) => {
    if (!unMember) {
      const note = iso3 === 'ESH'
        ? 'Non-self-governing territory (UN list); drawn separately from Morocco. Not scored.'
        : 'Not a UN member state: not scored (see methodology)'
      return `<div class="tip"><b>${escapeHtml(name)}</b><div class="tip-muted">${note}</div></div>`
    }
    const c = byIso.get(iso3)
    if (!c) return escapeHtml(name)
    if (relationsOn && relView && selected) {
      const sel = nameOf(selected)
      if (iso3 === selected) return `<div class="tip"><b>${escapeHtml(c.name)}</b><div class="tip-muted">Selected country</div></div>`
      const r = relView.byCountry.get(iso3)
      if (!r) return `<div class="tip"><b>${escapeHtml(c.name)}</b><div class="tip-muted">No relation with ${escapeHtml(sel)} in the tracked datasets</div></div>`
      const lines = r.items.slice(0, 4).map(({ r: x, dir, via }) =>
        `<div><b>${escapeHtml(KIND_LABEL[x.type])}</b> · ${escapeHtml(dirLabel(x.type, dir, sel))}${via ? ` (via ${escapeHtml(nameOf(via))})` : ''}<div class="tip-muted">${escapeHtml(x.title)} · ${escapeHtml(x.source)}, as of ${escapeHtml(x.as_of)}</div></div>`).join('')
      const more = r.items.length > 4 ? `<div class="tip-muted">+${r.items.length - 4} more in the Geopolitics tab</div>` : ''
      return `<div class="tip"><b>${escapeHtml(c.name)}</b>${lines}${more}</div>`
    }
    const v = measure.value(c, scored)
    const year = measure.year?.(c)
    const src = measure.source?.(c)
    const s = scored.get(iso3)
    let valueLine: string
    if (measure.id === 'overall' && c.insufficient) valueLine = `<span class="tip-muted">Insufficient data (${Math.round(c.coverage * 100)}% coverage)</span>`
    else valueLine = `${escapeHtml(measure.label)}: <b>${fmtValue(v, measure.unit)}</b>${year ? ` <span class="tip-muted">(${year})</span>` : ''}`
    return `<div class="tip"><b>${escapeHtml(c.name)}</b>
      <div>${valueLine}</div>
      ${s?.rank ? `<div class="tip-muted">Risk rank ${s.rank} · score ${s.overall?.toFixed(1)}</div>` : ''}
      ${src ? `<div class="tip-muted">Source: ${escapeHtml(src)}</div>` : ''}</div>`
  }, [byIso, measure, scored, relationsOn, relView, selected, nameOf])

  // ---------- selection ----------
  const select = useCallback((iso3: string) => {
    if (!byIso.has(iso3)) return
    setSelected(iso3)
    window.history.replaceState(null, '', `#/c/${iso3}`)
    setAutoRotate(false)
    const a = anchors.get(iso3)
    if (a) setFocus({ lat: a.lat, lng: a.lng, altitude: focusAltitude(a.span), key: Date.now() })
  }, [byIso, anchors])

  // deep link (#/c/ISO3): fly there once the globe is up
  useEffect(() => {
    if (selected) {
      const a = anchors.get(selected)
      if (a) setFocus({ lat: a.lat, lng: a.lng, altitude: focusAltitude(a.span), key: Date.now() })
      setAutoRotate(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- focus view: regions of the selected country, loaded on demand ----------
  useEffect(() => {
    let live = true
    setAdmin1(null)
    if (selected) loadAdmin1(selected).then((d) => { if (live) setAdmin1(d) })
    return () => { live = false }
  }, [selected])

  const hasDensity = !!admin1?.sources.density
  const effectiveMode: RegionMode = hasDensity ? regionMode : 'plain'
  const focusRegions = useMemo(
    () => (admin1 && admin1.iso3 === selected && admin1.regions.features.length > 1 && colorMode === 'risk'
      ? { iso3: admin1.iso3, features: admin1.regions.features } : null),
    [admin1, selected, colorMode],
  )
  const regionColorOf = useCallback((f: RegionFeature, idx: number) => {
    if (effectiveMode === 'density') return densityColor(f.properties.density?.value)
    return plainRegionColor(shown.get(selected ?? '') ?? NOT_SCORED, idx)
  }, [effectiveMode, shown, selected])
  const regionLabelOf = useCallback((f: RegionFeature, iso3: string) => {
    const d = f.properties.density
    const src = admin1?.sources.density
    return `<div class="tip"><b>${escapeHtml(f.properties.name)}</b>${f.properties.type ? ` <span class="tip-muted">${escapeHtml(f.properties.type)}</span>` : ''}
      <div class="tip-muted">${escapeHtml(nameOf(iso3))}</div>
      ${d && src ? `<div>Density: <b>${fmtValue(d.value, 'per km²')}</b> <span class="tip-muted">(${d.year}; published ${escapeHtml(d.published)})</span></div><div class="tip-muted">Population ${d.population.toLocaleString('en-US')} · ${escapeHtml(src.source)}</div>` : ''}
      <div class="tip-muted">Boundaries: Natural Earth admin-1</div></div>`
  }, [admin1, nameOf])
  const markers = useMemo<MarkerDatum[]>(() => {
    if (!admin1 || admin1.iso3 !== selected || colorMode !== 'risk') return []
    const cityNames = new Set(admin1.cities.map((c) => c.name))
    // priority order for decluttering: cities first, then regions (largest first)
    return [
      ...admin1.cities.map((c) => ({ kind: 'city' as const, name: c.name, lat: c.lat, lng: c.lng, capital: c.capital })),
      ...admin1.labels.filter((l) => !cityNames.has(l.name)).map((l) => ({ kind: 'region' as const, ...l })),
    ]
  }, [admin1, selected, colorMode])

  // ---------- conflict events layer ----------
  const conflictPoints = useMemo<PointDatum[]>(() => {
    if (!showConflict || !ds.conflict) return []
    return ds.conflict.cells.map((e) => ({
      kind: 'conflict' as const, lat: e.lat, lng: e.lng, iso3: e.iso3, color: CONFLICT_COLOR,
      radius: Math.min(1.1, 0.14 + Math.sqrt(e.fatalities) * 0.012),
      altitude: 0.006 + Math.min(0.09, Math.log10(1 + e.fatalities) * 0.018),
      label: `<div class="tip"><b>${e.fatalities.toLocaleString('en-US')} fatalities</b> <span class="tip-muted">(${e.year})</span><div class="tip-muted">${e.events} UCDP events in this 1° cell · ${escapeHtml(nameOf(e.iso3))}</div></div>`,
    }))
  }, [showConflict, ds.conflict, nameOf])

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = search.trim().toLowerCase()
    if (!q) return
    const hit = countries.find((c) => c.name.toLowerCase() === q || c.iso3.toLowerCase() === q)
      ?? countries.find((c) => c.name.toLowerCase().startsWith(q))
      ?? countries.find((c) => c.name.toLowerCase().includes(q))
    if (hit) { select(hit.iso3); setSearch('') }
  }

  const [wide, setWide] = useState(window.innerWidth > 800)
  useEffect(() => {
    const on = () => setWide(window.innerWidth > 800)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  if (view === 'how') return <HowItWorks ds={ds} onBack={() => setView('map')} />

  const groups = [...new Set(measures.map((m) => m.group))]
  const selectedCountry = selected ? byIso.get(selected) ?? null : null
  const conflictAvailable = countries.some((c) => c.pillars.conflict !== null)

  return (
    <div className="app">
      <GlobeView
        features={ds.geo.features}
        focusRegions={focusRegions}
        regionColorOf={regionColorOf}
        regionLabelOf={regionLabelOf}
        markers={markers}
        smallStates={ds.smallStates}
        colorOf={colorOf}
        altitudeOf={altitudeOf}
        labelOf={labelOf}
        extraPoints={conflictPoints}
        onAltitude={onAltitude}
        onHover={setHovered}
        onSelect={select}
        focus={focus}
        autoRotate={autoRotate}
        onUserInteract={() => setAutoRotate(false)}
        offsetX={wide ? (selectedCountry ? -30 : 190) : 0}
      />

      <header className="topbar">
        <div className="brand">
          <h1>World Risk Dashboard</h1>
          <span className="tagline">Country risk &amp; geopolitics · {countries.length} UN member states</span>
        </div>
        <div className="controls">
          <label className="ctl">
            <span>Color by</span>
            <select value={measureId} onChange={(e) => setMeasureId(e.target.value)} aria-label="Measure">
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  {measures.filter((m) => m.group === g).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <form onSubmit={onSearch} className="ctl search">
            <input list="country-list" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search a country…" aria-label="Search a country" />
            <datalist id="country-list">{countries.map((c) => <option key={c.iso3} value={c.name} />)}</datalist>
          </form>
          {ds.alliances && (
            <label className="ctl">
              <span>Bloc</span>
              <select value={blocId} onChange={(e) => setBlocId(e.target.value)} aria-label="Highlight a bloc">
                <option value="">None</option>
                {ds.alliances.blocs.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.members.length})</option>)}
              </select>
            </label>
          )}
          <div className="toggles">
            {ds.conflict && (
              <label className="toggle"><input type="checkbox" checked={showConflict} onChange={(e) => setShowConflict(e.target.checked)} /> Conflict events</label>
            )}
            <label className="toggle"><input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} /> Rotate</label>
          </div>
          <button className="link-btn" onClick={() => setView('how')}>How it works</button>
        </div>
      </header>

      <div className="sidebar">
        {relationsOn && relView && selectedCountry ? (
          <RelationsLegend country={selectedCountry} view={relView} relations={ds.relations!} nameOf={nameOf} />
        ) : (
          <Legend measure={measure} bins={bins} coverageThreshold={meta.coverage_threshold} />
        )}
        {selectedCountry && ds.relations && (
          <div className="card mode-card">
            <span className="muted">Color the map by</span>
            <div className="seg" role="group" aria-label="Map coloring">
              <button className={!relationsOn ? 'on' : ''} onClick={() => pickMode('risk')}>{measure.kind === 'score' ? 'Risk score' : 'Measure'}</button>
              <button className={relationsOn ? 'on' : ''} onClick={() => pickMode('relations')}>Relations</button>
            </div>
            <button className="link-btn" onClick={worldView} title="Zoom out to a world view (relations color the map automatically)">World view</button>
          </div>
        )}
        {showConflict ? (
          <div className="card layer-legend">
            <span><i className="dot" style={{ background: CONFLICT_COLOR }} />conflict fatalities ({ds.conflict?.year})</span>
          </div>
        ) : null}
        {selectedCountry && admin1 && admin1.iso3 === selectedCountry.iso3 && !relationsOn && (
          <RegionCard country={selectedCountry} data={admin1} mode={effectiveMode} hasDensity={hasDensity}
            onMode={setRegionMode} />
        )}
        <WeightSliders weights={weights} defaults={meta.default_weights} onChange={setWeights}
          conflictAvailable={conflictAvailable} onAbout={() => setShowAbout(true)} />
        <RankTable countries={countries} scored={scored} selected={selected} onSelect={select} highlight={blocMembers} />
      </div>

      {selectedCountry && (
        <CountryPanel country={selectedCountry} countries={countries} meta={meta} scored={scored.get(selectedCountry.iso3)}
          relations={ds.relations} alliances={ds.alliances} nameOf={nameOf}
          tab={tab} setTab={setTab} onClose={() => { setSelected(null); window.history.replaceState(null, '', '#/') }} />
      )}

      <footer className="footer">
        Data as of {meta.generated_at} ·{' '}
        <a href={`${REPO}/blob/main/DATA_SOURCES.md`} target="_blank" rel="noreferrer">Data sources</a> ·{' '}
        <a href={`${REPO}/blob/main/METHODOLOGY.md`} target="_blank" rel="noreferrer">Methodology</a> ·{' '}
        <a href={`${REPO}/blob/main/VALIDATION.md`} target="_blank" rel="noreferrer">Validation</a> ·{' '}
        <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
      </footer>

      {showAbout && <AboutScore meta={meta} onClose={() => setShowAbout(false)} />}
    </div>
  )
}
