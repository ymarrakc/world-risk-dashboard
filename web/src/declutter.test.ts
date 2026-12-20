// Step 1: declutter, Sources page, transition rules, loader.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { withAlpha } from './colors'
import { sourceRows } from './components/SourcesPage'
import { Admin1Loader } from './data'
import type { Meta } from './types'

const SRC = __dirname
const read = (f: string) => readFileSync(join(SRC, f), 'utf8')
const meta = JSON.parse(readFileSync(join(SRC, '..', 'public', 'data', 'meta.json'), 'utf8')) as Meta
const tsx = [...readdirSync(SRC).filter((f) => f.endsWith('.tsx')).map((f) => f),
  ...readdirSync(join(SRC, 'components')).map((f) => `components/${f}`)].filter((f) => !f.includes('.test.'))

describe('no arcs anywhere (except the opt-in Networks layer)', () => {
  // Changed for the Networks feature (2026-12-20): the brief asks for react-globe.gl arcs for network edges, so arcs
  // are allowed in exactly one place, fed only by the Networks layer and only while Networks is on. Rings and the old
  // "Relation arcs" toggle stay banned everywhere.
  it('no arc, ring or path layer and no arc toggle exist in the front end', () => {
    for (const f of tsx) {
      const s = read(f)
      for (const banned of ['ringsData', 'Relation arcs']) expect(s, `${f}: ${banned}`).not.toContain(banned)
      if (f !== 'components/GlobeView.tsx') for (const banned of ['arcsData', 'arcColor=']) expect(s, `${f}: ${banned}`).not.toContain(banned)
    }
    const globe = read('components/GlobeView.tsx')
    expect((globe.match(/arcsData=/g) ?? []).length).toBe(1)
    expect(globe).toContain('arcsData={props.netArcs ?? NO_ARCS}')
    expect(read('App.tsx')).toContain('netArcs={networksOn ? netArcs : undefined}') // off = no arcs at all
  })
})

describe('disputed-areas overlay', () => {
  it('hatch strokes lie inside the area and outlines are closed rings (nothing connects two places)', async () => {
    const { hatchSegments, inside, overlayPaths } = await import('./hatch')
    const sq: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]
    const segs = hatchSegments([sq], 0.5)
    expect(segs.length).toBeGreaterThan(5)
    for (const [a, b] of segs) expect(inside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [sq])).toBe(true)
    const d = JSON.parse(readFileSync(join(SRC, '..', 'public', 'data', 'disputed.json'), 'utf8'))
    const paths = overlayPaths(d.features)
    for (const p of paths.filter((x) => x.kind === 'outline')) expect(p.points[0]).toEqual(p.points[p.points.length - 1])
    for (const p of paths.filter((x) => x.kind === 'hatch')) expect(p.points).toHaveLength(2)
    expect(new Set(paths.map((p) => p.group))).toContain('Western Sahara')
  })

  it('Stage 1.1: always drawn, with no checkbox; strokes know which country they lie on (for focus dimming)', async () => {
    expect(read('App.tsx')).not.toMatch(/showDisputed/)
    expect(read('components/LayersMenu.tsx')).not.toMatch(/Disputed/)
    expect(read('App.tsx')).toContain('Disputed area, UN borders unchanged')
    const { overlayPaths } = await import('./hatch')
    const { countryLocator } = await import('./stripesGeo')
    const geo = JSON.parse(readFileSync(join(SRC, '..', 'public', 'data', 'countries.geojson'), 'utf8'))
    const d = JSON.parse(readFileSync(join(SRC, '..', 'public', 'data', 'disputed.json'), 'utf8'))
    const paths = overlayPaths(d.features, 0.016, countryLocator(geo.features))
    const owners = (g: string) => new Set(paths.filter((p) => p.group === g && p.kind === 'hatch').map((p) => p.owner))
    expect([...owners('Crimea')].filter(Boolean)).toHaveLength(1) // one base-map country (see VALIDATION: Crimea on the 110m base map)
    for (const o of owners('Kashmir region')) if (o) expect(['IND', 'PAK', 'CHN']).toContain(o)
    for (const p of paths) expect(p.label).toBeTruthy()
  })
})

describe('Sources page', () => {
  const rows = sourceRows(meta)
  const ids = new Set(rows.map((r) => r.id))

  it('every indicator shown in the UI has an entry with source, link and as-of date', () => {
    for (const d of [...meta.scored_indicators, ...meta.context_indicators]) {
      expect(ids.has(d.id), d.id).toBe(true)
      const r = rows.find((x) => x.id === d.id)!
      expect(r.source, d.id).toBeTruthy(); expect(r.url, d.id).toMatch(/^https:\/\//); expect(r.asOf, d.id).toMatch(/\d{4}-\d{2}-\d{2}/)
    }
  })

  it('every ⓘ link target used in the code exists on the page, with a source', () => {
    const used = new Set<string>()
    for (const f of tsx) for (const m of read(f).matchAll(/sourceId="([a-z_]+)"/g)) used.add(m[1])
    expect(used.size).toBeGreaterThan(5)
    for (const id of used) {
      expect(ids.has(id), id).toBe(true)
      const r = rows.find((x) => x.id === id)!
      expect(r.source && r.url && r.asOf, id).toBeTruthy()
    }
  })
})

describe('transition rules (torn-polygon fix)', () => {
  it('polygon transitions are off whenever the polygon set just changed', async () => {
    const { polygonTransitionMs, LIFT_MS } = await import('./transition')
    expect(polygonTransitionMs(1000, 1100)).toBe(0)
    expect(polygonTransitionMs(1000, 2000)).toBe(LIFT_MS)
  })

  it('focus layers fade in with opacity only', () => {
    expect(withAlpha('#ff8000', 0.5)).toBe('rgba(255,128,0,0.500)')
  })
})

describe('admin-1 loader', () => {
  it('caches per country and cancels stale loads', async () => {
    const fetchMock = vi.fn(async (url: string, init?: { signal?: AbortSignal }) => {
      await new Promise((r) => setTimeout(r, 10))
      if (init?.signal?.aborted) throw new Error('aborted')
      return { ok: true, json: async () => ({ iso3: url.slice(-8, -5) }) }
    })
    vi.stubGlobal('fetch', fetchMock)
    const l = new Admin1Loader((iso) => `x/${iso}.json`, false)
    const a = await l.load('USA'); await l.load('USA')
    expect(a).toEqual({ iso3: 'USA' }); expect(fetchMock).toHaveBeenCalledTimes(1)
    const ac = new AbortController()
    const p = l.load('CAN', ac.signal); ac.abort()
    expect(await p).toBeNull()
    expect(l.has('CAN')).toBe(false)          // a cancelled load is not cached
    vi.unstubAllGlobals()
  })
})
