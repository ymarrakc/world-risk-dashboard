import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Globe, { type GlobeMethods } from 'react-globe.gl'
import { MeshPhongMaterial, type Object3D } from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import type { StripeBatch } from '../stripesGeo'
import { SURFACE } from '../colors'
import { declutterBoxes, type MarkerDatum } from '../labels'
import { escapeHtml } from '../format'
import { reducedMotion } from '../motion'
import { startGate } from '../startGate'
import { polygonTransitionMs } from '../transition'
import { makeClickGate } from '../focusMode'
import type { OverlayPath } from '../hatch'
import type { GeoFeature, RegionFeature, SmallState } from '../types'

export type { MarkerDatum }

export interface PointDatum {
  kind: 'state' | 'conflict'
  lat: number; lng: number
  iso3: string
  color: string
  radius: number
  altitude: number
  label: string
}

/** Default fly-to altitude was 1.7; the focus view comes ~40% closer. */
export const FOCUS_ALTITUDE = 1.02
export const FLY_MS = 1100
/** Above this camera altitude labels are hidden (world view). */
export const LABEL_MAX_ALTITUDE = 1.4
interface RegionDatum { __region: true; iso3: string; idx: number; f: RegionFeature }
type PolyDatum = GeoFeature | RegionDatum
const isRegion = (d: object): d is RegionDatum => '__region' in d
const NO_MARKERS: MarkerDatum[] = []
const NO_PATHS: OverlayPath[] = []
const NO_STRIPES: StripeBatch[] = []
/** relation stripes float just above the (flat) country shapes in the Relations view */
export const STRIPE_ALT = 0.02
const STRIPE_WIDTH_PX = 1.6

interface Props {
  features: GeoFeature[]
  /** sub-national regions of the selected country: drawn instead of its country shape */
  focusRegions: { iso3: string; features: RegionFeature[] } | null
  /** keep this country's own shape under its fading-in regions (no dark flash) */
  underlay: string | null
  /** true while the camera flies / layers swap: labels and tooltips are hidden */
  transitioning: boolean
  onFlyEnd?: (key: number) => void
  /** disputed-areas overlay: hatch strokes + dashed closed outlines (empty when the layer is off) */
  overlayPaths?: OverlayPath[]
  /** a trade route was clicked (stylized shipping routes layer) */
  onRouteClick?: (id: string) => void
  /** a sub-national region was clicked (US states open the state panel) */
  onRegionClick?: (f: RegionFeature, iso3: string) => void
  /** the pointer is over a trade route (its wide invisible hit area), or left it */
  onRouteHover?: (id: string | null) => void
  /** Stage 1.4 relation stripes, batched by color (null = none) */
  stripes?: StripeBatch[] | null
  regionColorOf: (f: RegionFeature, idx: number) => string
  regionLabelOf: (f: RegionFeature, iso3: string) => string
  markers: MarkerDatum[]
  smallStates: SmallState[]
  colorOf: (iso3: string, unMember: boolean) => string
  altitudeOf: (iso3: string, unMember: boolean) => number
  labelOf: (iso3: string, name: string, unMember: boolean) => string
  extraPoints: PointDatum[]
  /** camera altitude after each zoom/rotate (the app switches to the relations view when zoomed out) */
  onAltitude?: (altitude: number, pov?: { lat: number; lng: number; altitude: number }) => void
  /** double-click anywhere on the globe (exits focus mode; never selects) */
  onDoubleClick?: () => void
  onHover: (iso3: string | null) => void
  onSelect: (iso3: string) => void
  focus: { lat: number; lng: number; key: number; altitude?: number } | null
  autoRotate: boolean
  onUserInteract: () => void
  /** the user stopped dragging / zooming the globe */
  onUserInteractEnd?: () => void
  offsetX: number
}

