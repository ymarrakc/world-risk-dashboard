import type {
  Admin1File, AlliancesFile, ConflictFile, Country, Dataset, GeoFeature, Meta, RelationsFile, SmallState,
} from './types'

const base = () => `${import.meta.env.BASE_URL}data/`

async function getJson<T>(name: string): Promise<T> {
  const res = await fetch(base() + name)
  if (!res.ok) throw new Error(`Could not load ${name}: HTTP ${res.status}`)
  return (await res.json()) as T
}

async function getOptional<T>(name: string): Promise<T | null> {
  try {
    return await getJson<T>(name)
  } catch {
    return null
  }
}

export async function loadDataset(): Promise<Dataset> {
  const [meta, countries, geo, small, relations, conflict, alliances] = await Promise.all([
    getJson<Meta>('meta.json'),
    getJson<{ countries: Country[] }>('countries.json'),
    getJson<{ type: 'FeatureCollection'; features: GeoFeature[] }>('countries.geojson'),
    getJson<{ points: SmallState[] }>('small_states.json'),
    getOptional<RelationsFile>('relations.json'),
    getOptional<ConflictFile>('conflict_events.json'),
    getOptional<AlliancesFile>('alliances.json'),
  ])
  return { meta, countries: countries.countries, geo, smallStates: small.points, relations, conflict, alliances }
}

// ---------- geometry helpers ----------

type Ring = number[][]

function ringsOf(f: GeoFeature): Ring[] {
  const g = f.geometry
  if (g.type === 'Polygon') return [(g.coordinates as number[][][])[0]]
  return (g.coordinates as number[][][][]).map((poly) => poly[0])
}

function ringArea(r: Ring): number {
  let a = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1])
  return Math.abs(a / 2)
}

/** Center of the country's largest polygon (bounding-box center, antimeridian-safe).
 *  Used for camera fly-to and as the anchor of relation arcs. */
export function anchorOf(f: GeoFeature): { lat: number; lng: number; span: number } {
  const ring = ringsOf(f).reduce((best, r) => (ringArea(r) > ringArea(best) ? r : best))
  const lng0 = ring[0][0]
  let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity
  for (const [lngRaw, lat] of ring) {
    let lng = lngRaw
    if (lng - lng0 > 180) lng -= 360
    if (lng - lng0 < -180) lng += 360
    minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng)
    minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat)
  }
  let lng = (minLng + maxLng) / 2
  if (lng > 180) lng -= 360
  if (lng < -180) lng += 360
  const lat = (minLat + maxLat) / 2
  // angular extent of the main landmass (degrees), used to pick the focus zoom
  const span = Math.max(maxLat - minLat, (maxLng - minLng) * Math.cos((lat * Math.PI) / 180))
  return { lat, lng, span }
}

/** Fly-to altitude for the focus view: 1.02 (≈40% closer than the old 1.7) for large countries,
 *  closer for small ones so their regions and labels are readable. */
export function focusAltitude(span: number): number {
  return Math.min(1.02, Math.max(0.4, span / 38))
}

export function buildAnchors(ds: Pick<Dataset, 'geo' | 'smallStates'>): Map<string, { lat: number; lng: number; span: number }> {
  const m = new Map<string, { lat: number; lng: number; span: number }>()
  for (const f of ds.geo.features) m.set(f.properties.iso3, anchorOf(f))
  for (const p of ds.smallStates) m.set(p.iso3, { lat: p.lat, lng: p.lng, span: 0 })
  return m
}

// ---------- Phase 3: lazy per-country regions ----------
const admin1Cache = new Map<string, Promise<Admin1File | null>>()

/** Load data/admin1/{ISO3}.json once per country; null if missing (the view falls back to the country shape). */
export function loadAdmin1(iso3: string): Promise<Admin1File | null> {
  if (!admin1Cache.has(iso3)) admin1Cache.set(iso3, getOptional<Admin1File>(`admin1/${iso3}.json`))
  return admin1Cache.get(iso3)!
}
