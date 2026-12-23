import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AboutScore from './components/AboutScore'
import CountryPanel, { type Tab } from './components/CountryPanel'
import type { MarkerDatum, PointDatum } from './components/GlobeView'
import RelationsLegend from './components/RelationsLegend'
import RegionCard, { RegionToggle, type RegionMode } from './components/RegionCard'

import { compareHash, parseCompareHash, validPair } from './compare'
import LayersMenu, { AllianceSelect } from './components/LayersMenu'
import CommoditiesCard, { CommodityLegend } from './components/CommoditiesCard'
import NetworkPanel from './components/NetworkPanel'
import {
  filterEdges, fmtUsd, getSettings, hasDependence, K_STEPS, loadNetIndex, loadNetwork, minSteps, nodeSize, putSettings, shortName, type TabSettings,
  resolveNetworkId, shownDegree, sphericalMean, strength, topNodes, type NetDoc, type NetIndex, type StrengthMode,
} from './network'
import { commodityColor, loadCommodity, loadProfiles, pctText, shareMap, type CommodityDoc, type ProfilesFile } from './commodities'
import TerritoryCard from './components/TerritoryCard'
import DisruptionCard, { DisruptionLegend, EXPOSURE_NOT_EST, EXPOSURE_NOT_EST_HATCH, exposureColor } from './components/DisruptionCard'
import { COVERAGE_FAILED, exposureText, leftOutNote, loadCoverage, rankEstimated, scenarioExposure, sharePct, uncovered, unestimated, type CoverageFile } from './coverage'
import { PRESETS, activeBypasses, affectedRoutes, decodeScenario, encodeScenario, hasMaritime, hasNetwork, isEmpty, levelLabel,
  networkImpact, pairKey, removedEdge, sanctionCuts, type Edge, type ExposureFile, type RoutesWithBypasses, type Scenario } from './disruption'
import { CHOKE_COLOR, maritimeFromLayers, ROUTE_COLOR, routesThrough, routeTooltip, smoothRoute, type RoutesFile } from './routes'
import { CHOKE_PREFIX, chokeTooltip, exposureOf, isChokeId, markerRadius, type ChokepointsFile } from './chokepoints'
import Info from './components/Info'
import { Loading } from './components/Loading'
import { reducedMotion } from './motion'
import { captionFor, clearsFor, pillFor, activeMode, altitudeMode, type CaptionInput, type ModeKind } from './mode'
import { commodityStates, currentValue, fmtStateValue, loadUsStates, stateBreaks, stateColor, type UsStatesFile } from './usStates'
import ErrorBoundary from './components/ErrorBoundary'
import { edgesFor3d, initialDim, rememberDim, webglAvailable, type Dim } from './net3d'
import { DemoBox, WelcomeCard } from './components/Demo'
import { clampStep, DEMO_KEY, DEMO_STEPS, EMPTY_SCENARIO, fullView, markDemoSeen, shouldWelcome, SUEZ_VIEW, type DemoView, type Pov } from './demo'
import { pushUrl, replaceUrl, setNavFrozen } from './nav'
import StarterCards, { setStarterDismissed, starterDismissed, type StarterId } from './components/StarterCards'
import Rail, { initialRail, RAIL, rememberRail, type RailId } from './components/Rail'
import { staleByIndicator, staleTotal } from './staleness'
import { countryHash, parseCountryHash, readPanel, readUrlState, withPanel, writeSearch } from './urlState'
import { FxContext, fxStale, loadFx, type FxFile } from './fx'
import { matchPersona, personaById, type PersonaId } from './personas'
import { globeOffsetX } from './globeFrame'
import PersonaDock from './components/PersonaDock'
import { CONTAGION_NETWORKS, contagionAvailable, CTG_ALPHA_DEFAULT, decodeCtg, encodeCtg, impactColor, type ContagionCaption, type ContagionView } from './contagionView'
import type { Origin } from './contagion'
import { loadReplays, readReplay, replayCaption, replayScenario, scenarioMatches, withReplay, type ReplaysFile } from './replays'
// Code splitting: heavy or rarely used views load on demand (globe = three.js + react-globe.gl; graph = d3-force; charts = recharts)
const GlobeView = lazy(() => import('./components/GlobeView'))
const NetworkGraph = lazy(() => import('./components/NetworkGraph'))
const NetworkGraph3D = lazy(() => import('./components/NetworkGraph3D'))
const ComparePage = lazy(() => import('./components/ComparePage'))
const HowItWorks = lazy(() => import('./components/HowItWorks'))
const SourcesPage = lazy(() => import('./components/SourcesPage'))
const ChokepointCard = lazy(() => import('./components/ChokepointCard'))
const StatePanel = lazy(() => import('./components/StatePanel'))
const CurrenciesCard = lazy(() => import('./components/CurrenciesCard'))
const ReplaysCard = lazy(() => import('./components/ReplaysCard'))
const ContagionPanel = lazy(() => import('./components/ContagionPanel'))
import Legend from './components/Legend'
import RankTable from './components/RankTable'
import WeightSliders from './components/WeightSliders'
import {
  colorFor, CONFLICT_COLOR, CONTEXT_RAMP, densityColor, INSUFFICIENT, mix, NOT_SCORED, plainRegionColor, rampOf, RELATION_NONE,
  RELATION_RELATED, RELATION_SELF, withAlpha,
} from './colors'
import { relationView } from './relations'
import { relationStripes, stripeLegend, stripeTooltip, type StripeInfo } from './relstripes'
import { buildStripes, countryLocator, primaryStripeColor } from './stripesGeo'
import { tradeColor, tradePhraseFor } from './trade'
import CountrySearch from './components/CountrySearch'
import { overlayPaths, type OverlayPath } from './hatch'
import { focusColor } from './focusMode'
import { ALLIANCE_MEMBER, ALLIANCE_OTHER, allianceColor, allianceStatus, fullMembers, otherMembers, statusLabel } from './alliance'
import { energyPoints, FUEL_COLORS, type EnergySitesFile } from './energy'
import { admin1Loader, buildAnchors, focusAltitude, loadDataset } from './data'
import { escapeHtml, fmtValue } from './format'
import { binsFor, buildMeasures, colorValueOf } from './measures'
import { scoreAll } from './score'
import type { Admin1File, Dataset, PillarId, RegionFeature, Weights } from './types'

const REPO = 'https://github.com/ymarrakc/world-risk-dashboard'
const TWEEN_MS = 650
/** calmer views: how many hub names the network graph shows by default, how many region names the zoomed globe shows */
export const NET_TOP_LABELS = 8
export const REGION_LABELS = 8