function GlobeView(props: Props) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [ready, setReady] = useState(false)
  const [hoverRegion, setHoverRegion] = useState<number | null>(null)
  const [zoomedOut, setZoomedOut] = useState(false)
  // single clicks wait briefly so a double-click (exit focus) never changes the country
  const selectRef = useRef(props.onSelect)
  selectRef.current = props.onSelect
  const gate = useMemo(() => makeClickGate<string>((iso) => selectRef.current(iso)), [])
  const { onUserInteract } = props

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    // Measure the container (not window.innerHeight at startup): re-measure on observer
    // callbacks, window resizes and the next frames, so the canvas always fills the view.
    const measure = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }))
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    const t = [requestAnimationFrame(measure), window.setTimeout(measure, 300), window.setTimeout(measure, 1200)]
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); cancelAnimationFrame(t[0]); clearTimeout(t[1]); clearTimeout(t[2]) }
  }, [])

  // auto-rotate + stop on user drag
  useEffect(() => {
    const g = globeRef.current
    if (!g) return
    const c = g.controls()
    c.autoRotate = props.autoRotate
    c.autoRotateSpeed = 0.35
    c.enableDamping = true
  }, [props.autoRotate])

  const start = (g: GlobeMethods) => {
    const c = g.controls()
    c.autoRotate = props.autoRotate
    c.autoRotateSpeed = 0.35
    c.minDistance = 130
    c.maxDistance = 600
    c.addEventListener('start', onUserInteract)
    c.addEventListener('end', () => props.onUserInteractEnd?.())
    if (!props.focus) g.pointOfView({ lat: 20, lng: 10, altitude: 2.4 }, 0)
    setReady(true)
  }
  // The globe can report ready before React has attached globeRef, and it reports only once: start when both have happened.
  const startRef = useRef(start)
  startRef.current = start
  const [startOnce] = useState(() => startGate<GlobeMethods>((g) => startRef.current(g)))
  const onReady = () => startOnce.onReady(globeRef.current)
  useEffect(() => { startOnce.onMount(globeRef.current) }, [startOnce])

  // click-to-fly
  useEffect(() => {
    if (ready && props.focus && globeRef.current) {
      const fly = reducedMotion() ? 0 : FLY_MS // no camera flight when the OS asks for reduced motion
      globeRef.current.pointOfView({ lat: props.focus.lat, lng: props.focus.lng, altitude: props.focus.altitude ?? FOCUS_ALTITUDE }, fly)
      const key = props.focus.key
      const t = window.setTimeout(() => props.onFlyEnd?.(key), fly + 30)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focus, ready])

  // ---- relation stripes: one fat-line object per color (a single draw call each), never hoverable ----
  const stripeMats = useRef(new Set<LineMaterial>())
  const stripeObject = useCallback((d: object): Object3D => {
    const b = d as StripeBatch
    const g = globeRef.current
    const pos = new Float32Array((b.segs.length / 2) * 3)
    for (let i = 0, j = 0; i < b.segs.length; i += 2, j += 3) {
      const c = g ? g.getCoords(b.segs[i + 1], b.segs[i], STRIPE_ALT) : { x: 0, y: 0, z: 0 }
      pos[j] = c.x; pos[j + 1] = c.y; pos[j + 2] = c.z
    }
    const geom = new LineSegmentsGeometry()
    geom.setPositions(pos)
    const mat = new LineMaterial({ color: b.color, linewidth: STRIPE_WIDTH_PX, transparent: true, opacity: 0.95, depthWrite: false })
    mat.resolution.set(size.w, size.h)
    stripeMats.current.add(mat)
    const obj = new LineSegments2(geom, mat)
    obj.raycast = () => {} // stripes never take the hover from the country underneath
    obj.userData.dispose = () => { geom.dispose(); mat.dispose(); stripeMats.current.delete(mat) }
    return obj
  }, [size.w, size.h])
  useEffect(() => { stripeMats.current.forEach((m) => m.resolution.set(size.w, size.h)) }, [size.w, size.h])
  const stripeData = props.stripes ?? NO_STRIPES
  const prevStripes = useRef<Object3D[]>([])
  useEffect(() => {
    // free the previous batches' GPU buffers once the new ones are in
    const scene = globeRef.current?.scene()
    const live = new Set<Object3D>()
    scene?.traverse((o) => { if (o instanceof LineSegments2) live.add(o) })
    prevStripes.current.forEach((o) => { if (!live.has(o)) (o.userData.dispose as (() => void) | undefined)?.() })
    prevStripes.current = [...live]
  }, [stripeData])

  const globeMaterial = useMemo(
    () => new MeshPhongMaterial({ color: '#0f1a2b', emissive: '#060b14', shininess: 4 }),
    [],
  )

  const points = useMemo<PointDatum[]>(
    () => [
      ...props.smallStates.map((s) => ({
        kind: 'state' as const, lat: s.lat, lng: s.lng, iso3: s.iso3,
        color: props.colorOf(s.iso3, true), radius: 0.45,
        altitude: props.altitudeOf(s.iso3, true) + 0.005, label: props.labelOf(s.iso3, s.name, true),
      })),
      ...props.extraPoints,
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.smallStates, props.colorOf, props.altitudeOf, props.labelOf, props.extraPoints],
  )

  const polygons = useMemo<PolyDatum[]>(() => {
    const fr = props.focusRegions
    if (!fr || fr.features.length === 0) return props.features
    return [
      ...props.features.filter((f) => f.properties.iso3 !== fr.iso3 || props.underlay === fr.iso3),
      ...fr.features.map((f, idx) => ({ __region: true as const, iso3: fr.iso3, idx, f })),
    ]
  }, [props.features, props.focusRegions, props.underlay])
  // remember when the polygon SET changed, to switch transitions off for that swap
  const polysRef = useRef(polygons)
  const changedAt = useRef(0)
  if (polysRef.current !== polygons) { polysRef.current = polygons; changedAt.current = performance.now() }
  const transitionMs = polygonTransitionMs(changedAt.current, performance.now())
  const showLabels = !props.transitioning && !zoomedOut
  const markers = showLabels ? props.markers : NO_MARKERS

  // ---- labels: one DOM element per marker; screen-space decluttering on every camera move ----
  const markerEls = useRef(new Map<MarkerDatum, HTMLElement>())
  const markerEl = (d: object) => {
    const m = d as MarkerDatum
    const el = document.createElement('div')
    el.className = `marker ${m.kind}${m.capital ? ' capital' : ''}`
    el.innerHTML = m.kind === 'city' ? `<i></i><span></span>` : '<span></span>'
    el.querySelector('span')!.textContent = m.name
    markerEls.current.set(m, el)
    return el
  }
  const declutterRaf = useRef(0)
  const declutter = useCallback(() => {
    cancelAnimationFrame(declutterRaf.current)
    declutterRaf.current = requestAnimationFrame(() => {
      const g = globeRef.current
      if (!g) return
      // labels never sit under the UI: the sidebar cards, the open panels, the top bar and the footer block them
      const host = wrapRef.current?.getBoundingClientRect()
      const blockers = host ? [...document.querySelectorAll('.rail, .sidebar > *, aside.panel, .topbar, .footer, .legend')]
        .map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ x0: r.left - host.left, y0: r.top - host.top, x1: r.right - host.left, y1: r.bottom - host.top })) : []
      const boxes = declutterBoxes(markers, (m) => g.getScreenCoords(m.lat, m.lng, 0.03), blockers)
      markers.forEach((m, i) => markerEls.current.get(m)?.classList.toggle('crowded', !boxes[i]))
    })
  }, [markers])
  useEffect(() => {
    const t = window.setTimeout(declutter, 50)
    const t2 = window.setInterval(declutter, 1000) // panels open and close without moving the camera: re-check labels
    window.addEventListener('resize', declutter)
    return () => { clearTimeout(t); clearInterval(t2); window.removeEventListener('resize', declutter) }
  }, [declutter, props.offsetX, props.focusRegions])

  return (
    <div className="globe-wrap" ref={wrapRef} onDoubleClick={() => { gate.dblclick(); props.onDoubleClick?.() }}>
      <Globe
        ref={globeRef}
        width={size.w}
        height={size.h}
        backgroundColor={SURFACE}
        globeOffset={[props.offsetX, 10]}
        globeMaterial={globeMaterial}
        showAtmosphere
        atmosphereColor="#3d7cc9"
        atmosphereAltitude={0.16}
        showGraticules
        onGlobeReady={onReady}
        polygonsData={polygons}
        polygonGeoJsonGeometry={(d: object) => (isRegion(d) ? d.f.geometry : (d as GeoFeature).geometry) as never}
        polygonCapColor={(d: object) => {
          if (isRegion(d)) return props.regionColorOf(d.f, d.idx)
          const p = (d as GeoFeature).properties
          return props.colorOf(p.iso3, p.un_member)
        }}
        polygonSideColor={() => 'rgba(8, 12, 20, 0.55)'}
        polygonStrokeColor={(d: object) => (isRegion(d) ? 'rgba(11, 15, 23, 0.85)' : 'rgba(11, 15, 23, 0.9)')}
        polygonAltitude={(d: object) => {
          if (isRegion(d)) return d.idx === hoverRegion ? 0.032 : 0.02
          const p = (d as GeoFeature).properties
          if (p.iso3 === props.underlay) return 0.008 // under its own regions while they fade in
          return props.altitudeOf(p.iso3, p.un_member)
        }}
        polygonsTransitionDuration={transitionMs}
        polygonLabel={(d: object) => {
          if (props.transitioning) return ''
          if (isRegion(d)) return props.regionLabelOf(d.f, d.iso3)
          const p = (d as GeoFeature).properties
          return props.labelOf(p.iso3, p.name, p.un_member)
        }}
        onPolygonHover={(d: object | null) => {
          setHoverRegion(d && isRegion(d) ? d.idx : null)
          props.onHover(d ? (isRegion(d) ? d.iso3 : (d as GeoFeature).properties.iso3) : null)
        }}
        onPolygonClick={(d: object) => {
          if (isRegion(d)) { props.onRegionClick?.(d.f, d.iso3); return }
          const p = (d as GeoFeature).properties
          if (p.un_member || p.iso3 === 'ESH') gate.click(p.iso3)
        }}
        pathsData={props.overlayPaths ?? NO_PATHS}
        pathPoints="points"
        pathPointLat={(p: number[]) => p[0]}
        pathPointLng={(p: number[]) => p[1]}
        pathPointAlt={(p: number[]) => p[2]}
        pathColor={(d: object) => {
          // Stage 1.1: subtle light-grey dotted hatching + thin dashed outline; dimmed on greyed-out countries
          const p = d as OverlayPath
          // trade routes: purple (#A78BFA), subtle; brighter when highlighted, faint when another route is
          if (p.kind === 'route') {
            if (p.layer === 'hit') return 'rgba(0,0,0,0)' // invisible, only catches the pointer
            if (p.layer === 'halo') return `rgba(8,12,22,${p.dim ? 0.4 : 0.85})`
            // disruption scenario: routes through a disrupted chokepoint in red, drawn alternatives in green
            if (p.tone === 'affected') return p.highlight ? '#FCA5A5' : p.dim ? 'rgba(248,113,113,0.4)' : '#F87171'
            if (p.tone === 'alt') return p.highlight ? '#6EE7B7' : p.dim ? 'rgba(52,211,153,0.4)' : '#34D399'
            return p.highlight ? '#D6BCFF' : p.dim ? 'rgba(179,136,255,0.35)' : '#B388FF' // #B388FF; brighter when highlighted
          }
          if (p.group === 'thin') return 'rgba(11,15,23,0.55)' // thin data (provisional score): a dark hatch, unlike the light disputed-area hatch
          const a = (p.kind === 'outline' ? 0.7 : 0.5) * (p.dim ? 0.3 : 1)
          return `rgba(214,218,226,${a})`
        }}
        pathStroke={(d: object) => { const p = d as OverlayPath; // fat lines: route widths are screen pixels
          if (p.kind === 'route') return p.layer === 'hit' ? 14 : p.layer === 'halo' ? (p.highlight ? 7 : 5) : p.highlight ? 4 : p.dim ? 2 : 2.6
          return p.kind === 'outline' ? 0.3 : 0.22 }}
        pathDashLength={(d: object) => { const p = d as OverlayPath; return p.kind === 'route' ? (p.seasonal && p.layer !== 'hit' ? 0.012 : 1) : p.kind === 'outline' ? 0.012 : 0.07 }}
        pathDashGap={(d: object) => { const p = d as OverlayPath; return p.kind === 'route' ? (p.seasonal && p.layer !== 'hit' ? 0.008 : 0) : p.kind === 'outline' ? 0.01 : 0.07 }}
        pathLabel={(d: object) => {
          const p = d as OverlayPath
          if (props.transitioning) return ''
          if (p.lines) return `<div class="tip">${p.lines.map((l, i) => (i ? `<div class="tip-muted">${escapeHtml(l)}</div>` : `<b>${escapeHtml(l)}</b>`)).join('')}</div>`
          return p.label ? `<div class="tip">${escapeHtml(p.label)}</div>` : ''
        }}
        onPathHover={(d: object | null) => { const p = d as OverlayPath | null; props.onRouteHover?.(p && p.kind === 'route' && p.routeId ? p.routeId : null) }}
        onPathClick={(d: object) => { const p = d as OverlayPath; if (p.kind === 'route' && p.routeId) props.onRouteClick?.(p.routeId) }}
        pathTransitionDuration={0}
        customLayerData={stripeData}
        customThreeObject={stripeObject}
        htmlElementsData={markers}
        htmlLat="lat"
        htmlLng="lng"
        htmlAltitude={(d: object) => ((d as MarkerDatum).kind === 'city' ? 0.034 : 0.03)}
        htmlElement={markerEl}
        htmlTransitionDuration={0}
        onZoom={(pov: { altitude: number }) => {
          const out = pov.altitude > LABEL_MAX_ALTITUDE
          if (out !== zoomedOut) setZoomedOut(out)
          declutter(); props.onAltitude?.(pov.altitude, pov as { lat: number; lng: number; altitude: number })
        }}
        pointsData={points}
        pointLat="lat"
        pointLng="lng"
        pointColor="color"
        pointRadius="radius"
        pointAltitude="altitude"
        pointResolution={10}
        pointsMerge={false}
        pointLabel={(d: object) => (props.transitioning ? '' : (d as PointDatum).label)}
        pointsTransitionDuration={0}
        onPointHover={(d: object | null) => props.onHover(d ? (d as PointDatum).iso3 : null)}
        onPointClick={(d: object) => gate.click((d as PointDatum).iso3)}
      />
    </div>
  )
}

export default memo(GlobeView)
