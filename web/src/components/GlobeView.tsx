import { useEffect, useMemo, useRef, useState } from 'react'
import Globe, { type GlobeMethods } from 'react-globe.gl'
import { MeshPhongMaterial } from 'three'
import { SURFACE } from '../colors'
import type { GeoFeature, SmallState } from '../types'

export interface ArcDatum {
  startLat: number; startLng: number; endLat: number; endLng: number
  color: string; label: string; imposed: boolean
}

export interface RingDatum {
  lat: number; lng: number; color: string
}

export interface PointDatum {
  kind: 'state' | 'conflict'
  lat: number; lng: number
  iso3: string
  color: string
  radius: number
  altitude: number
  label: string
}

interface Props {
  features: GeoFeature[]
  smallStates: SmallState[]
  colorOf: (iso3: string, unMember: boolean) => string
  altitudeOf: (iso3: string, unMember: boolean) => number
  labelOf: (iso3: string, name: string, unMember: boolean) => string
  extraPoints: PointDatum[]
  arcs: ArcDatum[]
  rings: RingDatum[]
  onHover: (iso3: string | null) => void
  onSelect: (iso3: string) => void
  focus: { lat: number; lng: number; key: number } | null
  autoRotate: boolean
  onUserInteract: () => void
  offsetX: number
}

export default function GlobeView(props: Props) {
  const globeRef = useRef<GlobeMethods | undefined>(undefined)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [ready, setReady] = useState(false)
  const { onUserInteract } = props

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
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

  const onReady = () => {
    const g = globeRef.current
    if (!g) return
    const c = g.controls()
    c.autoRotate = props.autoRotate
    c.autoRotateSpeed = 0.35
    c.minDistance = 130
    c.maxDistance = 600
    c.addEventListener('start', onUserInteract)
    if (!props.focus) g.pointOfView({ lat: 20, lng: 10, altitude: 2.4 }, 0)
    setReady(true)
  }

  // click-to-fly
  useEffect(() => {
    if (ready && props.focus && globeRef.current) {
      globeRef.current.pointOfView({ lat: props.focus.lat, lng: props.focus.lng, altitude: 1.7 }, 1100)
    }
  }, [props.focus, ready])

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

  return (
    <div className="globe-wrap" ref={wrapRef}>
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
        polygonsData={props.features}
        polygonGeoJsonGeometry={(d: object) => (d as GeoFeature).geometry as never}
        polygonCapColor={(d: object) => {
          const p = (d as GeoFeature).properties
          return props.colorOf(p.iso3, p.un_member)
        }}
        polygonSideColor={() => 'rgba(8, 12, 20, 0.55)'}
        polygonStrokeColor={() => 'rgba(11, 15, 23, 0.9)'}
        polygonAltitude={(d: object) => {
          const p = (d as GeoFeature).properties
          return props.altitudeOf(p.iso3, p.un_member)
        }}
        polygonsTransitionDuration={350}
        polygonLabel={(d: object) => {
          const p = (d as GeoFeature).properties
          return props.labelOf(p.iso3, p.name, p.un_member)
        }}
        onPolygonHover={(d: object | null) => props.onHover(d ? (d as GeoFeature).properties.iso3 : null)}
        onPolygonClick={(d: object) => {
          const p = (d as GeoFeature).properties
          if (p.un_member) props.onSelect(p.iso3)
        }}
        pointsData={points}
        pointLat="lat"
        pointLng="lng"
        pointColor="color"
        pointRadius="radius"
        pointAltitude="altitude"
        pointResolution={10}
        pointsMerge={false}
        pointLabel="label"
        pointsTransitionDuration={0}
        onPointHover={(d: object | null) => props.onHover(d ? (d as PointDatum).iso3 : null)}
        onPointClick={(d: object) => props.onSelect((d as PointDatum).iso3)}
        arcsData={props.arcs}
        arcColor="color"
        arcStroke={0.55}
        arcDashLength={0.45}
        arcDashGap={0.15}
        arcDashAnimateTime={(d: object) => ((d as ArcDatum).imposed ? 1800 : 2600)}
        arcAltitudeAutoScale={0.45}
        arcLabel="label"
        arcsTransitionDuration={500}
        ringsData={props.rings}
        ringColor={(d: object) => (t: number) => {
          const hex = (d as RingDatum).color
          const a = Math.round((1 - t) * 255).toString(16).padStart(2, '0')
          return `${hex}${a}`
        }}
        ringMaxRadius={4}
        ringPropagationSpeed={2}
        ringRepeatPeriod={900}
      />
    </div>
  )
}