type View = 'map' | 'how' | 'sources' | 'compare'
function readView(): View {
  const h = window.location.hash
  return h.startsWith('#/how') ? 'how' : h.startsWith('#/sources') ? 'sources' : h.startsWith('#/compare') ? 'compare' : 'map'
}
function useHashView(): [View, (v: View) => void, string] {
  const [view, setView] = useState<View>(readView)
  const [hash, setHash] = useState(() => window.location.hash) // compare pairs change without changing the view
  useEffect(() => {
    const on = () => { setView(readView()); setHash(window.location.hash) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [view, (v) => { window.location.hash = v === 'how' ? '#/how' : v === 'sources' ? '#/sources' : '#/' }, hash]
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
  const [view, setView, hash] = useHashView()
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
  const [autoRotate, setAutoRotate] = useState(() => !reducedMotion()) // off when the OS asks for reduced motion
  // first visit: a small card offers the live demo (never on a shared link: any query or hash); closing it is remembered
  const [welcomeOpen, setWelcomeOpen] = useState(() => shouldWelcome(typeof localStorage === 'undefined' ? null : localStorage, window.location.search, window.location.hash))
  const closeWelcome = useCallback(() => { setWelcomeOpen(false); markDemoSeen(typeof localStorage === 'undefined' ? null : localStorage) }, [])
  const staleCount = useMemo(() => { const m = staleByIndicator(countries); return { stale: staleTotal(m), total: [...m.values()].reduce((a, x) => a + x.total, 0) } }, [countries])
  const [focus, setFocus] = useState<{ lat: number; lng: number; key: number; altitude?: number } | null>(null)
  const [showAbout, setShowAbout] = useState(false)
  const [blocId, setBlocId] = useState<string>(() => params.get('bloc') ?? '')
  const [showConflict, setShowConflict] = useState(() => (params.get('layers') ?? '').includes('conflict'))
  const [showEnergy, setShowEnergy] = useState(() => (params.get('layers') ?? '').includes('energy'))
  // maritime chokepoints (information only; off by default)
  // maritime chokepoints and stylized trade routes: ONE layer. Old links with either 'chokepoints' or 'routes' still turn it on.
  const [showMaritime, setShowMaritime] = useState(() => maritimeFromLayers(params.get('layers')) || hasMaritime(decodeScenario(params.get('scn'))))
  const showChokepoints = showMaritime
  const showRoutes = showMaritime
  const [chokeFile, setChokeFile] = useState<ChokepointsFile | null>(null)
  const [chokeId, setChokeId] = useState<string | null>(null)
  // stylized trade routes (hand-drawn; not vessel tracks; off by default)
  const [routesFile, setRoutesFile] = useState<RoutesFile | null>(null)
  const [routeSel, setRouteSel] = useState<string | null>(null)
  const [routeHover, setRouteHover] = useState<string | null>(null)
  const [energyFile, setEnergyFile] = useState<EnergySitesFile | null>(null)
  // Commodities (informational only): nothing changes until a commodity is selected
  // one mode at a time also for links: a scenario in the link wins over a commodity
  const [commodityId, setCommodityIdRaw] = useState(() => (new URLSearchParams(window.location.search).get('scn') || readReplay(window.location.search) ? '' : readUrlState(window.location.search).com))
  const [commodityDoc, setCommodityDoc] = useState<CommodityDoc | null>(null)
  const [profiles, setProfiles] = useState<ProfilesFile | null>(null)
  const [wantProfiles, setWantProfiles] = useState(false)
  // Phase 5: 'relations' colors the world by relation to the selected country (auto when zoomed out)
  const [colorMode, setColorMode] = useState<'risk' | 'relations'>('risk')
  const manualMode = useRef(false)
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
  // US states (information only): loaded only when the United States is opened or a linked commodity is selected
  const [usStates, setUsStates] = useState<UsStatesFile | null>(null)
  const [stateMeasure, setStateMeasure] = useState('')
  const [stateId, setStateId] = useState<string | null>(null)
  // one compact legend chip (bottom left); click it for the full legend; remembered for the session
  // while the globe is dragged, non-essential controls fade (calmer, more globe)
  const [dragging, setDragging] = useState(false)
  // starter cards on first load (and whenever nothing is selected and no mode is on), until dismissed or used
  const [starterHidden, setStarterHidden] = useState(() => starterDismissed(typeof localStorage === 'undefined' ? null : localStorage))
  const hideStarters = useCallback(() => { setStarterHidden(true); setStarterDismissed(true, typeof localStorage === 'undefined' ? null : localStorage) }, [])
  const [rankRiskiest, setRankRiskiest] = useState(false)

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
  useEffect(() => {
    if (!wantProfiles && !selected) return
    let live = true
    loadProfiles().then((p) => { if (live) setProfiles(p) }).catch(() => {})
    return () => { live = false }
  }, [wantProfiles, selected])
  useEffect(() => {
    setCommodityDoc(null)
    if (!commodityId) return
    let live = true
    loadCommodity(commodityId).then((d) => { if (live) setCommodityDoc(d) }).catch(() => {})
    return () => { live = false }
  }, [commodityId])
  const commodityShares = useMemo(() => (commodityId ? shareMap(commodityDoc) : null), [commodityId, commodityDoc])
  const clearScenarioRef = useRef<() => void>(() => {})
  /** One coloring mode at a time: turning `next` on clears the others (see mode.ts). */
  const exclusive = useCallback((next: ModeKind) => {
    const c = clearsFor(next)
    if (c.scenario) clearScenarioRef.current()
    if (c.commodity) setCommodityIdRaw('')
    if (c.alliance) setBlocId('')
    if (c.measure) setMeasureId('overall')
  }, [])
  const setCommodityId = useCallback((id: string) => { if (id) exclusive('commodity'); setCommodityIdRaw(id) }, [exclusive])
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
  // Stage 1.4: stripes on the related countries (focused Relations view only)
  const stripes = useMemo(() => (relationsOn && selected
    ? relationStripes(selected, relView, ds.alliances?.blocs ?? [], ds.treaties?.treaties ?? [], nameOf) : null),
  [relationsOn, selected, relView, ds.alliances, ds.treaties, nameOf])
  const stripeGeo = useMemo(() => (stripes ? buildStripes(ds.geo.features, stripes) : null), [stripes, ds.geo.features])
  useEffect(() => { manualMode.current = false; setColorMode('risk') }, [selected])
  // the altitude rule: zoomed out = Relations view, zoomed in = risk colors. B5: it is ignored while the app's own camera
  // flight runs (the start of a fly-in is still zoomed out, which flashed the teal Relations view for a moment) and is
  // applied once when the flight ends, at the final altitude
  const flyingRef = useRef(false)
  flyingRef.current = transitioning
  const onAltitude = useCallback((alt: number, pov?: { lat: number; lng: number; altitude: number }) => {
    if (pov) lastPov.current = pov
    if (!selected || manualMode.current || suppressAuto.current || flyingRef.current) return
    const m = altitudeMode(alt)
    if (m) setColorMode(m)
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
    if (relationsOn && stripes && stripeGeo) {
      // Stage 3.2: fill = share of the focused country's goods trade (IMF IMTS; no data = grey), stripes on top;
      // small countries get a solid tint of their stripe color instead
      const shares = (selected && ds.trade?.countries[selected]?.shares) || null
      for (const c of countries) {
        const s = stripes.get(c.iso3)
        const fill = shares ? tradeColor(shares[c.iso3]) : (s ? RELATION_RELATED : RELATION_NONE)
        m.set(c.iso3, c.iso3 === selected ? RELATION_SELF : s && stripeGeo.tiny.has(c.iso3) ? mix(fill, primaryStripeColor(s), 0.75) : fill)
      }
      return m
    }
    const ramp = rampOf(measure.ramp)
    for (const c of countries) {
      // thin data: grey, except the overall score, which shows the provisional score (hatched by the overlay below)
      if (measure.kind === 'score' && c.insufficient && !(measure.id === 'overall' && scored.get(c.iso3)?.thin)) m.set(c.iso3, INSUFFICIENT)
      else m.set(c.iso3, colorFor(colorValueOf(measure, c, scored), bins, ramp))
    }
    return m
  }, [countries, measure, scored, bins, relationsOn, stripes, stripeGeo, selected, ds.trade])

  const [shown, setShown] = useState<Map<string, string>>(target)
  const shownRef = useRef(shown)
  useEffect(() => {
    const from = new Map(shownRef.current)
    const start = performance.now()
    let raf = 0
    const step = (now: number) => {
      const t = reducedMotion() ? 1 : Math.min(1, (now - start) / TWEEN_MS)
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

  // ---------- Networks (informational; off by default: nothing below runs or draws until switched on) ----------
  // a ?ctg= link opens Networks with Contagion on (and runs it once)
  const ctgInit = useRef(decodeCtg(new URLSearchParams(window.location.search).get('ctg'))).current
  const [networksOn, setNetworksOn] = useState(() => !!readUrlState(window.location.search).net || !!ctgInit)
  const networksOnRef = useRef(false)
  networksOnRef.current = networksOn
  const [netIndex, setNetIndex] = useState<NetIndex | null>(null)
  const [netDoc, setNetDoc] = useState<NetDoc | null>(null)
  // Contagion (a sub-state of Networks; a stylized exposure model, not a forecast; never scored)
  const [ctgOn, setCtgOn] = useState(!!ctgInit)
  const [ctgOrigins, setCtgOrigins] = useState<Origin[]>(ctgInit?.origins ?? [])
  const [ctgType, setCtgType] = useState<'countries' | 'chokepoint'>(ctgInit?.type ?? 'countries')
  const [ctgCp, setCtgCp] = useState<{ id: string; r: number }>(ctgInit?.cp ?? { id: 'suez', r: 1 })
  const [ctgAlpha, setCtgAlpha] = useState(ctgInit?.alpha ?? CTG_ALPHA_DEFAULT)
  const [ctgModel, setCtgModel] = useState<'linear' | 'cascade'>(ctgInit?.model ?? 'linear')
  const [ctgAutoRun, setCtgAutoRun] = useState(!!ctgInit)
  const [ctgView, setCtgView] = useState<ContagionView | null>(null)
  const [ctgCaption, setCtgCaption] = useState<ContagionCaption | null>(null)
  const [netKey, setNetKey] = useState(() => (ctgInit ? (ctgInit.network === 'trade' ? 'trade' : 'commodity') : readUrlState(window.location.search).net || 'trade'))
  const [netModeRaw, setNetMode] = useState<StrengthMode>(() => readUrlState(window.location.search).mode)
  // slider state per tab and per strength mode; each tab starts at its own default (Alliances, Sanctions: all edges)
  const [netSettings, setNetSettings] = useState<Record<string, TabSettings>>({})
  // the Commodity tab has its own selection (starts from the Commodities card, never writes back to the globe)
  const [netCommodity, setNetCommodity] = useState(() => (ctgInit && ctgInit.network !== 'trade' ? ctgInit.network.replace('commodity_', '') : readUrlState(window.location.search).ncom))
  // 2D / 3D: the address wins, then the last choice (local storage), then 2D; 3D needs WebGL and falls back to 2D with a notice
  const [netDim, setNetDimRaw] = useState<Dim>(() => {
    if (ctgInit) return '2d' // a ?ctg= link: Contagion is shown in 2D
    const d = initialDim(readUrlState(window.location.search).dim, typeof localStorage === 'undefined' ? null : localStorage)
    return d === '3d' && !webglAvailable() ? '2d' : d
  })
  const [netHeightOn, setNetHeightOn] = useState(() => readUrlState(window.location.search).height !== 'off')
  const [netNotice, setNetNotice] = useState<string | null>(null)
  // left rail: one panel at a time, remembered; a Networks link opens the Networks panel
  const [railPanel, setRailPanelRaw] = useState<RailId | null>(() => (readUrlState(window.location.search).net || new URLSearchParams(window.location.search).get('ctg') ? 'networks' : readReplay(window.location.search) ? 'whatif'
    : (readPanel(window.location.search) as RailId) || initialRail(typeof localStorage === 'undefined' ? null : localStorage)))
  const setRailPanel = useCallback((v: RailId | null) => { setRailPanelRaw(v); rememberRail(v, typeof localStorage === 'undefined' ? null : localStorage) }, [])
  // smaller screens: a country panel and a rail panel together would cover most of the globe, so opening a country
  // collapses the rail panel (only for now: the remembered choice is not changed)
  useEffect(() => { if (selected && window.innerWidth < 1280) setRailPanelRaw(null) }, [selected])
  // panels that need data load it when they open
  useEffect(() => { if (railPanel === 'commodities') setWantProfiles(true); if (railPanel === 'whatif') setWantDisruption(true); if (railPanel === 'fx') setWantFx(true) }, [railPanel])
  // Currencies (information only): fx.json loads when the panel opens or a country opens (its one-line ECB rate); never at start-up
  const [wantFx, setWantFx] = useState(false)
  const [fxDoc, setFxDoc] = useState<FxFile | null>(null)
  const [fxFailed, setFxFailed] = useState(false)
  useEffect(() => {
    if (!wantFx || fxDoc) return
    let live = true
    loadFx(import.meta.env.BASE_URL).then((d) => { if (live) setFxDoc(d) }).catch(() => { if (live) setFxFailed(true) })
    return () => { live = false }
  }, [wantFx, fxDoc])
  const fxStaleCount = useMemo(() => fxStale(fxDoc), [fxDoc])
  // the open panel is part of the address (?panel=fx), so a panel can be linked; Networks has its own ?net=
  useEffect(() => {
    const q = withPanel(window.location.search, railPanel && railPanel !== 'networks' ? railPanel : '')
    if (q !== window.location.search) replaceUrl(`${window.location.pathname}${q}${window.location.hash}`)
  }, [railPanel])
  useEffect(() => { if (selected) setWantFx(true) }, [selected])
  const setNetDim = useCallback((d: Dim) => {
    if (d === '3d' && !webglAvailable()) { setNetNotice('3D needs WebGL, which this browser has turned off: staying in 2D.'); return }
    setNetNotice(null); setNetDimRaw(d); rememberDim(d, typeof localStorage === 'undefined' ? null : localStorage)
  }, [])
  const [ego, setEgo] = useState<string | null>(null)
  const [netOutline, setNetOutline] = useState(true) // Louvain community outlines on by default
  useEffect(() => {
    if (!networksOn) return
    let live = true
    loadNetIndex().then((i) => { if (live) setNetIndex(i) }).catch(() => {})
    return () => { live = false }
  }, [networksOn])
  const netId = networksOn ? resolveNetworkId(netKey, netCommodity, netIndex) : null
  useEffect(() => {
    setNetDoc(null); setEgo(null)
    if (!netId) return
    let live = true
    loadNetwork(netId).then((d) => { if (live) setNetDoc(d) }).catch(() => {})
    return () => { live = false }
  }, [netId])
  const netMode: StrengthMode = hasDependence(netDoc) ? netModeRaw : 'absolute'
  const tabSettings = getSettings(netSettings, netKey, netMode)
  // ---------- Disruption ("what if"): an exposure estimate, not a forecast; never scored ----------
  const [scenario, setScenarioRaw] = useState<Scenario>(() => decodeScenario(params.get('scn')))
  const [exposureFile, setExposureFile] = useState<ExposureFile | null>(null)
  const [coverage, setCoverage] = useState<CoverageFile | null>(null)
  const [coverageFailed, setCoverageFailed] = useState(false)
  const [tradeEdges, setTradeEdges] = useState<Edge[] | null>(null)
  const [sanctionEdges, setSanctionEdges] = useState<Edge[] | null>(null)
  const [wantDisruption, setWantDisruption] = useState(false)
  const disruptionOn = !isEmpty(scenario)
  const setScenario = useCallback((sc: Scenario) => {
    setScenarioRaw(sc)
    const u = new URL(window.location.href) // the scenario lives in ?scn= so the link can be shared
    const q = encodeScenario(sc)
    if (q) u.searchParams.set('scn', q); else u.searchParams.delete('scn')
    replaceUrl(u.toString())
    if (!isEmpty(sc)) { exclusive('scenario'); setCtgOn(false) } // one coloring at a time (a scenario turns Contagion off)
    if (hasMaritime(sc)) setShowMaritime(true)
  }, [])
  useEffect(() => {
    if (!(disruptionOn || wantDisruption) || exposureFile) return
    let live = true
    fetch(`${import.meta.env.BASE_URL}data/disruption/exposure.json`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) setExposureFile(d) }).catch(() => {})
    return () => { live = false }
  }, [disruptionOn, wantDisruption, exposureFile])
  // which countries have no estimate: exposure numbers are only shown once this has loaded too (not estimated is never 0)
  useEffect(() => {
    if (!(disruptionOn || wantDisruption || showMaritime) || coverage) return
    let live = true
    loadCoverage(import.meta.env.BASE_URL).then((d) => { if (live) { setCoverage(d); setCoverageFailed(false) } }).catch(() => { if (live) setCoverageFailed(true) })
    return () => { live = false }
  }, [disruptionOn, wantDisruption, showMaritime, coverage])
  useEffect(() => {
    if (!hasNetwork(scenario) || tradeEdges) return
    let live = true
    fetch(`${import.meta.env.BASE_URL}data/disruption/trade_edges.json`).then((r) => (r.ok ? r.json() : null)).then((d: { nodes: string[]; e: [number, number, number][] } | null) => {
      if (live && d) setTradeEdges(d.e.map(([a, b, w]) => ({ s: d.nodes[a], t: d.nodes[b], w })))
    }).catch(() => {})
    return () => { live = false }
  }, [scenario, tradeEdges])
  useEffect(() => {
    if (!scenario.sanc.length || sanctionEdges) return
    let live = true
    fetch(`${import.meta.env.BASE_URL}data/networks/sanctions.json`).then((r) => (r.ok ? r.json() : null)).then((d: { edges: Edge[] } | null) => {
      if (live && d) setSanctionEdges(d.edges.map((e) => ({ s: e.s, t: e.t, w: e.w })))
    }).catch(() => {})
    return () => { live = false }
  }, [scenario, sanctionEdges])
  const blocMemberMap = useMemo(() => {
    const m: Record<string, string[]> = {}
    for (const b of ds.alliances?.blocs ?? []) { const ids = fullMembers(b).map((x) => x.iso3); m[b.id] = ids; m[`bloc:${b.id}`] = ids }
    return m
  }, [ds.alliances])
  // removed blocs expand to their members; "sanctioned" expands to cuts with every sanction sender (EU -> members)
  const scnNodes = useMemo(() => [...new Set(scenario.nodes.flatMap((n) => (n.startsWith('bloc:') ? blocMemberMap[n] ?? [] : [n])))], [scenario, blocMemberMap])
  const scnCuts = useMemo<[string, string][]>(() => [...scenario.cuts,
    ...scenario.sanc.flatMap((t) => (sanctionEdges ? sanctionCuts(t, sanctionEdges, blocMemberMap) : []))], [scenario, sanctionEdges, blocMemberMap])
  const netImpact = useMemo(() => (hasNetwork(scenario) && tradeEdges && (!scenario.sanc.length || sanctionEdges)
    ? networkImpact(tradeEdges, scnNodes, scnCuts) : null), [scenario, tradeEdges, sanctionEdges, scnNodes, scnCuts])
  // the globe shows chokepoint exposure when a chokepoint is disrupted, otherwise the trade lost in the network scenario
  const disruptMode: 'maritime' | 'network' | null = hasMaritime(scenario) ? 'maritime' : hasNetwork(scenario) ? 'network' : null
  const disruptShares = useMemo<Map<string, number | 'not_estimated'> | null>(() => {
    if (disruptMode === 'maritime') {
      // no estimate for any disrupted chokepoint (Panama, Taiwan Strait…): keep the risk map rather than paint "no exposure"
      if (!exposureFile || !coverage || !Object.keys(scenario.cp).some((id) => scenario.cp[id] > 0 && exposureFile.estimated.includes(id))) return null
      return new Map(Object.keys(exposureFile.countries).map((iso) => {
        const x = scenarioExposure(exposureFile, coverage, scenario.cp, iso)
        return [iso, x.result ? x.result.share : 'not_estimated'] as const // every country in the file has trade data
      }))
    }
    if (disruptMode === 'network' && netImpact) return new Map(netImpact.nodes.map((n) => [n.id, n.removed ? 1 : n.lostShare]))
    return null
  }, [disruptMode, exposureFile, coverage, scenario, netImpact])
  // "not estimated" countries: a dark hatch over their grey fill (one draw call, like the relation stripes)
  const notEstStripes = useMemo(() => {
    if (disruptMode !== 'maritime' || !disruptShares) return null
    const info: StripeInfo = { hostile: null, coop: [EXPOSURE_NOT_EST_HATCH], shared: [], treaty: false, hostileText: [] }
    return buildStripes(ds.geo.features, new Map([...disruptShares].filter(([, v]) => v === 'not_estimated').map(([iso]) => [iso, info]))).batches
  }, [disruptMode, disruptShares, ds.geo.features])
  // a scenario flies the globe to its chokepoint (or the sanctioned / removed country) once, and stops the rotation
  const flownScenario = useRef('')
  const flyToRef = useRef<(iso3: string, altitude?: number) => void>(() => {})
  useEffect(() => {
    const key = encodeScenario(scenario)
    if (!key || key === flownScenario.current || networksOn) return
    const cpId = Object.keys(scenario.cp).find((id) => scenario.cp[id] > 0)
    const cp = cpId ? chokeFile?.chokepoints.find((c) => c.id === cpId) : null
    const iso = scenario.sanc[0] ?? scenario.nodes.find((n) => !n.startsWith('bloc:')) ?? scenario.cuts[0]?.[0]
    if (cpId && !cp) return // wait for the chokepoint data
    flownScenario.current = key
    setAutoRotate(false) // don't leave the globe spinning elsewhere
    if (cp) { const k = Date.now(); flyKey.current = k; setTransitioning(true); setFocus({ lat: cp.point.lat, lng: cp.point.lng, altitude: 1.5, key: k }) }
    else if (iso) flyToRef.current(iso, 1.6)
  }, [scenario, chokeFile, networksOn])
  // ---------- Replays: real past disruptions (observed data next to the model scenario); information only ----------
  const [replayId, setReplayIdRaw] = useState(() => readReplay(window.location.search))
  const [whatifTab, setWhatifTab] = useState<'scenarios' | 'replays'>(() => (readReplay(window.location.search) ? 'replays' : 'scenarios'))
  const [replaysDoc, setReplaysDoc] = useState<ReplaysFile | null>(null)
  const [replaysFailed, setReplaysFailed] = useState(false)
  const wantReplays = !!replayId || (railPanel === 'whatif' && whatifTab === 'replays')
  useEffect(() => {
    if (!wantReplays || replaysDoc) return
    let live = true
    loadReplays(import.meta.env.BASE_URL).then((d) => { if (live) setReplaysDoc(d) }).catch(() => { if (live) setReplaysFailed(true) })
    return () => { live = false }
  }, [wantReplays, replaysDoc])
  const replay = replaysDoc?.replays.find((r) => r.id === replayId) ?? null
  const replayPrev = useRef<Scenario>({ cp: {}, nodes: [], cuts: [], sanc: [] }) // the scenario before the replay opened (restored on close)
  const replayApplied = useRef('') // the replay whose scenario is on the map
  /** Open a replay: its model scenario goes through the existing scenario code (one coloring mode at a time); a history entry. */
  const openReplay = useCallback((id: string) => {
    const r = replaysDoc?.replays.find((x) => x.id === id)
    if (!r) return
    if (!replayId) replayPrev.current = scenario
    const sc = replayScenario(r)
    replayApplied.current = id
    setReplayIdRaw(id); setScenarioRaw(sc); exclusive('scenario'); setWhatifTab('replays'); setCtgOn(false)
    if (hasMaritime(sc)) setShowMaritime(true)
    pushUrl(`${window.location.pathname}${withReplay(window.location.search, id, sc)}${window.location.hash}`)
  }, [replaysDoc, replayId, scenario, exclusive])
  /** Close it from the card: back to the scenario that was on before (often none). */
  const closeReplay = useCallback(() => {
    const prev = replayPrev.current
    replayPrev.current = { cp: {}, nodes: [], cuts: [], sanc: [] }; replayApplied.current = ''
    setReplayIdRaw(''); setScenarioRaw(prev)
    pushUrl(`${window.location.pathname}${withReplay(window.location.search, '', isEmpty(prev) ? null : prev)}${window.location.hash}`)
  }, [])
  /** End it without restoring (another coloring mode, the pill's ×, or a manual change of the scenario). */
  const endReplay = useCallback(() => {
    replayApplied.current = ''
    setReplayIdRaw('')
    const u = new URL(window.location.href); u.searchParams.delete('replay'); replaceUrl(u.toString())
  }, [])
  // a ?replay= link: apply the replay's scenario once the file has loaded
  useEffect(() => {
    if (!replay || replayApplied.current === replay.id) return
    const sc = replayScenario(replay)
    replayApplied.current = replay.id
    setScenarioRaw(sc); exclusive('scenario')
    if (hasMaritime(sc)) setShowMaritime(true)
    replaceUrl(`${window.location.pathname}${withReplay(window.location.search, replay.id, sc)}${window.location.hash}`)
  }, [replay, exclusive])
  // changing the scenario by hand (Scenarios tab, starter card) ends the replay
  // (only when the scenario itself changed: in the render that applies a replay the scenario state is still the old one)
  const prevScenario = useRef(scenario)
  useEffect(() => {
    const changed = prevScenario.current !== scenario
    prevScenario.current = scenario
    if (changed && replay && replayApplied.current === replay.id && !scenarioMatches(replay, scenario)) endReplay()
  }, [scenario, replay, endReplay])
  // Back / Forward through replays (the address holds ?replay= and ?scn=)
  useEffect(() => {
    const on = () => {
      const id = readReplay(window.location.search)
      replayApplied.current = id
      setReplayIdRaw(id)
      setScenarioRaw(decodeScenario(new URLSearchParams(window.location.search).get('scn')))
      if (id) setWhatifTab('replays')
    }
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  clearScenarioRef.current = () => { if (!isEmpty(scenario)) setScenario({ cp: {}, nodes: [], cuts: [], sanc: [] }); if (replayId) endReplay() }
  const toggleRemove = useCallback((iso3: string) => setScenario({ ...scenario,
    nodes: scenario.nodes.includes(iso3) ? scenario.nodes.filter((x) => x !== iso3) : [...scenario.nodes, iso3] }), [scenario, setScenario])

  // Disruption: removed nodes and cut edges are drawn ghosted in the Networks graph
  const netGhost = useMemo(() => {
    if (!hasNetwork(scenario)) return null
    const nodes = new Set([...scenario.nodes, ...scnNodes]), cuts = new Set(scnCuts.map(([a, b]) => pairKey(a, b)))
    return { nodes, edge: (s: string, t: string) => removedEdge({ s, t, w: 0 }, nodes, cuts) }
  }, [scenario, scnNodes, scnCuts])

  const ctgNoData = useMemo(() => new Set(ctgView?.noData ?? []), [ctgView])
  const ctgRings = useMemo(() => (ctgOn ? new Set(ctgView?.origins ?? ctgOrigins.map((o) => o.iso3)) : undefined), [ctgOn, ctgView, ctgOrigins])
  const ctgHot = useMemo(() => (ctgOn && ctgView ? new Set(ctgView.hot) : undefined), [ctgOn, ctgView])
  const netShown = useMemo(() => {
    if (!netDoc) return null
    const steps = minSteps(netDoc, netMode)
    const shown = filterEdges(netDoc, netMode, K_STEPS[Math.min(tabSettings.kIdx, K_STEPS.length - 1)], steps[Math.min(tabSettings.minIdx, steps.length - 1)].value, null)
    if (ctgHot?.size) { // Contagion: edges passing on impact this round are always drawn, even below the Top K cut (like ghosted edges)
      const have = new Set(shown.edges)
      const extra = netDoc.edges.filter((e) => !have.has(e) && ctgHot.has(`${e.s}>${e.t}`))
      return extra.length ? { ...shown, edges: [...shown.edges, ...extra] } : shown
    }
    if (!netGhost) return shown
    // Disruption: always draw the removed edges (ghosted), even below the Top K cut, so the change is visible (largest 60)
    const have = new Set(shown.edges)
    const extra = netDoc.edges.filter((e) => !have.has(e) && netGhost.edge(e.s, e.t)).sort((a, b) => b.w - a.w).slice(0, 60)
    return extra.length ? { ...shown, edges: [...shown.edges, ...extra] } : shown
  }, [netDoc, netMode, tabSettings.kIdx, tabSettings.minIdx, netGhost, ctgHot])
  const overallMeasure = useMemo(() => measures.find((m) => m.id === 'overall')!, [measures])
  const overallBins = useMemo(() => binsFor(overallMeasure, countries, scored), [overallMeasure, countries, scored])
  const netNodeColor = useCallback((id: string) => {
    if (ctgOn && ctgView) return impactColor(ctgView.impact[id], ctgNoData.has(id), id in ctgView.notEstimated) // Contagion: node color = model impact, nothing else
    const c = byIso.get(id)
    if (!c) return '#e8ecf2' // bloc / sender hubs
    if (c.insufficient) return INSUFFICIENT
    return colorFor(colorValueOf(overallMeasure, c, scored), overallBins, rampOf('risk'))
  }, [byIso, overallMeasure, scored, overallBins, ctgOn, ctgView, ctgNoData])
  const netDeg = useMemo(() => (netShown ? shownDegree(netShown.edges, netMode) : new Map<string, number>()), [netShown, netMode])
  const netMaxDeg = useMemo(() => Math.max(0, ...netDeg.values()), [netDeg])
  const netLabelSet = useMemo(() => new Set([...topNodes(netDeg, NET_TOP_LABELS), ...[hovered, selected, ego].filter((x): x is string => !!x)]), [netDeg, hovered, selected, ego])
  const netNameOf = useCallback((id: string) => netDoc?.nodes.find((n) => n.id === id && n.kind === 'hub')?.name ?? byIso.get(id)?.name ?? nameOf(id), [netDoc, byIso, nameOf])
  const netShortOf = useCallback((id: string) => {
    const hub = netDoc?.nodes.find((n) => n.id === id && n.kind === 'hub')
    return hub?.bloc ?? shortName(netNameOf(id))
  }, [netDoc, netNameOf])
  const netPos = useMemo(() => {
    const pos = new Map<string, { lat: number; lng: number }>()
    if (!netDoc) return pos
    for (const n of netDoc.nodes) {
      if (n.kind === 'country') { const a = anchors.get(n.id); if (a) pos.set(n.id, { lat: a.lat, lng: a.lng }) }
      else if (n.lat != null && n.lng != null) pos.set(n.id, { lat: n.lat, lng: n.lng })
    }
    for (const n of netDoc.nodes) {
      if (n.kind !== 'hub' || pos.has(n.id)) continue // alliance hubs: mean position of their members
      const m = sphericalMean(netDoc.edges.filter((e) => e.s === n.id).map((e) => pos.get(e.t)).filter((x): x is { lat: number; lng: number } => !!x))
      if (m) pos.set(n.id, m)
    }
    return pos
  }, [netDoc, anchors])
  // 3D height: the overall score; unranked (insufficient data or not scored) -> null (own shelf below the floor)
  const netRiskOf = useCallback((id: string) => { const c = byIso.get(id); return !c || c.insufficient ? null : scored.get(id)?.overall ?? null }, [byIso, scored])
  const netNodeTip = useCallback((id: string): string[] => {
    if (!netDoc) return [netNameOf(id)]
    const c = byIso.get(id)
    const sc = scored.get(id)
    const risk = !c ? 'Hub (not a country)' : c.insufficient || sc?.overall == null ? 'Risk score: not ranked (insufficient data)'
      : `Risk score ${sc.overall.toFixed(1)} · rank #${sc.rank} of ${meta.counts.countries - meta.counts.insufficient}`
    const fmt = (v: number) => (netMode === 'dependence' ? `${(v * 100).toFixed(1)}%` : netDoc.unit === 'US$' ? fmtUsd(v) : netDoc.unit === 'points' ? `${v} pt` : '')
    const top = netDoc.edges.filter((e) => e.s === id || e.t === id).map((e) => ({ e, v: strength(e, netMode) ?? 0 }))
      .sort((x, y) => y.v - x.v).slice(0, 3)
      .map(({ e, v }) => `${netDoc.directed ? (e.s === id ? '→ ' : '← ') : ''}${netNameOf(e.s === id ? e.t : e.s)}${fmt(v) ? ` ${fmt(v)}` : ''}`)
    const unknown = ctgOn ? ctgView?.notEstimated[id] : undefined
    return [netNameOf(id), risk, ...(unknown ? [`Direct hit not estimated: ${unknown}.`] : []), top.length ? `Top partners: ${top.slice(0, 2).join(', ')} · ${netDoc.year}` : `Top partners: no data · ${netDoc.year}`]
  }, [netDoc, netNameOf, byIso, scored, meta.counts, netMode, ctgOn, ctgView])
  useEffect(() => {
    if (!networksOn) return
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (ego || selected) { // first Esc clears the highlight and the country panel; the next one returns to the globe
        setEgo(null)
        if (selected) { setSelected(null); pushUrl('#/') }
      } else leaveNetworksRef.current()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [networksOn, ego, selected])

  const leaveNetworksRef = useRef<() => void>(() => {})
  // refs for the global key and history handlers
  const selectedRef = useRef(selected); selectedRef.current = selected
  const focusModeRef = useRef(focusMode); focusModeRef.current = focusMode
  const chokeIdRef = useRef(chokeId); chokeIdRef.current = chokeId
  const stateIdRef = useRef(stateId); stateIdRef.current = stateId
  const routeSelRef = useRef(routeSel); routeSelRef.current = routeSel
  const closeCountry = useCallback(() => {
    setSelected(null); setTerritory(null)
    if (window.location.hash.startsWith('#/c/')) pushUrl('#/')
  }, [])
  const closeCountryRef = useRef(closeCountry); closeCountryRef.current = closeCountry
  // Back / Forward: follow the address (#/c/ISO3[/tab] selects that country, #/ closes the panel)
  useEffect(() => {
    const on = () => {
      const c = parseCountryHash(window.location.hash)
      if (c) {
        if (c.iso3 !== selectedRef.current) selectRef.current(c.iso3, true)
        setTab(c.tab)
      } else if (window.location.hash === '' || window.location.hash === '#/') {
        if (selectedRef.current) { setSelected(null); setTerritory(null) }
      }
    }
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  // the tab is part of the address (#/c/FRA/economy) without adding history entries
  useEffect(() => {
    if (selected && parseCountryHash(window.location.hash)?.iso3 === selected) replaceUrl(countryHash(selected, tab) + '')
  }, [selected, tab])
  // the view state lives in the query string, so a refresh or a shared link restores it
  useEffect(() => {
    const q = writeSearch(window.location.search, { measure: measureId, bloc: blocId,
      layers: [...(showConflict ? ['conflict'] : []), ...(showEnergy ? ['energy'] : []), ...(showMaritime ? ['maritime'] : [])],
      net: networksOn ? netKey : '', mode: netModeRaw, com: commodityId, ncom: netCommodity, dim: netDim, height: netHeightOn ? 'risk' : 'off' })
    if (q !== window.location.search) replaceUrl(`${window.location.pathname}${q}${window.location.hash}`)
  }, [measureId, blocId, showConflict, showEnergy, showMaritime, networksOn, netKey, netModeRaw, commodityId, netCommodity, netDim, netHeightOn])
  const [vw, setVw] = useState(window.innerWidth)
  useEffect(() => { const on = () => setVw(window.innerWidth); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on) }, [])
  /** where the graph canvas goes: the screen minus the left sidebar, the open country panel, the header and the footer,
   *  measured from the real elements (their sizes change with the window width) */
  const [netFrame, setNetFrame] = useState({ left: 0, right: 0, top: 58, bottom: 30 })
  useEffect(() => {
    if (!networksOn) return
    const measure = () => {
      const r = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null
      const top = (r('.topbar')?.bottom ?? 56) + 6
      const side = r('.rail-panel') ?? r('.rail'), panel = r('aside.panel'), foot = r('.footer'), dock = r('.persona-dock') // aside: a loading placeholder also has class "panel"
      const wideNow = window.innerWidth > 800
      const f = {
        left: wideNow && side ? Math.round(side.right + 8) : 0,
        right: wideNow && panel ? Math.round(window.innerWidth - panel.left + 8) : wideNow ? 12 : 0,
        // the graph also stays clear of the "View as" dock at the bottom right
        top: Math.round(top), bottom: Math.max(foot ? Math.round(window.innerHeight - foot.top + 4) : 30, dock && wideNow ? Math.round(window.innerHeight - dock.top + 6) : 0),
      }
      setNetFrame((o) => (o.left === f.left && o.right === f.right && o.top === f.top && o.bottom === f.bottom ? o : f))
    }
    const raf = requestAnimationFrame(measure)
    window.addEventListener('resize', measure)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', measure) }
  }, [networksOn, selected, territory, vw, ctgOn, railPanel])

  const greyOthers = focusMode && colorMode === 'risk' && !!selected
  const colorOf = useCallback((iso3: string, unMember: boolean) => {
    // a disruption scenario recolors the globe by exposure (or trade lost) until "Back to risk score"
    if (disruptShares) {
      const v = unMember ? disruptShares.get(iso3) : undefined
      return v === 'not_estimated' ? EXPOSURE_NOT_EST : exposureColor(v, NOT_SCORED)
    }
    // a selected commodity recolors the globe by share of world production until "Back to risk score"
    if (commodityShares) return commodityColor(commodityShares.get(iso3)?.share)
    // an alliance highlight overrides every coloring mode (risk, relations, focus) until "None"
    if (bloc) return allianceColor(blocStatus.get(iso3))
    if (!unMember) return greyOthers ? focusColor(NOT_SCORED, iso3, selected, true) : NOT_SCORED
    return focusColor(shown.get(iso3) ?? NOT_SCORED, iso3, selected, greyOthers)
  }, [shown, bloc, blocStatus, greyOthers, selected, commodityShares, disruptShares])

  const altitudeOf = useCallback((iso3: string, unMember: boolean) => {
    if (!unMember) return iso3 === hovered ? 0.012 : 0.006
    if (relationsOn || disruptShares?.get(iso3) === 'not_estimated') return iso3 === hovered ? 0.015 : 0.012 // flat, so the stripes (or the not-estimated hatch) stay on top
    if (iso3 === hovered) return 0.07
    if (iso3 === selected) return 0.05
    if (blocMembers?.has(iso3)) return 0.03
    return 0.012
  }, [hovered, selected, blocMembers, relationsOn, disruptShares])

  const labelOf = useCallback((iso3: string, name: string, unMember: boolean) => {
    if (disruptShares && unMember) {
      const nm = escapeHtml(shortName(byIso.get(iso3)?.name ?? name))
      if (disruptMode === 'maritime' && exposureFile && coverage) {
        const line = escapeHtml(exposureText(scenarioExposure(exposureFile, coverage, scenario.cp, iso3)))
        return `<div class="tip"><b>${nm}</b> <span class="tip-muted">· ${line}</span>${escapeHtml(leftOutNote(exposureFile, coverage, scenario.cp)) && `<div>${escapeHtml(leftOutNote(exposureFile, coverage, scenario.cp))}</div>`}<div class="tip-muted">Approximate route assignment · ${escapeHtml(exposureFile.source)} ${exposureFile.year}</div></div>`
      }
      const n = netImpact?.nodes.find((x) => x.id === iso3)
      const line = !n ? 'no trade in the data' : n.removed ? 'removed in this scenario' : n.lost > 0 ? `loses ${(n.lostShare * 100).toFixed(1)}% of its trade (US$ ${(n.lost / 1e6).toFixed(1)}B)${n.isolated ? ' · isolated' : ''}` : 'no trade lost'
      return `<div class="tip"><b>${nm}</b> <span class="tip-muted">· ${line}</span><div class="tip-muted">CEPII BACI 2024 (from UN Comtrade)</div></div>`
    }
    if (commodityShares && commodityDoc) {
      const r = commodityShares.get(iso3)
      const net = commodityDoc.trade.net_status[iso3]
      const nm = shortName(byIso.get(iso3)?.name ?? name)
      return `<div class="tip"><b>${escapeHtml(nm)}</b> <span class="tip-muted">· ${r ? `${pctText(r.share)} of world ${escapeHtml(commodityDoc.label.toLowerCase())} production (#${r.rank}, ${commodityDoc.production.year})` : 'no data'}${net ? ` · ${net} (${commodityDoc.trade.year})` : ''}</span><div class="tip-muted">Source: ${escapeHtml(commodityDoc.production.source)}</div></div>`
    }
    if (!unMember) {
      const note = iso3 === 'ESH'
        ? 'Non-self-governing territory (UN list); drawn separately from Morocco. Not scored.'
        : 'Not a UN member state: not scored (see methodology)'
      return `<div class="tip"><b>${escapeHtml(name)}</b><div class="tip-muted">${note}</div></div>`
    }
    const c = byIso.get(iso3)
    if (!c) return escapeHtml(name)
    if (relationsOn && stripes && selected) {
      const sn = shortName(c.name)
      if (iso3 === selected) return `<div class="tip"><b>${escapeHtml(sn)}</b> <span class="tip-muted">· selected country</span></div>`
      const s = stripes.get(iso3)
      const tr = tradePhraseFor(selected, shortName(nameOf(selected)), iso3, ds.trade)
      const line = s || tr ? escapeHtml(stripeTooltip(sn, s, tr)).replace(escapeHtml(sn), `<b>${escapeHtml(sn)}</b>`)
        : `<b>${escapeHtml(sn)}</b> <span class="tip-muted">· no tie or trade recorded in the tracked datasets</span>`
      return `<div class="tip">${line}</div>`
    }
    const v = measure.value(c, scored)
    const year = measure.year?.(c)
    const src = measure.source?.(c)
    const s = scored.get(iso3)
    let valueLine: string
    if (measure.id === 'overall' && c.insufficient) valueLine = s?.thin ? `Provisional score: <b>${s.overall!.toFixed(1)}</b> <span class="tip-muted">(thin data: ${escapeHtml((c.provisional?.reasons ?? []).join('; '))})</span>` : `<span class="tip-muted">Insufficient data (${Math.round(c.coverage * 100)}% coverage)</span>`
    else valueLine = `${escapeHtml(measure.label)}: <b>${fmtValue(v, measure.unit)}</b>${year ? ` <span class="tip-muted">(${year})</span>` : ''}`
    const meta2 = [s?.rank ? `Rank #${s.rank} of ${meta.counts.countries - meta.counts.insufficient}` : s?.thin && measure.id === 'overall' ? `Placed at #${s.placedRank} (thin data, not an official rank)` : '', src ? escapeHtml(src) : ''].filter(Boolean).join(' · ')
    return `<div class="tip"><b>${escapeHtml(shortName(c.name))}</b> <span class="tip-muted">· ${valueLine}</span>
      ${meta2 ? `<div class="tip-muted">${meta2}</div>` : ''}</div>`
  }, [byIso, measure, scored, relationsOn, stripes, selected, ds.trade, nameOf, commodityShares, commodityDoc, disruptShares, disruptMode, exposureFile, coverage, scenario, netImpact, meta.counts])

  // ---------- selection ----------
  const flyTo = useCallback((iso3: string, altitude?: number) => {
    const a = anchors.get(iso3)
    if (!a) return
    const key = Date.now()
    flyKey.current = key
    setTransitioning(true)
    setFocus({ lat: a.lat, lng: a.lng, altitude: altitude ?? focusAltitude(a.span), key })
  }, [anchors])
  flyToRef.current = flyTo

  const select = useCallback((iso3: string, fromHistory = false) => {
    if (iso3 === 'ESH') { setTerritory('ESH'); return } // UN non-self-governing territory: info card only
    if (isChokeId(iso3)) { setChokeId(iso3.slice(CHOKE_PREFIX.length)); setRouteSel(null); setTerritory(null); return } // chokepoint marker
    setChokeId(null)
    if (!byIso.has(iso3)) return
    setTerritory(null)
    if (!focusMode) prevPov.current = { ...lastPov.current } // remember the view to restore on exit
    suppressAuto.current = false
    setFocusMode(true)
    setSelected(iso3)
    setBlocId('') // one state at a time: focusing a country resets the alliance highlight
    // a history entry per country, so the browser Back button steps back through the countries visited
    if (fromHistory) { /* the address already shows this country */ }
    else if (parseCountryHash(window.location.hash)?.iso3 !== iso3) pushUrl(countryHash(iso3))
    if (!networksOnRef.current) flyTo(iso3) // in Networks the graph replaces the globe; Back to globe flies there
  }, [byIso, flyTo, focusMode])
  const selectRef = useRef(select)
  selectRef.current = select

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
    // Esc on the globe closes the innermost thing first: an info popover (handled there), the chokepoint panel, a route highlight,
    // then focus mode, then the country panel. Networks handles its own Esc.
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || networksOnRef.current) return
      if (stateIdRef.current) { setStateId(null); return } // a US state panel goes back to the United States
      if (chokeIdRef.current) { setChokeId(null); return }
      if (routeSelRef.current) { setRouteSel(null); return }
      if (focusModeRef.current) { exitFocus(); return }
      if (selectedRef.current) closeCountryRef.current()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [exitFocus])

  // one state at a time: choosing an alliance clears the focused country (and with it the relation stripes)
  const chooseBloc = useCallback((id: string) => {
    if (id) exclusive('alliance') // one coloring at a time
    setBlocId(id)
    if (!id || !selected) return
    exitFocus()
    setSelected(null)
    setTerritory(null)
    pushUrl('#/')
  }, [selected, exitFocus, exclusive])

  // ---------- Networks: node focus and leaving the graph ----------
  /** Click a node: highlight its neighbours and edges; a country also opens the country panel (no globe flight). */
  // Contagion: the toolbar toggle ends any scenario or replay (one mode at a time); a click on a node sets the origin
  const toggleContagion = useCallback(() => {
    if (ctgOn) { setCtgOn(false); setCtgView(null); return }
    clearScenarioRef.current()
    setEgo(null); setCtgOn(true)
  }, [ctgOn])
  const ctgClick = useCallback((id: string, shift?: boolean) => {
    if (!byIso.has(id)) return // countries only (no bloc hubs in these networks)
    setCtgType('countries')
    setCtgOrigins((cur) => {
      if (shift) return cur.some((o) => o.iso3 === id) ? cur.filter((o) => o.iso3 !== id) : [...cur, { iso3: id, severity: 1 }]
      return [{ iso3: id, severity: cur.find((o) => o.iso3 === id)?.severity ?? 1 }]
    })
  }, [byIso])
  useEffect(() => { if (!ctgOn) { setCtgView(null); setCtgCaption(null) } }, [ctgOn])
  // ?ctg= share link: a history entry when Contagion turns on or off, the address kept in step with its settings
  const ctgWasOn = useRef(ctgOn)
  useEffect(() => {
    const u = new URL(window.location.href)
    if (ctgOn && netId && contagionAvailable(netId)) u.searchParams.set('ctg', encodeCtg({ network: netId, type: ctgType, origins: ctgOrigins, cp: ctgCp, alpha: ctgAlpha, model: ctgModel }))
    else if (!ctgOn) u.searchParams.delete('ctg')
    else return
    const next = u.toString().replace(/%7E/g, '~')
    if (next !== window.location.href) (ctgWasOn.current !== ctgOn ? pushUrl : replaceUrl)(next)
    ctgWasOn.current = ctgOn
  }, [ctgOn, netId, ctgType, ctgOrigins, ctgCp, ctgAlpha, ctgModel])
  useEffect(() => {
    const onCtg = () => {
      const s = decodeCtg(new URLSearchParams(window.location.search).get('ctg'))
      ctgWasOn.current = !!s
      if (!s) { setCtgOn(false); return }
      setNetworksOn(true)
      if (s.network === 'trade') setNetKey('trade'); else { setNetKey('commodity'); setNetCommodity(s.network.replace('commodity_', '')) }
      setCtgOrigins(s.origins); setCtgType(s.type); setCtgCp(s.cp); setCtgAlpha(s.alpha); setCtgModel(s.model ?? 'linear'); setCtgOn(true); setCtgAutoRun(true)
    }
    window.addEventListener('popstate', onCtg)
    return () => window.removeEventListener('popstate', onCtg)
  }, [])
  // 2D, Trade and commodities only (wait for the network to be known: at start-up netId is still null)
  useEffect(() => { if (ctgOn && (netDim === '3d' || (netId != null && !contagionAvailable(netId)))) setCtgOn(false) }, [ctgOn, netDim, netId])
  const focusNode = useCallback((id: string) => {
    setEgo(id)
    if (byIso.has(id)) select(id)
  }, [byIso, select])
  /** Back to globe (button, toggle or Esc): the globe returns, at the selected country if there is one. */
  const leaveNetworks = useCallback(() => {
    setNetworksOn(false); setCtgOn(false)
    setRailPanelRaw((p) => (p === 'networks' ? 'map' : p))
    setEgo(null)
    if (selected) flyTo(selected)
  }, [selected, flyTo])
  leaveNetworksRef.current = leaveNetworks

  const rotateAfterFly = useRef<number | null>(null)
  const keepColorAfterFly = useRef<number | null>(null) // live demo: a restore flight keeps the restored coloring
  const onFlyEnd = useCallback((key: number) => {
    if (key === flyKey.current) {
      setTransitioning(false) // a newer click supersedes this flight
      flyingRef.current = false
      // B5: the altitude rule, once, at the end of the flight
      if (key === keepColorAfterFly.current) keepColorAfterFly.current = null
      else if (selectedRef.current && !manualMode.current && !suppressAuto.current) { const m = altitudeMode(lastPov.current.altitude); if (m) setColorMode(m) }
    }
    if (key === rotateAfterFly.current) { rotateAfterFly.current = null; setAutoRotate(!reducedMotion()) } // B1: spin again once zoomed out
  }, [])
  // B1: closing a country zooms back out to the start altitude (2.4), keeping the current latitude and longitude so the
  // view does not jump; rotation starts again when the flight ends (reduced motion: no flight, no rotation)
  const prevSelected = useRef(selected)
  useEffect(() => {
    const was = prevSelected.current
    prevSelected.current = selected
    if (!was || selected || networksOn) return
    setFocusMode(false)
    const p = lastPov.current, key = Date.now()
    flyKey.current = key
    rotateAfterFly.current = key
    setTransitioning(true)
    setFocus({ lat: p.lat, lng: p.lng, altitude: 2.4, key })
  }, [selected, networksOn])

  // test/benchmark hook (used by the headless transition and performance checks)
  const demoApi = useRef({ start: () => {}, go: (_i: number) => {}, end: (_h: 'restore' | 'stay') => {}, state: { on: false, step: 0 } })
  useEffect(() => { (window as unknown as { __wrd: object }).__wrd = { select, openState: setStateId, demo: demoApi.current, pov: () => ({ ...lastPov.current }) } }, [select])

  // deep link (#/c/ISO3): fly there once the globe is up
  useEffect(() => {
    if (selected) { flyTo(selected); setBlocId('') }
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

  const usLinked = !!commodityId && ['crude_oil', 'natural_gas', 'maize', 'soybeans', 'wheat'].includes(commodityId)
  useEffect(() => {
    if (usStates || !(focusIso === 'USA' || selected === 'USA' || usLinked)) return
    let live = true
    loadUsStates(import.meta.env.BASE_URL).then((d) => { if (live) setUsStates(d) }).catch(() => {})
    return () => { live = false }
  }, [focusIso, selected, usLinked, usStates])
  useEffect(() => { if (selected !== 'USA') { setStateId(null); setStateMeasure('') } }, [selected])
  const usActive = focusIso === 'USA' && !!usStates && !!stateMeasure
  const usBreaks = useMemo(() => (usStates && stateMeasure ? stateBreaks(usStates, stateMeasure) : []), [usStates, stateMeasure])
  const hasDensity = !!admin1?.sources.density
  const effectiveMode: RegionMode = hasDensity ? regionMode : 'plain'
  const focusRegions = useMemo(
    () => (focusData && focusData.regions.features.length > 1 && colorMode === 'risk' && !commodityId && !disruptShares // a commodity or a scenario colors whole countries
      ? { iso3: focusData.iso3, features: focusData.regions.features } : null),
    [focusData, colorMode, commodityId, disruptShares],
  )
  const regionColorOf = useCallback((f: RegionFeature, idx: number) => {
    const sd = usActive ? usStates!.states[f.properties.code ?? ''] : undefined
    const c = usActive ? stateColor(sd ? currentValue(usStates!, sd, stateMeasure) : null, usBreaks, NOT_SCORED)
      : effectiveMode === 'density' ? densityColor(f.properties.density?.value)
      : plainRegionColor(shown.get(focusIso ?? '') ?? NOT_SCORED, idx)
    return fade >= 1 ? c : withAlpha(c, fade)
  }, [effectiveMode, shown, focusIso, fade, usActive, usStates, stateMeasure, usBreaks])
  const regionLabelOf = useCallback((f: RegionFeature, iso3: string) => {
    const sd = iso3 === 'USA' && usStates ? usStates.states[f.properties.code ?? ''] : undefined
    if (sd && usStates) { // US state: the selected state measure (or a hint), rank and source; click opens the state panel
      const m = usStates.measures.find((x) => x.id === stateMeasure)
      const line = m ? `${escapeHtml(m.label)}: <b>${fmtStateValue(currentValue(usStates, sd, m.id), m.unit)}</b> <span class="tip-muted">(${m.period}${sd.ranks[m.id] ? `, #${sd.ranks[m.id]} of 50` : ''})</span><div class="tip-muted">Source: ${escapeHtml(usStates.sources[m.source].source)}</div>` : '<span class="tip-muted">Click for state data</span>'
      return `<div class="tip"><b>${escapeHtml(sd.name)}</b><div>${line}</div></div>`
    }
    const d = f.properties.density
    const src = admin1?.sources.density
    return `<div class="tip"><b>${escapeHtml(f.properties.name)}</b>${f.properties.type ? ` <span class="tip-muted">${escapeHtml(f.properties.type)}</span>` : ''}
      <div class="tip-muted">${escapeHtml(nameOf(iso3))}</div>
      ${d && src ? `<div>Density: <b>${fmtValue(d.value, 'per km²')}</b> <span class="tip-muted">(${d.year}; published ${escapeHtml(d.published)})</span></div><div class="tip-muted">Population ${d.population.toLocaleString('en-US')} · ${escapeHtml(src.source)}</div>` : ''}
      <div class="tip-muted">Boundaries: Natural Earth admin-1</div></div>`
  }, [admin1, nameOf, usStates, stateMeasure])
  const markers = useMemo<MarkerDatum[]>(() => {
    if (!focusData || focusData.iso3 !== selected || colorMode !== 'risk' || fade < 1) return []
    const cityNames = new Set(focusData.cities.map((c) => c.name))
    // priority order for decluttering: cities first, then regions (largest first)
    return [
      ...focusData.cities.slice(0, 3).map((c) => ({ kind: 'city' as const, name: c.name, lat: c.lat, lng: c.lng, capital: c.capital })),
      ...focusData.labels.filter((l) => !cityNames.has(l.name)).slice(0, REGION_LABELS).map((l) => ({ kind: 'region' as const, ...l })),
    ]
  }, [focusData, selected, colorMode, fade])

  // ---------- disputed areas: always drawn (Stage 1.1), dimmed on greyed-out countries in focus mode ----------
  const locate = useMemo(() => countryLocator(ds.geo.features), [ds.geo.features])
  const disputedBase = useMemo(() => (ds.disputed ? overlayPaths(ds.disputed.features, 0.016, locate) : []), [ds.disputed, locate])
  const disputedPaths = useMemo<OverlayPath[]>(() => disputedBase.map((p) => {
    const mine = !!selected && p.owner === selected
    const dim = focusMode && !!selected && !mine
    // on the focused country the overlay sits above its raised shape / regions
    return mine ? { ...p, dim, points: p.points.map(([la, ln]) => [la, ln, 0.056] as [number, number, number]) } : { ...p, dim }
  }), [disputedBase, selected, focusMode])
  // labels at close zoom only (the globe hides them when zoomed out): one per disputed group
  const disputedMarkers = useMemo<MarkerDatum[]>(() => {
    if (!ds.disputed) return []
    const groups = new Map<string, { n: number; lat: number; lng: number; un: boolean }>()
    for (const f of ds.disputed.features) {
      const ring = (f.geometry.type === 'Polygon' ? (f.geometry.coordinates as number[][][])[0] : (f.geometry.coordinates as number[][][][])[0][0])
      const g = groups.get(f.properties.group) ?? { n: 0, lat: 0, lng: 0, un: false }
      if (ring.length > g.n) Object.assign(g, { n: ring.length, lat: ring.reduce((a, p) => a + p[1], 0) / ring.length, lng: ring.reduce((a, p) => a + p[0], 0) / ring.length })
      g.un = g.un || !!f.properties.un_note
      groups.set(f.properties.group, g)
    }
    return [...groups.entries()].map(([name, g]) => ({ kind: 'territory' as const, lat: g.lat, lng: g.lng,
      name: g.un ? `${name}, non-self-governing territory` : `${name}, disputed area` }))
  }, [ds.disputed])
  const allMarkers = useMemo(() => [...markers, ...disputedMarkers], [markers, disputedMarkers])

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

  // ---------- maritime chokepoints and stylized trade routes (off by default; information only) ----------
  useEffect(() => {
    if (!(showChokepoints || showRoutes || wantDisruption || disruptionOn || ctgOn) || chokeFile) return // routes (and Contagion's chokepoint picker) need the chokepoint names
    let live = true
    fetch(`${import.meta.env.BASE_URL}data/chokepoints.json`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) setChokeFile(d) }).catch(() => {})
    return () => { live = false }
  }, [showChokepoints, showRoutes, chokeFile, wantDisruption, disruptionOn, ctgOn])
  useEffect(() => {
    if (!(showRoutes || wantDisruption || disruptionOn) || routesFile) return
    let live = true
    fetch(`${import.meta.env.BASE_URL}data/routes.json`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (live && d) setRoutesFile(d) }).catch(() => {})
    return () => { live = false }
  }, [showRoutes, routesFile, wantDisruption, disruptionOn])
  useEffect(() => { if (!showChokepoints) setChokeId(null) }, [showChokepoints])
  useEffect(() => { if (!showRoutes) { setRouteSel(null); setRouteHover(null) } }, [showRoutes])
  // highlight: a clicked route lights up its chokepoints; a hovered or clicked chokepoint lights up its routes
  const hoveredChoke = hovered && isChokeId(hovered) ? hovered.slice(CHOKE_PREFIX.length) : null
  const litRoutes = useMemo(() => new Set(routeHover ? [routeHover] : routeSel ? [routeSel] : routesThrough(routesFile, hoveredChoke ?? chokeId)),
    [routeHover, routeSel, routesFile, hoveredChoke, chokeId])
  const litChokes = useMemo(() => {
    const r = routeHover ?? routeSel
    return new Set(r ? routesFile?.routes.find((x) => x.id === r)?.chokepoints ?? [] : [])
  }, [routeHover, routeSel, routesFile])
  const chokeExposure = useMemo(() => (showChokepoints && coverage ? exposureOf(chokeFile, selected, uncovered(coverage, selected)) : []), [showChokepoints, chokeFile, coverage, selected])
  /** the chokepoints with no estimate for the selected country, by name */
  const chokeUnknown = useMemo(() => (showChokepoints ? uncovered(coverage, selected).map((id) => chokeFile?.chokepoints.find((c) => c.id === id)?.name ?? id) : []), [showChokepoints, chokeFile, coverage, selected])
  const chokePts = useMemo<PointDatum[]>(() => {
    if (!showChokepoints || !chokeFile) return []
    const maxCap = Math.max(...chokeFile.chokepoints.map((c) => c.traffic.last_12_months.capacity_dwt))
    const ramp = rampOf('risk')
    const overall = measures.find((m) => m.id === 'overall')!
    const bins = binsFor(overall, countries, scored)
    const exposed = new Set(chokeExposure.map((x) => x.c.id))
    return chokeFile.chokepoints.flatMap((c) => {
      // radius is in degrees: shrink it in focus view so a marker doesn't cover the focused country
      const k = focusMode ? 0.3 : 1
      const r = markerRadius(c.traffic.last_12_months.capacity_dwt, maxCap) * k * (litChokes.has(c.id) ? 1.35 : 1)
      const lvl = scenario.cp[c.id] ?? 0
      const label = `<div class="tip">${chokeTooltip(c, (i) => byIso.get(i)?.name ?? i).map((l, j) => (j ? `<div class="tip-muted">${escapeHtml(l)}</div>` : `<b>${escapeHtml(l)}</b>`)).join('')}${exposed.has(c.id) ? `<div>${escapeHtml(byIso.get(selected!)?.name ?? '')} depends on it (estimated)</div>` : ''}${lvl > 0 ? `<div>Disruption scenario: ${levelLabel(lvl)}</div>` : ''}</div>`
      const base = { kind: 'conflict' as const, iso3: `${CHOKE_PREFIX}${c.id}`, lat: c.point.lat, lng: c.point.lng, label }
      // cyan core (#22D3EE) with a thin white outline; a thin outer ring in the risk ramp = average risk of the bordering countries;
      // exposure view: an extra white halo outside it, on the chokepoints the selected country depends on most (estimated)
      const riskColor = c.risk.value == null ? NOT_SCORED : colorFor(c.risk.value, bins, ramp)
      const pts: PointDatum[] = []
      if (exposed.has(c.id)) pts.push({ ...base, color: '#ffffff', radius: r + 0.8 * k, altitude: 0.018 })
      pts.push({ ...base, color: '#0b1220', radius: r + 0.52 * k, altitude: 0.02 }) // dark edge: keeps the ring apart from a same-colored country
      pts.push({ ...base, color: riskColor, radius: r + 0.4 * k, altitude: 0.022 })
      pts.push({ ...base, color: '#ffffff', radius: r + 0.12 * k, altitude: 0.026 })
      pts.push({ ...base, color: (scenario.cp[c.id] ?? 0) > 0 ? '#F87171' : CHOKE_COLOR, radius: r, altitude: 0.03 }) // red = disrupted in the scenario
      return pts
    })
  }, [showChokepoints, chokeFile, chokeExposure, measures, countries, scored, byIso, selected, focusMode, litChokes, scenario])
  const routePaths = useMemo<OverlayPath[]>(() => {
    if (!showRoutes || !routesFile) return []
    const chokeName = (id: string) => chokeFile?.chokepoints.find((c) => c.id === id)?.name ?? id
    // three strokes per route, lowest first: an invisible wide hit area (it sits lowest so its depth never hides the visible
    // strokes; layers ~0.005 apart so they never z-fight), a dark halo that keeps the line readable over orange and red countries, then the purple line itself
    const ALT = { hit: 0.01, halo: 0.015, line: 0.021 } as const
    const hit = affectedRoutes(routesFile, scenario.cp)
    const stack = (pts: [number, number][], common: Omit<OverlayPath, 'layer' | 'points'>) => (['hit', 'halo', 'line'] as const).map((layer) => ({ ...common, layer,
      points: pts.map(([lat, lng]) => [lat, lng, ALT[layer]] as [number, number, number]) }))
    const main = routesFile.routes.flatMap((r) => {
      const a = hit.get(r.id)
      const lines = routeTooltip(r, chokeName)
      if (a) lines.splice(1, 0, `Disrupted: ${a.via.map((id) => `${chokeName(id)} (${levelLabel(scenario.cp[id])})`).join(', ')}`)
      return stack(smoothRoute(r.waypoints), { kind: 'route', group: 'routes', routeId: r.id, seasonal: !!r.seasonal, tone: a ? 'affected' : undefined,
        highlight: litRoutes.has(r.id), dim: litRoutes.size > 0 && !litRoutes.has(r.id), lines })
    })
    const alts = activeBypasses(routesFile as RoutesWithBypasses, scenario.cp).flatMap((b) => stack(smoothRoute(b.waypoints), {
      kind: 'route', group: 'routes', routeId: `alt:${b.id}`, seasonal: true, tone: 'alt',
      lines: [`Alternative: ${b.name}`, `+${Math.round(b.addedKm).toLocaleString('en-US')} km, about +${b.addedDays.toFixed(1)} days at ${(routesFile as RoutesWithBypasses).speed_knots ?? 14} knots`, b.note,
        'Stylized alternative; distance measured on the drawn lines (not vessel tracks)'] }))
    return [...main, ...alts]
  }, [showRoutes, routesFile, chokeFile, litRoutes, scenario])
  // thin-data countries colored by their provisional score get a dark hatch (overall score view only)
  const thinView = measure.id === 'overall' && !disruptShares && !commodityId && !blocId && !relationsOn
  const thinPaths = useMemo<OverlayPath[]>(() => {
    if (!thinView) return []
    const feats = ds.geo.features.filter((f) => { const iso = (f.properties as { iso3?: string }).iso3; return !!iso && !!scored.get(iso)?.thin })
      .map((f) => ({ ...f, properties: { ...f.properties, group: 'thin', name: `${(f.properties as { name?: string }).name ?? ''}: thin data, provisional score` } }))
    return overlayPaths(feats as unknown as Parameters<typeof overlayPaths>[0], 0.012).filter((p) => p.kind === 'hatch')
  }, [thinView, ds.geo.features, scored])
  const overlayAll = useMemo(() => [...disputedPaths, ...thinPaths, ...routePaths], [disputedPaths, thinPaths, routePaths])

  const stopRotate = useCallback(() => setAutoRotate(false), [])
  const allPoints = useMemo(() => (energyPts.length || chokePts.length ? [...conflictPoints, ...energyPts, ...chokePts] : conflictPoints), [conflictPoints, energyPts, chokePts])

  const [wide, setWide] = useState(window.innerWidth > 800)
  useEffect(() => {
    const on = () => setWide(window.innerWidth > 800)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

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
  const disputedRow = ds.disputed ? (
    <div className="legend-sub"><span><i className="swatch dotted" /> Disputed area, UN borders unchanged</span>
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
  const chokeRow = showMaritime && chokeFile ? (
    <div className="legend-sub choke-legend maritime-legend">
      <span><i className="dot choke-dot" style={{ background: CHOKE_COLOR }} /> Chokepoints: size = capacity (last 12 months); outer ring = average risk of the bordering countries (same scale as the map)</span>
      <Info label="chokepoints" sourceId="chokepoints"><p>Maritime chokepoints from IMF PortWatch (AIS-based transits and capacity). The outer ring is the average overall risk
        score of the bordering countries: information only, never part of any score. Hover a chokepoint to highlight the trade routes through it; click it for details.</p></Info>
      {routesFile && <span className="route-line"><i className="route-swatch" style={{ background: ROUTE_COLOR }} /> Trade routes: stylized, hand-drawn, not vessel tracks · dashed = seasonal Arctic routes (minor in volume)
        {' '}<Info label="trade routes" sourceId="routes"><p>{routesFile.disclaimer} Hover a route for its name and chokepoints; click it to highlight its chokepoints (click again or press Esc to clear).</p></Info></span>}
      {routeSel && <button type="button" className="link-btn small" onClick={() => setRouteSel(null)}>Clear route highlight</button>}
      {selected && byIso.get(selected) && coverage && <span className="choke-exp">{chokeExposure.length
        ? <>{shortName(byIso.get(selected)!.name)} is among the 15 most dependent countries on (white ring) <span className="badge info">estimated</span> {chokeExposure.map((x) => `${x.c.name} ${sharePct(x.share)}`).join(' · ')}</>
        : <>{shortName(byIso.get(selected)!.name)}: not among the 15 most dependent countries of any chokepoint (at 5% of its trade or more)</>}
        {chokeUnknown.length > 0 && <> · <b>not estimated</b> for {chokeUnknown.join(', ')}</>}</span>}
    </div>
  ) : null
  const allianceRow = bloc ? (
    <div className="legend-sub alliance-legend">
      <b>{bloc.name}</b>
      <span><i className="swatch" style={{ background: ALLIANCE_MEMBER }} /> members {fullMembers(bloc).length}</span>
      {otherMembers(bloc).length > 0 && <span><i className="swatch" style={{ background: ALLIANCE_OTHER }} /> {[...new Set(otherMembers(bloc).map((m) => statusLabel(m.status)))].join(' / ')} {otherMembers(bloc).length}</span>}
      <Info label="alliance source" sourceId="alliances"><p>Source: {bloc.source}, as of {bloc.as_of}.</p></Info>
    </div>
  ) : null
  const inFocus = !!selectedCountry && focusData?.iso3 === selectedCountry.iso3 && !relationsOn
  // exactly one legend card on the left: relations, density (focus, US/Canada) or the measure legend
  // ---------- what you're looking at: one caption and one pill, from the same mode ----------
  const scenarioLabel = (() => {
    const q = encodeScenario(scenario)
    const pre = PRESETS.find((x) => encodeScenario(x.scenario) === q)
    if (pre) return pre.label
    const cps = Object.entries(scenario.cp).filter(([, r]) => r > 0).map(([id, r]) => `${chokeFile?.chokepoints.find((c) => c.id === id)?.name ?? id} ${levelLabel(r)}`)
    const net = [...scenario.sanc.map((x) => `${shortName(nameOf(x))} sanctioned`), ...scenario.nodes.map((x) => `${shortName(nameOf(x))} removed`),
      ...scenario.cuts.map(([a, b]) => `${shortName(nameOf(a))}–${shortName(nameOf(b))} trade cut`)]
    return [...cps, ...net].join(', ') || 'custom'
  })()
  const modeInput: CaptionInput = {
    networksOn, scenarioActive: disruptionOn, commodityId, blocId, measureId: measure.id,
    replayActive: !!replay, replayTitle: replay?.title, contagion: networksOn && ctgOn ? ctgCaption : null,
    replayCaption: replay ? replayCaption(replay, !!replay.scenario && Object.keys(replayScenario(replay).cp).some((id) => !exposureFile || exposureFile.estimated.includes(id))) : undefined,
    measureLabel: measure.label, measureKind: measure.kind, measureRamp: measure.ramp, countries: meta.counts.countries - meta.counts.insufficient,
    scenarioLabel, scenarioKind: disruptMode,
    scenarioEstimated: disruptMode !== 'maritime' || !exposureFile || Object.keys(scenario.cp).some((id) => scenario.cp[id] > 0 && exposureFile.estimated.includes(id)),
    commodityLabel: commodityDoc?.label ?? profiles?.commodities.find((c) => c.id === commodityId)?.label,
    blocName: bloc?.name, networkLabel: netIndex?.networks.find((n) => n.id === netId)?.label ?? netKey,
    relationsOf: relationsOn && stripes && selectedCountry ? shortName(selectedCountry.name) : null,
    regionView: inFocus && usActive ? `${usStates!.measures.find((m) => m.id === stateMeasure)?.label ?? 'State data'} by US state, ${String(usStates!.measures.find((m) => m.id === stateMeasure)?.period ?? '')}`
      : inFocus && hasDensity && effectiveMode === 'density' && admin1 && selectedCountry ? `Population density by region, ${shortName(selectedCountry.name)}` : null,
  }
  const caption = captionFor(modeInput)
  // scenario headline: the top 3 exposed countries (maritime) or the biggest losers (network), as the What if panel computes them
  const headline = (() => {
    if (!disruptionOn) return null
    if (disruptMode === 'maritime' && !coverage && coverageFailed) return { missing: 0, note: COVERAGE_FAILED, title: scenarioLabel, rows: [] }
    const usd = (m: number) => (m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m.toFixed(0)}M`)
    if (disruptMode === 'maritime' && exposureFile && coverage) {
      const top = rankEstimated(exposureFile, coverage, scenario.cp).slice(0, 3)
      const missing = unestimated(exposureFile, coverage, scenario.cp).length
      if (!top.length && !(missing && disruptShares)) return null
      return { missing, note: leftOutNote(exposureFile, coverage, scenario.cp), title: `${top.length ? 'Most exposed' : 'No ranking'}: ${scenarioLabel}`, rows: top.map((r) => ({ iso3: r.iso3, name: shortName(nameOf(r.iso3)), pct: `${(r.share * 100).toFixed(r.share < 0.1 ? 1 : 0)}%`, usd: usd(r.value) })) }
    }
    if (disruptMode === 'network' && netImpact) {
      const top = netImpact.nodes.filter((n) => n.lost > 0 && !n.removed).slice(0, 3)
      if (!top.length) return null
      return { missing: 0, note: '', title: `Biggest losers: ${scenarioLabel}`, rows: top.map((n) => ({ iso3: n.id, name: shortName(nameOf(n.id)), pct: `${(n.lostShare * 100).toFixed(n.lostShare < 0.1 ? 1 : 0)}%`, usd: usd(n.lost / 1e3) })) }
    }
    return null
  })()
  /** Starter cards run an existing preset or view, then step aside. */
  /** Persona presets ("Start as"): clear the current view the way "Start here" and the pill's × do, then set the preset's
   *  settings with the same setters the user would use. The existing effects write the address (no ?persona= parameter),
   *  with replaceState like any other view change, so the result is a normal shareable link. */
  const runPersona = (id: PersonaId) => {
    const p = personaById(id)
    if (!p) return
    const v = p.view
    hideStarters()
    setCtgOn(false)
    clearMode()
    closeCountry()
    if (replayId) endReplay()
    if (!isEmpty(scenario)) setScenario({ cp: {}, nodes: [], cuts: [], sanc: [] })
    if (networksOn && !v.net) leaveNetworks()
    setCommodityIdRaw(''); setBlocId(''); setMeasureId('overall') // nothing left from the previous mode
    const layers = new Set<string>(v.layers ?? [])
    setShowConflict(layers.has('conflict')); setShowEnergy(layers.has('energy')); setShowMaritime(layers.has('maritime'))
    if (v.measure) { exclusive('measure'); setMeasureId(v.measure) }
    if (v.bloc) chooseBloc(v.bloc)
    if (v.com) setCommodityId(v.com)
    if (v.net) { // the Networks rail button's path, with the view's own defaults (strength mode, 2D, height = risk)
      setNetKey(v.net); setNetMode('absolute'); setNetDimRaw('2d'); setNetHeightOn(true)
      setNetworksOn(true); setEgo(null); setNetCommodity(''); setRailPanel('networks')
    } else setRailPanel(v.panel ?? null)
  }
  const runStarter = (id: StarterId) => {
    hideStarters()
    if (id === 'hormuz' || id === 'russia') setScenario(PRESETS.find((p) => p.id === id)!.scenario)
    else if (id === 'crude_oil') { setCommodityId('crude_oil'); setRailPanel('commodities') }
    else { setRankRiskiest(true); setRailPanel('ranking') }
  }
  const pill = pillFor(modeInput)
  /** The pill's ×: clears the active mode; the globe goes back to the default overall risk map. */
  const clearMode = () => {
    const m = activeMode(modeInput)
    if (m === 'networks') leaveNetworks()
    else if (m === 'scenario') { setScenario({ cp: {}, nodes: [], cuts: [], sanc: [] }); if (replayId) endReplay() }
    else if (m === 'commodity') setCommodityIdRaw('')
    else if (m === 'alliance') setBlocId('')
    else if (m === 'measure') setMeasureId('overall')
  }
  const legendCard = disruptShares && disruptMode ? (
    <DisruptionLegend mode={disruptMode} none={NOT_SCORED} onBack={() => setScenario({ cp: {}, nodes: [], cuts: [], sanc: [] })} />
  ) : commodityId ? (
    <CommodityLegend doc={commodityDoc} onBack={() => setCommodityId('')} />
  ) : relationsOn && relView && stripes && selectedCountry ? (
    <RelationsLegend country={selectedCountry} legend={stripeLegend(selectedCountry.iso3, stripes, ds.alliances?.blocs ?? [])}
      unRegimes={relView.unRegimes.length} relations={ds.relations!} trade={ds.trade ?? null}>{allianceRow}{modeRow}{disputedRow}</RelationsLegend>
  ) : inFocus && usActive ? (
    <div className="legend compact region-card" aria-label="US state data legend">
      <div className="legend-line">
        <span className="legend-title" title="US states">{usStates!.measures.find((m) => m.id === stateMeasure)?.label} · {String(usStates!.measures.find((m) => m.id === stateMeasure)?.period)}</span>
        <span className="legend-end">low</span>
        <span className="legend-strip">{CONTEXT_RAMP.map((c) => <span key={c} style={{ background: c }} />)}</span>
        <span className="legend-end">high</span>
        <Info label="US state data" sourceId="us_states"><p>{usStates!.measures.find((m) => m.id === stateMeasure)?.help}. Seven bins at the 50 states&apos; quantiles
          ({usBreaks.map((b) => fmtStateValue(b, usStates!.measures.find((m) => m.id === stateMeasure)!.unit)).join(', ')}). Grey = no data. Click a state for its panel.</p>
          <p className="muted">Source: {usStates!.sources[usStates!.measures.find((m) => m.id === stateMeasure)!.source].source}. Information only: not part of the risk score.</p></Info>
      </div>
      <RegionToggle mode={effectiveMode} onMode={setRegionMode} stateMeasures={usStates!.measures} stateMeasure={stateMeasure} onStateMeasure={setStateMeasure} />
      {allianceRow}{modeRow}{conflictRow}{disputedRow}{energyRow}
    </div>
  ) : inFocus && hasDensity && effectiveMode === 'density' && admin1 ? (
    <RegionCard country={selectedCountry!} data={admin1} onMode={setRegionMode}
      toggle={focusIso === 'USA' && usStates ? <RegionToggle mode="density" onMode={setRegionMode} stateMeasures={usStates.measures} stateMeasure={stateMeasure} onStateMeasure={setStateMeasure} /> : undefined}>{allianceRow}{modeRow}{conflictRow}{disputedRow}{energyRow}</RegionCard>
  ) : (
    <Legend measure={measure} bins={bins} coverageThreshold={meta.coverage_threshold}>
      {inFocus && hasDensity && <RegionToggle mode={effectiveMode} onMode={setRegionMode} {...(focusIso === 'USA' && usStates ? { stateMeasures: usStates.measures, stateMeasure, onStateMeasure: setStateMeasure } : {})} />}
      {allianceRow}{modeRow}{conflictRow}{disputedRow}{energyRow}{chokeRow}
    </Legend>
  )
  const selectedCountryountry = selected ? byIso.get(selected) ?? null : null
  // ---------- live demo: apply a full view; snapshot and restore the visitor's own view ----------
  // Every step and the final restore go through applyView(). Phase 1 sets the plain state with the setters that skip local
  // storage; phase 2 (an effect declared after the others) runs in the same commit, after the effects that would otherwise
  // undo part of a view (a new country resets the coloring and closes the rail panel below 1280 px; closing a country starts a
  // zoom-out flight; a new scenario flies the camera), and sets the coloring, the panel and the camera. Only the newest call
  // counts: phase 2 drops a view whose number is not the latest.
  interface DemoExtras { pov: Pov; prevPov: Pov; colorMode: 'risk' | 'relations'; manual: boolean; suppress: boolean
    netSettings: typeof netSettings; netOutline: boolean; regionMode: RegionMode; stateMeasure: string }
  interface DemoSnapshot { view: DemoView; extras: DemoExtras; address: string; histLen: number
    storage: { local: Record<string, string>; session: Record<string, string> } }
  const demoGen = useRef(0)
  const demoPending = useRef<{ gen: number; view: DemoView; extras?: DemoExtras } | null>(null)
  const [demoTick, setDemoTick] = useState(0)
  const currentView = (): DemoView => ({
    measure: measureId, bloc: blocId, layers: [...(showConflict ? ['conflict' as const] : []), ...(showEnergy ? ['energy' as const] : []), ...(showMaritime ? ['maritime' as const] : [])],
    com: commodityId, scenario, replay: replayId, whatifTab,
    net: { on: networksOn, key: netKey, mode: netModeRaw, ncom: netCommodity, dim: netDim, height: netHeightOn, ego },
    ctg: ctgOn ? { network: netId ?? 'trade', type: ctgType, origins: ctgOrigins, cp: ctgCp, alpha: ctgAlpha, model: ctgModel } : null,
    panel: railPanel, rankRiskiest, country: selected, tab, relations: colorMode === 'relations', focusMode,
    choke: chokeId, route: routeSel, usState: stateId, territory, weights: { ...weights }, camera: { ...lastPov.current }, rotate: autoRotate,
  })
  const applyView = (v: DemoView, extras?: DemoExtras) => {
    const gen = ++demoGen.current
    setCtgView(null); setCtgCaption(null)
    if (!v.ctg) { setCtgOn(false); setCtgAutoRun(false) }
    setMeasureId(v.measure); setBlocId(v.bloc); setCommodityIdRaw(v.com)
    setShowConflict(v.layers.includes('conflict')); setShowEnergy(v.layers.includes('energy')); setShowMaritime(v.layers.includes('maritime'))
    flownScenario.current = encodeScenario(v.scenario) // the view sets its own camera (no scenario flight)
    replayPrev.current = EMPTY_SCENARIO; replayApplied.current = ''
    setScenarioRaw(v.scenario); setReplayIdRaw(v.replay); setWhatifTab(v.whatifTab)
    setWeights(v.weights ? { ...v.weights } : { ...meta.default_weights })
    setNetworksOn(v.net.on); setNetKey(v.net.key); setNetMode(v.net.mode); setNetCommodity(v.net.ncom); setNetDimRaw(v.net.dim); setNetHeightOn(v.net.height); setEgo(v.net.ego)
    if (v.ctg) {
      setCtgType(v.ctg.type); setCtgOrigins(v.ctg.origins); setCtgCp(v.ctg.cp); setCtgAlpha(v.ctg.alpha); setCtgModel(v.ctg.model ?? 'linear')
      setCtgOn(true); setCtgAutoRun(true)
    }
    setRailPanelRaw(v.panel); setRankRiskiest(v.rankRiskiest)
    setChokeId(v.choke); setRouteSel(v.route); setStateId(v.usState); setTerritory(v.territory)
    setSelected(v.country); setTab(v.tab); setFocusMode(v.focusMode)
    prevPov.current = extras ? { ...extras.prevPov } : { ...SUEZ_VIEW }
    if (extras) { setNetSettings(extras.netSettings); setNetOutline(extras.netOutline); setRegionMode(extras.regionMode); setStateMeasure(extras.stateMeasure) }
    demoPending.current = { gen, view: v, extras }
    setDemoTick((t) => t + 1)
  }
  useEffect(() => { // phase 2 (see applyView)
    const p = demoPending.current
    if (!p || p.gen !== demoGen.current) return
    demoPending.current = null
    const v = p.view
    manualMode.current = p.extras ? p.extras.manual : v.relations
    suppressAuto.current = p.extras ? p.extras.suppress : false
    setColorMode(p.extras ? p.extras.colorMode : v.relations ? 'relations' : 'risk')
    setFocusMode(v.focusMode); setRailPanelRaw(v.panel); setTab(v.tab)
    rotateAfterFly.current = null
    setAutoRotate(v.rotate && !reducedMotion())
    if (!v.camera || v.net.on) return // the graph replaces the globe
    let pov: Pov | null = null
    if (v.camera === 'country' || v.camera === 'country-wide') {
      const a = v.country ? anchors.get(v.country) : null
      if (a) pov = { lat: a.lat, lng: a.lng, altitude: v.camera === 'country-wide' ? 2.35 : focusAltitude(a.span) }
    } else pov = v.camera
    if (!pov) return
    const key = Date.now() + p.gen / 1000 // unique even for two views in the same millisecond
    // the zoom rule at the end of the flight reads the camera position: record where the flight goes, so a restored view
    // keeps its own coloring (the globe reports positions only when the user moves it)
    lastPov.current = { ...pov }
    // a restored view keeps the coloring it had: the globe's reported position is not reliable during rotation and flights
    keepColorAfterFly.current = p.extras ? key : null
    flyKey.current = key
    setTransitioning(true)
    setFocus({ lat: pov.lat, lng: pov.lng, altitude: pov.altitude, key })
  }, [demoTick, anchors])

  const readStorage = (s: Storage | undefined): Record<string, string> => {
    const out: Record<string, string> = {}
    try { if (s) for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k && k.startsWith('wrd:') && k !== DEMO_KEY) out[k] = s.getItem(k) ?? '' } } catch { /* private mode */ }
    return out
  }
  const writeStorage = (s: Storage | undefined, saved: Record<string, string>) => {
    try {
      if (!s) return
      for (const k of Object.keys(readStorage(s))) if (!(k in saved)) s.removeItem(k)
      for (const [k, v] of Object.entries(saved)) if (s.getItem(k) !== v) s.setItem(k, v)
    } catch { /* private mode */ }
  }
  const takeSnapshot = (): DemoSnapshot => ({
    view: currentView(), address: window.location.href, histLen: window.history.length,
    extras: { pov: { ...lastPov.current }, prevPov: { ...prevPov.current }, colorMode, manual: manualMode.current, suppress: suppressAuto.current,
      netSettings, netOutline, regionMode, stateMeasure },
    storage: { local: readStorage(typeof localStorage === 'undefined' ? undefined : localStorage), session: readStorage(typeof sessionStorage === 'undefined' ? undefined : sessionStorage) },
  })
  /** The full address of the current view (for "Stay on this view"): the same parameters the view's own effects write. */
  const addressNow = (): string => {
    let q = writeSearch('', { measure: measureId, bloc: blocId,
      layers: [...(showConflict ? ['conflict'] : []), ...(showEnergy ? ['energy'] : []), ...(showMaritime ? ['maritime'] : [])],
      net: networksOn ? netKey : '', mode: netModeRaw, com: commodityId, ncom: netCommodity, dim: netDim, height: netHeightOn ? 'risk' : 'off' })
    q = withPanel(q, railPanel && railPanel !== 'networks' ? railPanel : '')
    q = withReplay(q, replayId, isEmpty(scenario) ? null : scenario)
    const u = new URLSearchParams(q)
    if (!replayId) { const sc = encodeScenario(scenario); if (sc) u.set('scn', sc); else u.delete('scn') }
    if (ctgOn && netId && contagionAvailable(netId)) u.set('ctg', encodeCtg({ network: netId, type: ctgType, origins: ctgOrigins, cp: ctgCp, alpha: ctgAlpha, model: ctgModel }))
    const s = u.toString().replace(/%7E/g, '~').replace(/%2C/g, ',')
    const h = selected ? countryHash(selected, tab) : window.location.hash.startsWith('#/c/') ? '#/' : window.location.hash
    return `${window.location.pathname}${s ? `?${s}` : ''}${h}`
  }

  const [demoOn, setDemoOn] = useState(false)
  const [demoStep, setDemoStep] = useState(0)
  const demoSnap = useRef<DemoSnapshot | null>(null)
  const demoOnRef = useRef(false); demoOnRef.current = demoOn
  const goStep = (i: number) => { const k = clampStep(i); setDemoStep(k); applyView(fullView(DEMO_STEPS[k])) }
  const demoBtn = useRef<HTMLButtonElement>(null)
  const startDemo = () => {
    setWelcomeOpen(false)
    if (demoOnRef.current) { goStep(0); return }
    demoSnap.current = takeSnapshot()
    markDemoSeen(typeof localStorage === 'undefined' ? null : localStorage)
    setNavFrozen(true)
    demoOnRef.current = true
    setDemoOn(true)
    goStep(0)
  }
  /** End the demo. 'restore' (Done, Skip, Exit demo, Esc, Back): the view, address and saved settings from before the demo.
   *  'stay': keep the current view and write its address once (one history entry), as a normal view change would. */
  const endDemo = (how: 'restore' | 'stay') => {
    const snap = demoSnap.current
    if (!demoOnRef.current || !snap) return
    demoOnRef.current = false
    setDemoOn(false)
    demoSnap.current = null
    window.setTimeout(() => demoBtn.current?.focus({ preventScroll: true }), 0) // after the demo, focus goes to the Demo button
    if (how === 'stay') {
      demoGen.current++ // a late step result can no longer land
      setNavFrozen(false)
      const next = addressNow()
      if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) pushUrl(next)
      rememberRail(railPanel, typeof localStorage === 'undefined' ? null : localStorage)
      return
    }
    // with a country open, fly back to that country (close up, or zoomed out in the Relations view): the globe's reported camera
    // position is not reliable while a country is focused (it can read far out), and a far-out camera would switch the coloring
    const v = snap.view
    applyView(v.country ? { ...v, camera: snap.extras.colorMode === 'relations' ? 'country-wide' : 'country' } : v, snap.extras)
    // open the gate once the restored view's own effects have run (they write the same address, or nothing)
    window.setTimeout(() => {
      writeStorage(typeof localStorage === 'undefined' ? undefined : localStorage, snap.storage.local)
      writeStorage(typeof sessionStorage === 'undefined' ? undefined : sessionStorage, snap.storage.session)
      setNavFrozen(false)
      if (window.location.href !== snap.address && window.history.length === snap.histLen) window.history.replaceState(null, '', snap.address)
    }, 400)
  }
  const endDemoRef = useRef(endDemo); endDemoRef.current = endDemo
  // the browser Back button during the demo ends it and restores the view; history is moved forward again so the
  // Back button history is exactly as before (the app's own Back handlers have already run: the restore runs last)
  useEffect(() => {
    if (!demoOn) return
    const on = () => {
      const len = demoSnap.current?.histLen
      endDemoRef.current('restore')
      if (len != null && window.history.length === len) window.history.go(1)
    }
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [demoOn])

  demoApi.current.start = startDemo; demoApi.current.go = goStep; demoApi.current.end = endDemo; demoApi.current.state = { on: demoOn, step: demoStep }
  // the other pages replace the map. These returns stay below the last hook: React needs the same hooks on every render,
  // so a hook after them blanks the page when the view changes (hookOrder.test.ts)
  if (view === 'how') return <Suspense fallback={<Loading what="page" full />}><HowItWorks ds={ds} onBack={() => setView('map')} /></Suspense>
  if (view === 'sources') return <Suspense fallback={<Loading what="page" full />}><SourcesPage ds={ds} onBack={() => setView('map')} /></Suspense>
  if (view === 'compare') {
    const pair = parseCompareHash(hash)
    if (!pair || !validPair(pair.a, pair.b, new Set(byIso.keys()))) {
      return <main className="compare"><p>{pair && pair.a === pair.b ? 'Pick two different countries to compare.' : 'Unknown country in the compare link.'}</p>
        <button type="button" className="link-btn" onClick={() => setView('map')}>← Back to globe</button></main>
    }
    return <Suspense fallback={<Loading what="compare view" full />}><ComparePage ds={ds} a={pair.a} b={pair.b} weights={weights} setWeights={setWeights} scored={scored}
      onBack={() => { window.location.hash = `#/c/${pair.a}` }} onSwap={() => { window.location.hash = compareHash(pair.b, pair.a) }} /></Suspense>
  }

  const pillarLabels = (meta.pillar_labels ?? { economic: 'Economic', fiscal: 'Fiscal & external', governance: 'Governance', geopolitical: 'Geopolitical exposure' }) as Record<PillarId, string>

  return (
    <div className={`app ${dragging ? 'dragging' : ''} ${demoOn ? 'demo-on' : ''}`}>
      <Suspense fallback={<Loading what={networksOn ? 'network graph' : 'globe'} full />}>
      {networksOn ? (
        netDoc && netShown ? (
          netDim === '3d' ? (
            <ErrorBoundary onError={() => { setNetDimRaw('2d'); setNetNotice('The 3D view could not load: showing 2D.') }}>
              <NetworkGraph3D doc={netDoc} edges={edgesFor3d(netShown.edges, (e) => !!netGhost?.edge(e.s, e.t))} mode={netMode} nodeColor={netNodeColor}
                nodeRadius={(id) => nodeSize(netDeg.get(id), netMaxDeg, 3, 16)} riskOf={netRiskOf} labels={netLabelSet} outline={netOutline} shortOf={netShortOf}
                highlight={ego} nameOf={netNameOf} nodeTooltip={netNodeTip} onNodeClick={focusNode} onBackgroundClick={() => setEgo(null)} onBack={leaveNetworks}
                frame={netFrame} ghost={netGhost} dim={netDim} setDim={setNetDim} heightOn={netHeightOn} setHeightOn={setNetHeightOn} />
            </ErrorBoundary>
          ) : (
          <NetworkGraph doc={netDoc} edges={netShown.edges} mode={netMode} nodeColor={netNodeColor}
            nodeRadius={(id) => nodeSize(netDeg.get(id), netMaxDeg, 3, 16)} labels={netLabelSet} outline={netOutline && !ctgOn} shortOf={netShortOf}
            highlight={ego} nameOf={netNameOf} nodeTooltip={netNodeTip} positions={netPos}
            onNodeClick={ctgOn ? ctgClick : focusNode} onBackgroundClick={() => setEgo(null)} onBack={leaveNetworks}
            frame={netFrame} ghost={netGhost} dim={netDim} setDim={setNetDim} notice={netNotice}
            rings={ctgRings} hot={ctgHot} contagion={{ on: ctgOn, available: contagionAvailable(netId), onToggle: toggleContagion, note: 'Contagion runs on Trade and the commodity networks' }} />
          )
        ) : (
          netKey === 'commodity' && !netId ? (
            <div className="net-graph net-empty" style={netFrame}>
              <div className="net-empty-card" role="status">
                <button type="button" className="link-btn net-back" onClick={leaveNetworks}>← Back to globe</button>
                <h3>{netCommodity ? `No network for ${profiles?.commodities.find((c) => c.id === netCommodity)?.label ?? netCommodity}` : 'Pick a commodity'}</h3>
                <p>Commodity networks exist where the commodity maps cleanly to its own trade codes:</p>
                <div className="seg" role="group" aria-label="Commodity">
                  {(netIndex?.networks ?? []).filter((n) => n.family === 'commodity').map((n) => (
                    <button key={n.id} onClick={() => setNetCommodity(n.commodity!)}>{n.label.replace(' trade', '')}</button>))}
                </div>
                <p className="muted">No network:</p>
                <ul className="muted">{(netIndex?.skipped_commodities ?? []).map((x) => <li key={x.id}><b>{profiles?.commodities.find((c) => c.id === x.id)?.label ?? (x.id.charAt(0).toUpperCase() + x.id.slice(1)).replace('_', ' ')}</b>: {x.reason}.</li>)}</ul>
              </div>
            </div>
          ) : (
            <div className="net-graph net-loading" style={netFrame}><button type="button" className="link-btn net-back" onClick={leaveNetworks}>← Back to globe</button>
              <p className="muted">Loading network…</p></div>
          )
        )
      ) : <GlobeView
        features={ds.geo.features}
        focusRegions={focusRegions}
        regionColorOf={regionColorOf}
        regionLabelOf={regionLabelOf}
        markers={allMarkers}
        stripes={commodityId || networksOn ? null : disruptShares ? notEstStripes : stripeGeo?.batches ?? null}
        underlay={underlay}
        transitioning={transitioning}
        onFlyEnd={onFlyEnd}
        overlayPaths={overlayAll}
        onRouteClick={(id) => { setRouteSel((cur) => (cur === id ? null : id)); setChokeId(null) }}
        onRouteHover={setRouteHover}
        onRegionClick={(f, iso3) => { if (iso3 === 'USA' && usStates && f.properties.code && usStates.states[f.properties.code]) setStateId(f.properties.code) }}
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
        autoRotate={autoRotate && !selected && !territory && !chokeId}
        onUserInteract={() => { stopRotate(); setDragging(true) }}
        onUserInteractEnd={() => setDragging(false)}
        offsetX={globeOffsetX(vw, !!selectedCountryountry, railPanel)}
      />}
      </Suspense>

      <header className="topbar">
        <div className="brand" title={`Country risk & geopolitics · ${countries.length} UN member states`}>
          <h1>World Risk Dashboard</h1>
        </div>
        <div className="controls">
          <label className="ctl">
            <span>Color by</span>
            <select value={measureId} onChange={(e) => { exclusive('measure'); setMeasureId(e.target.value) }} aria-label="Measure">
              {groups.map((g) => (
                <optgroup key={g} label={g}>
                  {measures.filter((m) => m.group === g).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {pill && (
            <span className="mode-pill" title={caption}>
              <span className="mode-pill-text" title={pill}>{pill}</span>
              <button type="button" aria-label={`Clear: ${pill}`} title="Clear (back to the overall risk map)" onClick={clearMode}>×</button>
            </span>
          )}
          <CountrySearch className="ctl search" countries={countries} onPick={select} placeholder="Search a country…" aria-label="Search a country">
            <datalist id="country-list">{countries.map((c) => <option key={c.iso3} value={c.name} />)}
              {countries.filter((c) => c.former_name).map((c) => <option key={`${c.iso3}-former`} value={c.former_name}>{`${c.former_name} (now ${c.name})`}</option>)}</datalist>
          </CountrySearch>
          <button ref={demoBtn} type="button" className={`demo-btn ${demoOn ? 'on' : ''}`} aria-pressed={demoOn} onClick={() => (demoOn ? endDemo('restore') : startDemo())}
            title={demoOn ? 'End the demo and go back to your view' : 'A short live demo of what this site can do'}>
            {!demoOn && <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3 1.8v8.4L10 6z" fill="currentColor" /></svg>}
            {demoOn ? 'Exit demo' : 'Demo'}
          </button>
        </div>
      </header>

      <Rail active={railPanel} badges={{ networks: networksOn, whatif: disruptionOn, commodities: !!commodityId }}
        onPick={(id) => {
          if (id === 'networks') { // the Networks icon switches the graph on and off, like the old top-bar button
            if (networksOn) { leaveNetworks(); return }
            setNetworksOn(true); setEgo(null); setNetCommodity(commodityId); setRailPanel('networks'); return
          }
          setRailPanel(railPanel === id ? null : id) // clicking the open panel's icon collapses it
        }} />
      {railPanel && (
        <div className={`sidebar rail-panel rail-${railPanel}`} role="region" aria-label={RAIL.find((r) => r.id === railPanel)?.label}>
          <div className="rail-head">
            <h2>{RAIL.find((r) => r.id === railPanel)?.label}</h2>
            <button type="button" className="icon-btn" onClick={() => setRailPanel(null)} aria-label="Collapse the panel" title="Collapse">‹</button>
          </div>
          {railPanel === 'map' && (
            <section className="card map-panel" aria-label="Map layers and alliance">
              <LayersMenu inline conflictAvailable={!!ds.conflict} showConflict={showConflict} setShowConflict={setShowConflict}
                autoRotate={autoRotate} setAutoRotate={setAutoRotate}
                countrySelected={!!selected} showEnergy={showEnergy} setShowEnergy={setShowEnergy}
                showMaritime={showMaritime} setShowMaritime={setShowMaritime} />
              {(ds.alliances?.blocs.length ?? 0) > 0 && <div className="layers-group">
                <AllianceSelect blocs={ds.alliances!.blocs} blocId={blocId} setBlocId={chooseBloc} /></div>}
            </section>
          )}
          {railPanel === 'networks' && networksOn && !ctgOn && (
            <NetworkPanel index={netIndex} doc={netDoc} pickerKey={netKey} setPickerKey={(k) => { setNetKey(k); setEgo(null) }}
              commodityId={netCommodity} setCommodityId={setNetCommodity}
              commodityLabels={Object.fromEntries((profiles?.commodities ?? []).map((c) => [c.id, c.label]).concat([['crude_oil', 'Crude oil'], ['natural_gas', 'Natural gas'], ['coal', 'Coal'], ['wheat', 'Wheat'], ['soybeans', 'Soybeans'], ['maize', 'Maize'], ['copper', 'Copper'], ['lithium', 'Lithium'], ['cobalt', 'Cobalt'], ['rare_earths', 'Rare earths']].filter(([k]) => !(profiles?.commodities ?? []).some((c) => c.id === k))))}
              mode={netMode} setMode={setNetMode} settings={tabSettings} setSettings={(patch) => setNetSettings((st) => putSettings(st, netKey, netMode, patch))}
              shownDeg={netDeg} shortOf={netShortOf}
              shown={netShown} outline={netOutline} setOutline={setNetOutline} ego={ego} setEgo={(id) => (id ? focusNode(id) : setEgo(null))} nameOf={netNameOf} narrow={!wide} />
          )}
          {railPanel === 'networks' && networksOn && ctgOn && netId && (
            <Suspense fallback={<Loading what="contagion" panel />}><ContagionPanel base={import.meta.env.BASE_URL} network={netId}
              networkLabel={netIndex?.networks.find((n) => n.id === netId)?.label ?? netId}
              networks={(netIndex?.networks ?? []).filter((n) => (CONTAGION_NETWORKS as readonly string[]).includes(n.id)).map((n) => ({ id: n.id, label: n.label }))}
              setNetwork={(id) => { if (id === 'trade') setNetKey('trade'); else { setNetKey('commodity'); setNetCommodity(id.replace('commodity_', '')) } }}
              nameOf={(c) => shortName(netNameOf(c))} countries={countries} origins={ctgOrigins} setOrigins={setCtgOrigins} type={ctgType} setType={setCtgType}
              cp={ctgCp} setCp={setCtgCp} alpha={ctgAlpha} setAlpha={setCtgAlpha} model={ctgModel} setModel={setCtgModel}
              chokepoints={(chokeFile?.chokepoints ?? []).map((c) => ({ id: c.id, name: c.name }))}
              methodologyUrl={`${REPO}/blob/main/METHODOLOGY.md#20-contagion-a-stylized-exposure-model-not-a-forecast`}
              onView={(v, c) => { setCtgView(v); setCtgCaption(c) }} onOpenCountry={select} autoRun={ctgAutoRun} onAutoRunDone={() => setCtgAutoRun(false)} /></Suspense>
          )}
          {railPanel === 'networks' && !networksOn && (<p className="muted">Networks is off. <button type="button" className="link-btn small" onClick={() => { setNetworksOn(true); setEgo(null); setNetCommodity(commodityId) }}>Show networks</button></p>)}
          {railPanel === 'weights' && <WeightSliders embedded weights={weights} defaults={meta.default_weights} onChange={setWeights}
            labels={pillarLabels} onAbout={() => setShowAbout(true)} />}
          {railPanel === 'ranking' && <RankTable embedded riskiestFirst={rankRiskiest} countries={countries} scored={scored} selected={selected} onSelect={select} highlight={blocMembers} />}
          {railPanel === 'commodities' && <CommoditiesCard embedded profiles={profiles} commodityId={commodityId} setCommodityId={setCommodityId} doc={commodityDoc}
            nameOf={(c) => shortName(byIso.get(c)?.name ?? ds.trade?.partner_names[c] ?? nameOf(c))} isCountry={(c) => byIso.has(c)} onSelect={select}
            onOpen={() => setWantProfiles(true)} usStates={usStates && commodityId ? commodityStates(usStates, commodityId) : null} />}
          {railPanel === 'fx' && <Suspense fallback={<Loading what="currencies" panel />}><CurrenciesCard doc={fxDoc} failed={fxFailed} selected={selected} nameOf={(c) => shortName(byIso.get(c)?.name ?? nameOf(c))}
            isCountry={(c) => byIso.has(c)} onPick={(iso3, wide) => { select(iso3); if (wide) flyTo(iso3, 1.9) }} /></Suspense>}
          {railPanel === 'whatif' && <div className="seg whatif-switch" role="group" aria-label="What if: scenarios or replays">
            {(['scenarios', 'replays'] as const).map((t) => <button key={t} type="button" className={`seg-btn ${whatifTab === t ? 'on' : ''}`} aria-pressed={whatifTab === t} onClick={() => setWhatifTab(t)}>{t === 'scenarios' ? 'Scenarios' : 'Replays'}</button>)}
          </div>}
          {railPanel === 'whatif' && whatifTab === 'replays' && <Suspense fallback={<Loading what="replays" panel />}><ReplaysCard doc={replaysDoc} failed={replaysFailed} activeId={replayId} onOpen={openReplay} onClose={closeReplay} /></Suspense>}
          {railPanel === 'whatif' && whatifTab === 'scenarios' && <DisruptionCard embedded scenario={scenario} setScenario={setScenario} chokepoints={(chokeFile?.chokepoints ?? []).map((c) => ({ id: c.id, name: c.name }))}
            exposure={exposureFile} coverage={coverage} coverageFailed={coverageFailed} routes={routesFile as RoutesWithBypasses | null} netImpact={netImpact} nameOf={(c) => shortName(byIso.get(c)?.name ?? netNameOf(c))}
            countries={countries} onSelect={select} onOpen={() => setWantDisruption(true)} />}
        </div>
      )}

      <div className={`context-col ${railPanel ? 'with-panel' : ''} ${railPanel === 'fx' || railPanel === 'ranking' ? 'wide-panel' : ''}`}>
        <p className="caption" role="status" aria-live="polite">{caption}</p>
        {!starterHidden && !selected && !pill && !railPanel && !welcomeOpen && !demoOn && <StarterCards onDismiss={hideStarters} onRun={runStarter} />}
        {headline && !networksOn && (
          <section className="headline" aria-label="Scenario results">
            <div className="headline-title">{headline.title}</div>
            {headline.note && <p className="small" role="status">{headline.note}</p>}
            <ol>{headline.rows.map((r) => (
              <li key={r.iso3}><button type="button" className="link-btn row-link" onClick={() => select(r.iso3)}>{r.name}</button>
                <span className="headline-val">{r.pct}</span><span className="muted">{r.usd}</span></li>))}</ol>
            {headline.missing > 0 && <div className="muted small headline-ne">{headline.missing} countries are not estimated (hatched on the map), so they are not ranked.</div>}
            <button type="button" className="link-btn small" onClick={() => setRailPanel('whatif')}>See all</button>
            <span className="muted small"> · exposure estimate, not a forecast</span>
          </section>
        )}
      </div>

      {!networksOn && (() => {
        // the legend block (bottom left): the full legend is always shown, with a plain label under it naming the coloring
        const title = disruptShares && disruptMode ? (disruptMode === 'maritime' ? 'Trade exposed to the disruption' : 'Trade lost in the scenario')
          : commodityId ? `${commodityDoc?.label ?? 'Commodity'}: share of world production`
          : bloc ? `${bloc.name} members` // an alliance highlight colors the map
          : relationsOn && relView && stripes && selectedCountry ? `Relations of ${shortName(selectedCountry.name)}`
          : inFocus && usActive ? `${usStates!.measures.find((m) => m.id === stateMeasure)?.label ?? 'State data'} (US states)`
          : inFocus && hasDensity && effectiveMode === 'density' && admin1 ? 'Population density'
          : measure.label
        const extras = [showConflict && ds.conflict ? 'Conflict events' : null, showMaritime ? 'Chokepoints & routes' : null,
          showEnergy && selected ? 'Energy sites' : null].filter((x): x is string => !!x)
        return (
          <div className={`legend-chip ${railPanel ? 'with-panel' : ''} ${railPanel === 'fx' || railPanel === 'ranking' ? 'wide-panel' : ''}`} role="group" aria-label={`Map legend: ${title}`}>
            <div className="chip-body">{legendCard}</div>
            {/* B4 (final check): the legend card already names the measure, so this row only lists the extra layers that are on */}
            {extras.length > 0 && (
              <div className="chip-head" aria-label="Layers on">
                <span className="chip-title">Layers</span>
                {extras.map((x) => <span key={x} className="chip-tag">{x}</span>)}
              </div>
            )}
          </div>
        )
      })()}

      {territory && <TerritoryCard onClose={() => setTerritory(null)} />}
      {chokeId && chokeFile && !territory && (() => {
        const c = chokeFile.chokepoints.find((x) => x.id === chokeId)
        return c ? <Suspense fallback={<Loading what="chokepoint" panel />}><ChokepointCard c={c} coverage={coverage} coverageFailed={coverageFailed} nameOf={(i) => shortName(byIso.get(i)?.name ?? i)} onSelectCountry={select} onClose={() => setChokeId(null)} /></Suspense> : null
      })()}
      {stateId && usStates && !territory && (
        <Suspense fallback={<Loading what="state data" panel />}><StatePanel file={usStates} id={stateId} onClose={() => setStateId(null)} /></Suspense>
      )}
      {selectedCountryountry && !territory && !chokeId && !stateId && (
        <FxContext.Provider value={fxDoc}><CountryPanel country={selectedCountryountry} countries={countries} meta={meta} scored={scored.get(selectedCountryountry.iso3)}
          relations={ds.relations} alliances={ds.alliances} treaties={ds.treaties} trade={ds.trade ?? null} commodities={profiles} network={networksOn ? netDoc : undefined} removedNodes={scenario.nodes} onToggleRemove={networksOn ? toggleRemove : undefined} onSelectCountry={select} nameOf={nameOf} ready={!transitioning}
          tab={tab} setTab={setTab} onCompare={(other) => { window.location.hash = compareHash(selectedCountryountry.iso3, other) }} onClose={closeCountry} /></FxContext.Provider>
      )}

      {<PersonaDock onPick={runPersona} active={matchPersona({ measure: measureId, bloc: blocId, com: commodityId, net: networksOn ? netKey : '', panel: railPanel ?? '',
        layers: [...(showConflict ? ['conflict'] : []), ...(showEnergy ? ['energy'] : []), ...(showMaritime ? ['maritime'] : [])] })} />}

      <footer className="footer">
        Risk data built <b>{meta.generated_at}</b>
        {fxDoc && <> · Currencies as of <b>{fxDoc.as_of}</b></>}
        {staleCount.stale > 0 && <> · <a href="#/sources" className="stale-link" title={`Values whose latest year is more than ${meta.stale_after_years} years old; shown as stale, never filled in. Per-indicator counts on the Sources page.`}>{staleCount.stale.toLocaleString('en-US')} of {staleCount.total.toLocaleString('en-US')} values stale</a></>}
        {fxStaleCount.stale > 0 && <> · <a href="#/sources/fx_ecb" className="stale-link" title={`Currency data older than its limit (rates 7 days, REER 3 months, COFER 2 quarters): ${fxStaleCount.which.join(', ')}. Shown as stale, never filled in.`}>{fxStaleCount.stale} of {fxStaleCount.total} currency datasets stale</a></>} ·{' '}
        <a href="#/sources">Sources</a> ·{' '}
        <a href="#/how">How it works</a> ·{' '}
        <a href={`${REPO}/blob/main/METHODOLOGY.md`} target="_blank" rel="noreferrer">Methodology</a> ·{' '}
        <a href={`${REPO}/blob/main/VALIDATION.md`} target="_blank" rel="noreferrer">Validation</a> ·{' '}
        <a href={REPO} target="_blank" rel="noreferrer">GitHub</a> ·{' '}
        <button type="button" className="footer-btn" onClick={() => { clearMode(); closeCountry(); setRailPanel(null); setStarterHidden(false); setStarterDismissed(false, typeof localStorage === 'undefined' ? null : localStorage) }}>Start here</button>
      </footer>
      {welcomeOpen && !demoOn && <WelcomeCard onStart={startDemo} onClose={closeWelcome} />}
      {demoOn && <DemoBox step={demoStep} onBack={() => goStep(demoStep - 1)} onNext={() => goStep(demoStep + 1)} onExit={() => endDemo('restore')} onStay={() => endDemo('stay')} />}

      {showAbout && <AboutScore meta={meta} onClose={() => setShowAbout(false)} />}
    </div>
  )
}
