import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AboutScore from './components/AboutScore'
import CountryPanel, { type Tab } from './components/CountryPanel'
import GlobeView, { type MarkerDatum, type PointDatum } from './components/GlobeView'
import RelationsLegend from './components/RelationsLegend'
import RegionCard, { RegionToggle, type RegionMode } from './components/RegionCard'
import HowItWorks from './components/HowItWorks'
import SourcesPage from './components/SourcesPage'
import LayersMenu from './components/LayersMenu'
import TerritoryCard from './components/TerritoryCard'
import Info from './components/Info'
import Legend from './components/Legend'
import RankTable from './components/RankTable'
import WeightSliders from './components/WeightSliders'
import {
  colorFor, CONFLICT_COLOR, densityColor, INSUFFICIENT, mix, NOT_SCORED, plainRegionColor, rampOf, RELATION_NONE,
  RELATION_SELF, relationShade, withAlpha,
} from './colors'
import { dirLabel, KIND_LABEL, relationView } from './relations'
import { overlayPaths } from './hatch'
import { focusColor } from './focusMode'
import { ALLIANCE_MEMBER, ALLIANCE_OTHER, allianceColor, allianceStatus, fullMembers, otherMembers } from './alliance'
import { energyPoints, FUEL_COLORS, type EnergySitesFile } from './energy'
import { admin1Loader, buildAnchors, focusAltitude, loadDataset } from './data'
import { escapeHtml, fmtValue } from './format'
import { binsFor, buildMeasures, colorValueOf } from './measures'
import { scoreAll } from './score'
import type { Admin1File, Dataset, PillarId, RegionFeature, Weights } from './types'

const REPO = 'https://github.com/ymarrakc/world-risk-dashboard'
const TWEEN_MS = 650

