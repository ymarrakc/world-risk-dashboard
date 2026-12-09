import type {
  Admin1File, AlliancesFile, ConflictFile, Country, Dataset, GeoFeature, Meta, RelationsFile, SmallState, TreatiesFile, DisputedFile, TradePartnersFile,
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
  const [meta, countries, geo, small, relations, conflict, alliances, treaties, disputed, trade] = await Promise.all([
    getJson<Meta>('meta.json'),
    getJson<{ countries: Country[] }>('countries.json'),
    getJson<{ type: 'FeatureCollection'; features: GeoFeature[] }>('countries.geojson'),
    getJson<{ points: SmallState[] }>('small_states.json'),
    getOptional<RelationsFile>('relations.json'),
    getOptional<ConflictFile>('conflict_events.json'),
    getOptional<AlliancesFile>('alliances.json'),
    getOptional<TreatiesFile>('treaties.json'),
    getOptional<DisputedFile>('disputed.json'),
    getOptional<TradePartnersFile>('trade_partners.json'),
  ])
  return { meta, countries: countries.countries, geo, smallStates: small.points, relations, conflict, alliances, treaties, disputed, trade }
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

/** Fly-to altitude for focus mode: tighter than before (final iteration): 0.8 for the largest
 *  countries, down to 0.32 for small ones. */
export function focusAltitude(span: number): number {
  return Math.min(0.8, Math.max(0.32, span / 48))
}

export function buildAnchors(ds: Pick<Dataset, 'geo' | 'smallStates'>): Map<string, { lat: number; lng: number; span: number }> {
  const m = new Map<string, { lat: number; lng: number; span: number }>()
  for (const f of ds.geo.features) m.set(f.properties.iso3, anchorOf(f))
  for (const p of ds.smallStates) m.set(p.iso3, { lat: p.lat, lng: p.lng, span: 0 })
  return m
}

// ---------- focus view: per-country regions, loaded off the main thread ----------
/** Cache of per-country loads. Each entry resolves to the parsed file, or null if it is missing. */
export class Admin1Loader {
  private cache = new Map<string, Promise<Admin1File | null>>()
  private worker: Worker | null = null
  private seq = 0
  private waiting = new Map<number, (d: Admin1File | null) => void>()

  constructor(private url: (iso3: string) => string, useWorker = typeof Worker !== 'undefined') {
    if (useWorker) {
      try {
        this.worker = new Worker(new URL('./admin1.worker.ts', import.meta.url), { type: 'module' })
        this.worker.onmessage = (e: MessageEvent) => {
          const { id, data } = e.data as { id: number; data?: Admin1File }
          this.waiting.get(id)?.(data ?? null)
          this.waiting.delete(id)
        }
      } catch { this.worker = null }
    }
  }

  /** Load once per country (cached). Pass an AbortSignal to cancel a stale load. */
  load(iso3: string, signal?: AbortSignal): Promise<Admin1File | null> {
    const hit = this.cache.get(iso3)
    if (hit) return hit
    let p: Promise<Admin1File | null>
    if (this.worker) {
      const id = ++this.seq
      p = new Promise((resolve) => {
        this.waiting.set(id, resolve)
        signal?.addEventListener('abort', () => {
          this.worker!.postMessage({ cancel: id }); this.waiting.delete(id); this.cache.delete(iso3); resolve(null)
        })
        this.worker!.postMessage({ id, url: this.url(iso3) })
      })
    } else {
      p = fetch(this.url(iso3), { signal }).then((r) => (r.ok ? r.json() : null)).catch(() => { this.cache.delete(iso3); return null })
    }
    this.cache.set(iso3, p)
    return p
  }

  has(iso3: string): boolean { return this.cache.has(iso3) }
}

let loader: Admin1Loader | null = null
export function admin1Loader(): Admin1Loader {
  if (!loader) loader = new Admin1Loader((iso) => `${base()}admin1/${iso}.json`)
  return loader
}

/** Kept for callers that just want the file (tests, prefetch). */
export function loadAdmin1(iso3: string, signal?: AbortSignal): Promise<Admin1File | null> {
  return admin1Loader().load(iso3, signal)
}