type View = 'map' | 'how' | 'sources'
function readView(): View {
  const h = window.location.hash
  return h.startsWith('#/how') ? 'how' : h.startsWith('#/sources') ? 'sources' : 'map'
}
function useHashView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(readView)
  useEffect(() => {
    const on = () => setView(readView())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [view, (v) => { window.location.hash = v === 'how' ? '#/how' : v === 'sources' ? '#/sources' : '#/' }]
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
  const [showDisputed, setShowDisputed] = useState(() => (params.get('layers') ?? '').includes('disputed'))
  const [showEnergy, setShowEnergy] = useState(() => (params.get('layers') ?? '').includes('energy'))
  const [energyFile, setEnergyFile] = useState<EnergySitesFile | null>(null)
  // Phase 5: 'relations' colors the world by relation to the selected country (auto when zoomed out)
  const [colorMode, setColorMode] = useState<'risk' | 'relations'>('risk')
  const manualMode = useRef(false)
  const [search, setSearch] = useState('')
  const [admin1, setAdmin1] = useState<Admin1File | null>(null)
  // Step 1 transition sequencing: fly first with the current shapes; when the flight ends, swap
  // the focus layers in all at once and fade them in (opacity only).
  const [transitioning, setTransitioning] = useState<boolean>(() => /^#\/c\/[A-Z]{3}/.test(window.location.hash))
  const [focusData, setFocusData] = useState<Admin1File | null>(null) // layers currently drawn
  const focusIso = focusData?.iso3 ?? null
  const [fade, setFade] = useState(1)
  const [underlay, setUnderlay] = useState<string | null>(null)
  const flyKey = useRef(0)
  const [territory, setTerritory] = useState<string | null>(null)
  // Focus mode: tighter zoom + other countries greyed; double-click / Esc / button restores the previous view
  const [focusMode, setFocusMode] = useState<boolean>(() => /^#\/c\/[A-Z]{3}/.test(window.location.hash))
  const lastPov = useRef<{ lat: number; lng: number; altitude: number }>({ lat: 20, lng: 10, altitude: 2.4 })
  const prevPov = useRef<{ lat: number; lng: number; altitude: number }>({ lat: 20, lng: 10, altitude: 2.4 })
  const suppressAuto = useRef(false)
  const [regionMode, setRegionMode] = useState<RegionMode>('density')

  const byIso = useMemo(() => new Map(countries.map((c) => [c.iso3, c])), [countries])
  const anchors = useMemo(() => buildAnchors(ds), [ds])
  // sliders move instantly; the (map-wide) re-score waits until the slider pauses for 120 ms
  const [scoreWeights, setScoreWeights] = useState<Weights>(weights)
  useEffect(() => { const t = window.setTimeout(() => setScoreWeights(weights), 120); return () => clearTimeout(t) }, [weights])
  const scored = useMemo(() => {
    try { return scoreAll(countries, scoreWeights) } catch { return scoreAll(countries, meta.default_weights) }
  }, [countries, scoreWeights, meta.default_weights])
  const bins = useMemo(() => binsFor(measure, countries, scored), [measure, countries, scored])

  const bloc = useMemo(() => ds.alliances?.blocs.find((x) => x.id === blocId) ?? null, [ds.alliances, blocId])
  const blocMembers = useMemo(() => (bloc ? new Set(bloc.members.map((m) => m.iso3)) : null), [bloc])
  const blocStatus = useMemo(() => allianceStatus(bloc), [bloc])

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
  const onAltitude = useCallback((alt: number, pov?: { lat: number; lng: number; altitude: number }) => {
    if (pov) lastPov.current = pov
    if (!selected || manualMode.current || suppressAuto.current) return
    if (alt > 1.6) setColorMode('relations')       // zoomed out to a world view
    else if (alt < 1.2) setColorMode('risk')        // back in the focus view
  }, [selected])
  const pickMode = (m: 'risk' | 'relations') => { manualMode.current = true; setColorMode(m) }
  const worldView = () => {
    manualMode.current = false
    suppressAuto.current = false
    if (selected) flyTo(selected, 2.35)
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
      if (measure.kind === 'score' && c.insufficient) m.set(c.iso3, INSUFFICIENT) // < 80% coverage or < 3 pillars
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

  const greyOthers = focusMode && colorMode === 'risk' && !!selected
  const colorOf = useCallback((iso3: string, unMember: boolean) => {
    // an alliance highlight overrides every coloring mode (risk, relations, focus) until "None"
    if (bloc) return allianceColor(blocStatus.get(iso3))
    if (!unMember) return greyOthers ? focusColor(NOT_SCORED, iso3, selected, true) : NOT_SCORED
    return focusColor(shown.get(iso3) ?? NOT_SCORED, iso3, selected, greyOthers)
  }, [shown, bloc, blocStatus, greyOthers, selected])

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
      ${s?.rank ? `<div class="tip-muted">Rank #${s.rank} (1 = lowest risk) · score ${s.overall?.toFixed(1)}</div>` : ''}
      ${src ? `<div class="tip-muted">Source: ${escapeHtml(src)}</div>` : ''}</div>`
  }, [byIso, measure, scored, relationsOn, relView, selected, nameOf])

  // ---------- selection ----------
  const flyTo = useCallback((iso3: string, altitude?: number) => {
    const a = anchors.get(iso3)
    if (!a) return
    const key = Date.now()
    flyKey.current = key
    setTransitioning(true)
    setFocus({ lat: a.lat, lng: a.lng, altitude: altitude ?? focusAltitude(a.span), key })
  }, [anchors])

  const select = useCallback((iso3: string) => {
    if (iso3 === 'ESH') { setTerritory('ESH'); return } // UN non-self-governing territory: info card only
    if (!byIso.has(iso3)) return
    setTerritory(null)
    if (!focusMode) prevPov.current = { ...lastPov.current } // remember the view to restore on exit
    suppressAuto.current = false
    setFocusMode(true)
    setSelected(iso3)
    window.history.replaceState(null, '', `#/c/${iso3}`)
    setAutoRotate(false)
    flyTo(iso3)
  }, [byIso, flyTo, focusMode])

  const exitFocus = useCallback(() => {
    if (!focusMode) return
    setFocusMode(false)
    suppressAuto.current = true // the restored view keeps the risk coloring
    const p = prevPov.current
    const key = Date.now()
    flyKey.current = key
    setTransitioning(true)
    setFocus({ lat: p.lat, lng: p.lng, altitude: p.altitude, key })
  }, [focusMode])
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') exitFocus() }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [exitFocus])

  const onFlyEnd = useCallback((key: number) => {
    if (key === flyKey.current) setTransitioning(false) // a newer click supersedes this flight
  }, [])

  // test/benchmark hook (used by the headless transition and performance checks)
  useEffect(() => { (window as unknown as { __wrd: object }).__wrd = { select } }, [select])

  // deep link (#/c/ISO3): fly there once the globe is up
  useEffect(() => {
    if (selected) { flyTo(selected); setAutoRotate(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- focus view: regions of the selected country, loaded in a worker ----------
  useEffect(() => {
    if (!selected) { setAdmin1(null); setFocusData(null); return }
    const ac = new AbortController() // cancelled if the user clicks another country first
    admin1Loader().load(selected, ac.signal).then((d) => { if (!ac.signal.aborted) setAdmin1(d) })
    return () => ac.abort()
  }, [selected])

  // prefetch the hovered country's regions, so a click is instant
  useEffect(() => {
    if (!hovered || hovered === selected) return
    const t = window.setTimeout(() => { admin1Loader().load(hovered) }, 180)
    return () => clearTimeout(t)
  }, [hovered, selected])

  // swap in the new focus layers once the flight has ended AND the data is ready ...
  useEffect(() => {
    if (transitioning || !selected || admin1?.iso3 !== selected || focusIso === selected) return
    setFocusData(admin1)
  }, [transitioning, selected, admin1, focusIso])
  // ... then fade them in (opacity only), keeping the country's own shape underneath until done
  useEffect(() => {
    if (!focusIso) return
    setUnderlay(focusIso)
    setFade(0)
    const t0 = performance.now()
    let raf = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 300)
      setFade(t)
      if (t < 1) raf = requestAnimationFrame(step)
      else setUnderlay(null)
    }
    raf = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(raf); setFade(1); setUnderlay(null) }
  }, [focusIso])

  const hasDensity = !!admin1?.sources.density
  const effectiveMode: RegionMode = hasDensity ? regionMode : 'plain'
  const focusRegions = useMemo(
    () => (focusData && focusData.regions.features.length > 1 && colorMode === 'risk'
      ? { iso3: focusData.iso3, features: focusData.regions.features } : null),
    [focusData, colorMode],
  )
  const regionColorOf = useCallback((f: RegionFeature, idx: number) => {
    const c = effectiveMode === 'density' ? densityColor(f.properties.density?.value)
      : plainRegionColor(shown.get(focusIso ?? '') ?? NOT_SCORED, idx)
    return fade >= 1 ? c : withAlpha(c, fade)
  }, [effectiveMode, shown, focusIso, fade])
  const regionLabelOf = useCallback((f: RegionFeature, iso3: string) => {
    const d = f.properties.density
    const src = admin1?.sources.density
    return `<div class="tip"><b>${escapeHtml(f.properties.name)}</b>${f.properties.type ? ` <span class="tip-muted">${escapeHtml(f.properties.type)}</span>` : ''}
      <div class="tip-muted">${escapeHtml(nameOf(iso3))}</div>
      ${d && src ? `<div>Density: <b>${fmtValue(d.value, 'per km²')}</b> <span class="tip-muted">(${d.year}; published ${escapeHtml(d.published)})</span></div><div class="tip-muted">Population ${d.population.toLocaleString('en-US')} · ${escapeHtml(src.source)}</div>` : ''}
      <div class="tip-muted">Boundaries: Natural Earth admin-1</div></div>`
  }, [admin1, nameOf])
  const eshAnchor = anchors.get('ESH')
  // only label Western Sahara when the focused country is nearby (not at the edge of the globe)
  const near = (a?: { lat: number; lng: number }, b?: { lat: number; lng: number }) => !!a && !!b && Math.abs(a.lat - b.lat) < 25 && Math.abs(a.lng - b.lng) < 30
  const markers = useMemo<MarkerDatum[]>(() => {
    if (!focusData || focusData.iso3 !== selected || colorMode !== 'risk' || fade < 1) return []
    const cityNames = new Set(focusData.cities.map((c) => c.name))
    // priority order for decluttering: cities first, then regions (largest first)
    return [
      ...focusData.cities.slice(0, 3).map((c) => ({ kind: 'city' as const, name: c.name, lat: c.lat, lng: c.lng, capital: c.capital })),
      ...(eshAnchor && near(eshAnchor, anchors.get(focusData.iso3)) ? [{ kind: 'territory' as const, name: 'Western Sahara (non-self-governing territory)', ...eshAnchor }] : []),
      ...focusData.labels.filter((l) => !cityNames.has(l.name)).map((l) => ({ kind: 'region' as const, ...l })),
    ]
  }, [focusData, selected, colorMode, fade, eshAnchor, anchors])

  // ---------- disputed-areas overlay (off by default) ----------
  const disputedPaths = useMemo(() => (showDisputed && ds.disputed ? overlayPaths(ds.disputed.features) : []), [showDisputed, ds.disputed])

  // ---------- energy sites (off by default; country view only) ----------
  useEffect(() => {
    setEnergyFile(null)
    if (!showEnergy || !selected) return
    const ac = new AbortController()
    fetch(`${import.meta.env.BASE_URL}data/energy_sites/${selected}.json`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (!ac.signal.aborted) setEnergyFile(d) }).catch(() => {})
    return () => ac.abort()
  }, [showEnergy, selected])
  const energyPts = useMemo<PointDatum[]>(() => energyPoints(showEnergy && !!selected, energyFile).map((s) => ({
    kind: 'conflict' as const, lat: s.lat, lng: s.lng, iso3: selected ?? '', color: s.color, radius: s.radius,
    altitude: 0.02 + Math.min(0.05, s.capacity_mw / 60000),
    label: `<div class="tip"><b>${escapeHtml(s.name)}</b><div>${escapeHtml(s.fuel)} · ${s.capacity_mw.toLocaleString('en-US')} MW</div><div class="tip-muted">Status: operating (per GPPD) · ${energyFile ? escapeHtml(energyFile.source) + ', ' + energyFile.year : ''}</div></div>`,
  })), [showEnergy, selected, energyFile])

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

  const stopRotate = useCallback(() => setAutoRotate(false), [])
  const allPoints = useMemo(() => (energyPts.length ? [...conflictPoints, ...energyPts] : conflictPoints), [conflictPoints, energyPts])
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
  if (view === 'sources') return <SourcesPage ds={ds} onBack={() => setView('map')} />

  const groups = [...new Set(measures.map((m) => m.group))]
  const selectedCountry = selected ? byIso.get(selected) ?? null : null
  // extra one-line rows inside the single legend card
  const modeRow = selectedCountry && ds.relations ? (
    <div className="legend-sub">
      <span className="muted">Color by</span>
      <div className="seg" role="group" aria-label="Map coloring">
        <button className={!relationsOn ? 'on' : ''} onClick={() => pickMode('risk')}>{measure.kind === 'score' ? 'Risk score' : 'Measure'}</button>
        <button className={relationsOn ? 'on' : ''} onClick={() => pickMode('relations')}>Relations</button>
      </div>
      <button className="link-btn small" onClick={worldView} title="Zoom out to the full globe; relations color the map">World view</button>
      {focusMode && <button className="link-btn small" onClick={exitFocus} title="Restore the previous view (also: double-click or Esc)">Exit focus</button>}
    </div>
  ) : null
  const conflictRow = showConflict && ds.conflict ? (
    <div className="legend-sub"><span><i className="dot" style={{ background: CONFLICT_COLOR }} />conflict fatalities ({ds.conflict.year}), UCDP</span></div>
  ) : null
  const disputedRow = showDisputed && ds.disputed ? (
    <div className="legend-sub"><span><i className="swatch hatched" style={{ background: '#3a4252' }} /> Disputed areas (UN-member borders unchanged)</span>
      <Info label="disputed areas" sourceId="disputed"><p>{ds.disputed.note}</p>
        {[...new Map(ds.disputed.features.map((f) => [f.properties.group, f.properties])).entries()].map(([g, p]) => (
          <p key={g}><b>{g}:</b> {p.note}{p.un_note ? ` ${p.un_note}` : ''}</p>))}
        <p className="muted">Source: {ds.disputed.source}, as of {ds.disputed.as_of}.</p></Info></div>
  ) : null
  const energyRow = showEnergy && selected && energyFile ? (
    <div className="legend-sub energy-legend">
      {Object.entries(FUEL_COLORS).map(([f, col]) => <span key={f}><i className="dot" style={{ background: col }} />{f}</span>)}
      <span className="muted">showing top {energyFile.shown} of {energyFile.total} plants</span>
      <Info label="energy sites" sourceId="energy_sites"><p>Power plants from the {energyFile.source} ({energyFile.year}, {energyFile.license}), sized by capacity, colored by primary fuel. At most 300 per country; plants with coordinates outside the country are not plotted ({energyFile.outliers} here).</p>
        <p>Oil and gas fields and coal mines (Global Energy Monitor) are not shown: GEM downloads require registration.</p></Info>
    </div>
  ) : null
  const allianceRow = bloc ? (
    <div className="legend-sub alliance-legend">
      <b>{bloc.name}</b>
      <span><i className="swatch" style={{ background: ALLIANCE_MEMBER }} /> members {fullMembers(bloc).length}</span>
      {otherMembers(bloc).length > 0 && <span><i className="swatch" style={{ background: ALLIANCE_OTHER }} /> {[...new Set(otherMembers(bloc).map((m) => m.status.replace('_', ' ')))].join(' / ')} {otherMembers(bloc).length}</span>}
      <Info label="alliance source" sourceId="alliances"><p>Source: {bloc.source}, as of {bloc.as_of}.</p></Info>
    </div>
  ) : null
  const inFocus = !!selectedCountry && focusData?.iso3 === selectedCountry.iso3 && !relationsOn
  // exactly one legend card on the left: relations, density (focus, US/Canada) or the measure legend
  const legendCard = relationsOn && relView && selectedCountry ? (
    <RelationsLegend country={selectedCountry} view={relView} relations={ds.relations!} nameOf={nameOf}>{allianceRow}{modeRow}</RelationsLegend>
  ) : inFocus && hasDensity && effectiveMode === 'density' && admin1 ? (
    <RegionCard country={selectedCountry!} data={admin1} onMode={setRegionMode}>{allianceRow}{modeRow}{conflictRow}{energyRow}</RegionCard>
  ) : (
    <Legend measure={measure} bins={bins} coverageThreshold={meta.coverage_threshold}>
      {inFocus && hasDensity && <RegionToggle mode={effectiveMode} onMode={setRegionMode} />}
      {allianceRow}{modeRow}{conflictRow}{disputedRow}{energyRow}
    </Legend>
  )
  const selectedCountryountry = selected ? byIso.get(selected) ?? null : null
  const pillarLabels = (meta.pillar_labels ?? { economic: 'Economic', fiscal: 'Fiscal & external', governance: 'Governance', geopolitical: 'Geopolitical exposure' }) as Record<PillarId, string>

  return (
    <div className="app">
      <GlobeView
        features={ds.geo.features}
        focusRegions={focusRegions}
        regionColorOf={regionColorOf}
        regionLabelOf={regionLabelOf}
        markers={markers}
        underlay={underlay}
        transitioning={transitioning}
        onFlyEnd={onFlyEnd}
        overlayPaths={disputedPaths}
        onDoubleClick={exitFocus}
        smallStates={ds.smallStates}
        colorOf={colorOf}
        altitudeOf={altitudeOf}
        labelOf={labelOf}
        extraPoints={allPoints}
        onAltitude={onAltitude}
        onHover={setHovered}
        onSelect={select}
        focus={focus}
        autoRotate={autoRotate}
        onUserInteract={stopRotate}
        offsetX={wide ? (selectedCountryountry ? -30 : 190) : 0}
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
          <LayersMenu blocs={ds.alliances?.blocs ?? []} blocId={blocId} setBlocId={setBlocId}
            conflictAvailable={!!ds.conflict} showConflict={showConflict} setShowConflict={setShowConflict}
            autoRotate={autoRotate} setAutoRotate={setAutoRotate}
            disputedAvailable={!!ds.disputed} showDisputed={showDisputed} setShowDisputed={setShowDisputed}
            countrySelected={!!selected} showEnergy={showEnergy} setShowEnergy={setShowEnergy} />
        </div>
      </header>

      <div className="sidebar">
        {legendCard}
        <WeightSliders weights={weights} defaults={meta.default_weights} onChange={setWeights}
          labels={pillarLabels} onAbout={() => setShowAbout(true)} />
        <RankTable countries={countries} scored={scored} selected={selected} onSelect={select} highlight={blocMembers} />
      </div>

      {territory && <TerritoryCard onClose={() => setTerritory(null)} />}
      {selectedCountryountry && !territory && (
        <CountryPanel country={selectedCountryountry} countries={countries} meta={meta} scored={scored.get(selectedCountryountry.iso3)}
          relations={ds.relations} alliances={ds.alliances} treaties={ds.treaties} nameOf={nameOf} ready={!transitioning}
          tab={tab} setTab={setTab} onClose={() => { setSelected(null); window.history.replaceState(null, '', '#/') }} />
      )}

      <footer className="footer">
        Data as of {meta.generated_at} ·{' '}
        <a href="#/sources">Sources</a> ·{' '}
        <a href="#/how">How it works</a> ·{' '}
        <a href={`${REPO}/blob/main/METHODOLOGY.md`} target="_blank" rel="noreferrer">Methodology</a> ·{' '}
        <a href={`${REPO}/blob/main/VALIDATION.md`} target="_blank" rel="noreferrer">Validation</a> ·{' '}
        <a href={REPO} target="_blank" rel="noreferrer">GitHub</a>
      </footer>

      {showAbout && <AboutScore meta={meta} onClose={() => setShowAbout(false)} />}
    </div>
  )
}
