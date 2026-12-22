// Networks feature: informational only. Engine rules, legends, reproducible layout, panel rendering, unchanged views.
import { forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CountryPanel from './components/CountryPanel'
import NetworkMetricsSection from './components/NetworkMetricsSection'
import NetworkPanel from './components/NetworkPanel'
import {
  EDGE_COLORS, edgeColor, edgeTooltip, edgeWidth, filterEdges, nodeSize, resolveNetworkId, seededRandom, shownDegree, strength,
  topNodes, widthLegend, type NetDoc, type NetIndex,
} from './network'
import { scoreAll } from './score'
import type { Country } from './types'

// A2 (2026-12-21): thin-data countries now show a provisional score and a "Thin data" note; for them, map those two
// new strings back to the old ones before comparing, so every other byte of every panel must still be identical.
/** The collapsed Commodities section, removed for comparison (it holds no nested <details>). */
const noCommodities = (html: string) => html.replace(/<details class="more persist"><summary><span class="sum-title">Commodities<\/span>[\s\S]*?<\/details>/, '')
const unThin = (html: string) => html
  .replace(/<p class="pillar-explain">[^<]*<\/p>/g, '') // A3: the new one-line pillar explanations
  .replace(/<div class="hero-value provisional">[^<]*<\/div><div class="muted"><span class="badge warn">Thin data<\/span>[^<]*<\/div>/, '<div class="hero-value">—</div><div class="muted">Insufficient data: not ranked</div>')
  .replace(/\), so it has no official score or rank\.[^<]*<\/p>/, '). The values below are shown, but the country is not ranked or colored on the map.</p>')
  .replace(/<span class="pillar-value provisional"[^>]*>[^<]*<\/span>/, '<span class="pillar-value">no data</span>')
  .replace(/<div class="fact-label" title="[^"]*">/g, '<div class="fact-label">') // B6: full tile label as a tooltip


const DATA = join(__dirname, '..', 'public', 'data')
const L = (f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8'))
const index = L('networks/index.json') as NetIndex
const net = (id: string) => L(`networks/${id}.json`) as NetDoc
const trade = net('trade')
const countries = L('countries.json').countries as Country[]
const nameOf = (id: string) => countries.find((c) => c.iso3 === id)?.name ?? id

describe('engine', () => {
  it('top K by strength, "showing K of N"; the ego view keeps only that node\'s top partners in and out', () => {
    const s = filterEdges(trade, 'absolute', 150, 0, null)
    expect(s.edges).toHaveLength(150)
    expect(s.total).toBe(trade.edges_total)
    expect(s.edges[0].w).toBeGreaterThanOrEqual(s.edges[149].w)
    const ego = filterEdges(trade, 'absolute', 150, 0, 'DEU')
    expect(ego.edges.every((e) => e.s === 'DEU' || e.t === 'DEU')).toBe(true)
    expect(ego.edges.filter((e) => e.s === 'DEU').length).toBeLessThanOrEqual(10)
    expect(ego.edges.filter((e) => e.t === 'DEU').length).toBeLessThanOrEqual(10)
    expect(filterEdges(trade, 'absolute', 500, 1e10, null).edges.every((e) => e.w >= 1e10)).toBe(true)
  })

  it('dependence = the larger of the two shares (asymmetric); absolute = the value', () => {
    const e = { s: 'A', t: 'B', w: 5e9, exp_share: 0.4, imp_share: 0.02 }
    expect(strength(e, 'absolute')).toBe(5e9)
    expect(strength(e, 'dependence')).toBe(0.4)
    expect(strength({ s: 'A', t: 'B', w: 1 }, 'dependence')).toBeNull()
  })

  it('widths: log scale clamped to 0.5–6 px (each ×10 adds 2 px); legend $1B / $10B / $100B', () => {
    expect(widthLegend(trade, 'absolute').map((x) => x.label)).toEqual(['$1.0B', '$10B', '$100B'])
    const px = widthLegend(trade, 'absolute').map((x) => x.px)
    expect(px[2]).toBeCloseTo(4.5, 6); expect(px[1]).toBeCloseTo(2.5, 6); expect(px[0]).toBeCloseTo(0.5, 6)
    expect(px[1] - px[0]).toBeCloseTo(px[2] - px[1], 9)                  // equal steps per ×10: log-scaled
    expect(edgeWidth(1e8, trade, 'absolute')).toBe(0.5)
    expect(edgeWidth(1, trade, 'absolute')).toBe(0.5)
    expect(edgeWidth(1e13, trade, 'absolute')).toBe(6)
    expect(widthLegend(trade, 'dependence').map((x) => x.label)).toEqual(['1%', '10%', '100%'])
  })

  it('edge color = relationship type, never strength', () => {
    expect(edgeColor(trade, trade.edges[0])).toBe(EDGE_COLORS.neutral)
    expect(edgeColor(trade, trade.edges[trade.edges.length - 1])).toBe(EDGE_COLORS.neutral)
    const energy = net('energy')
    expect(new Set(energy.edges.map((e) => edgeColor(energy, e)))).toEqual(new Set([EDGE_COLORS.Oil, EDGE_COLORS.Gas, EDGE_COLORS.Coal]))
    const sanc = net('sanctions')
    expect(sanc.edges.every((e) => edgeColor(sanc, e) === EDGE_COLORS.sanction)).toBe(true)
    expect(edgeColor(net('commodity_wheat'), net('commodity_wheat').edges[0])).toBe(EDGE_COLORS.Agriculture)
  })

  it('every edge tooltip has from, to, value, year, both shares and source', () => {
    const t = edgeTooltip(trade, trade.edges[0], nameOf)
    expect(t[0]).toContain('→'); expect(t[1]).toMatch(/\$[\d.]+B in 2024/); expect(t[2]).toMatch(/of .*'s exports · .* of .*'s imports/); expect(t[3]).toMatch(/^Source: CEPII BACI/)
    const s = edgeTooltip(net('sanctions'), net('sanctions').edges[0], nameOf)
    expect(s.join(' ')).toMatch(/severity point/); expect(s[2]).toMatch(/Source: .* as of \d{4}/)
  })

  it('nodes: size from weighted degree; labels = top 15', () => {
    const d = shownDegree(filterEdges(trade, 'absolute', 150, 0, null).edges, 'absolute')
    expect(topNodes(d, 15)).toHaveLength(15)
    expect(topNodes(d, 3)).toContain('USA')
    expect(nodeSize(undefined, 10, 3, 16)).toBe(3)
    expect(nodeSize(10, 10, 3, 16)).toBe(16)
  })

  it('the commodity picker follows the Commodities dropdown; skipped commodities resolve to no network', () => {
    expect(resolveNetworkId('commodity', 'wheat', index)).toBe('commodity_wheat')
    expect(resolveNetworkId('commodity', 'copper', index)).toBeNull()
    expect(resolveNetworkId('trade', '', index)).toBe('trade')
  })

  it('the force layout is reproducible (fixed seed)', () => {
    const run = () => {
      const nodes: (SimulationNodeDatum & { id: string })[] = ['A', 'B', 'C', 'D'].map((id) => ({ id }))
      const sim = forceSimulation(nodes).randomSource(seededRandom(42))
        .force('l', forceLink(['A-B', 'B-C', 'C-D'].map((x) => ({ source: x[0], target: x[2] }))).id((n) => (n as { id: string }).id))
        .force('c', forceManyBody()).stop()
      for (let i = 0; i < 100; i++) sim.tick()
      return nodes.map((n) => [n.x, n.y])
    }
    expect(run()).toEqual(run())
  })
})

describe('UI', () => {
  it('panel: picker, sliders, "showing K of N", width legend, ranked list (keyboard buttons), sources', () => {
    const shown = filterEdges(trade, 'absolute', 150, 0, null)
    const html = renderToStaticMarkup(createElement(NetworkPanel, { index, doc: trade, pickerKey: 'trade', setPickerKey: () => {}, commodityId: '', setCommodityId: () => {},
      commodityLabels: {}, mode: 'absolute', setMode: () => {}, settings: { kIdx: 5, minIdx: 0 }, setSettings: () => {}, shownDeg: new Map(), shortOf: (id: string) => id,
      shown, outline: false, setOutline: () => {}, ego: null, setEgo: () => {}, nameOf, narrow: false }))
    expect(html).toContain(`Showing 150 of ${trade.edges_total.toLocaleString('en-US')} edges`)
    expect(html).toContain('<b>150 edges</b>')                                   // the unit next to the value
    for (const s of ['Absolute', 'Dependence', 'Top K edges', 'Min. strength', '$100B', 'annual flows, not vessel movements', 'About: network metrics'])
      expect(html).toContain(s)
    expect(html).toMatch(/aria-pressed="true">Trade</)
    expect((html.match(/type="range"/g) ?? []).length).toBe(2)
    expect(html).toContain('title="Highlight United States of America and open its panel"')
    expect(html).not.toContain('Globe arcs')                                     // the arcs mode is gone
    const narrow = renderToStaticMarkup(createElement(NetworkPanel, { index, doc: trade, pickerKey: 'trade', setPickerKey: () => {}, commodityId: '', setCommodityId: () => {},
      commodityLabels: {}, mode: 'dependence', setMode: () => {}, settings: { kIdx: 5, minIdx: 0 }, setSettings: () => {}, shownDeg: new Map(), shortOf: (id: string) => id,
      shown, outline: false, setOutline: () => {}, ego: 'DEU', setEgo: () => {}, nameOf, narrow: true }))
    expect(narrow).toContain('<details class="net-menu">')                    // mobile: picker collapses into a menu
    expect(narrow).toContain('Clear (Esc)')
    expect(narrow).toContain('larger of the two shares')
  })

  it('a skipped commodity says why there is no network', () => {
    const html = renderToStaticMarkup(createElement(NetworkPanel, { index, doc: null, pickerKey: 'commodity', setPickerKey: () => {}, commodityId: 'cobalt', setCommodityId: () => {},
      commodityLabels: { cobalt: 'Cobalt' }, mode: 'absolute', setMode: () => {}, settings: { kIdx: 5, minIdx: 0 }, setSettings: () => {}, shownDeg: new Map(), shortOf: (id: string) => id,
      shown: null, outline: false, setOutline: () => {}, ego: null, setEgo: () => {}, nameOf, narrow: false }))
    expect(html).toContain('No Cobalt network')
  })

  it('country panel "Network metrics": values with ranks; missing country = "no data"', () => {
    const c = countries.find((x) => x.iso3 === 'DEU')!
    const html = renderToStaticMarkup(createElement(NetworkMetricsSection, { c, doc: trade }))
    for (const s of ['Weighted degree, total', 'Partner concentration (HHI)', 'Betweenness', 'Community', 'About: network metrics']) expect(html).toContain(s)
    const missing = countries.find((x) => !net('sanctions').metrics[x.iso3])!
    expect(renderToStaticMarkup(createElement(NetworkMetricsSection, { c: missing, doc: net('sanctions') }))).toContain('no data')
  })

  it('with Networks off the country panel is byte-identical to before (8 countries × 6 tabs)', () => {
    const snap = JSON.parse(readFileSync(join(__dirname, '__snapshots__', 'panel_pre_networks.json'), 'utf8')) as Record<string, string>
    const meta = L('meta.json')
    const scored = scoreAll(countries, meta.default_weights)
    const commodities = L('commodities/profiles.json')
    for (const key of Object.keys(snap)) {
      const [iso, tab] = key.split(':')
      const html = renderToStaticMarkup(createElement(CountryPanel, { country: countries.find((c) => c.iso3 === iso)!, countries, meta, scored: scored.get(iso),
        relations: L('relations.json'), alliances: L('alliances.json'), treaties: L('treaties.json'), trade: L('trade_partners.json'), commodities,
        nameOf: (x: string) => x, tab: tab as never, setTab: () => {}, onClose: () => {}, onCompare: () => {}, onSelectCountry: () => {} }))
      if (tab === 'overview' && countries.find((c) => c.iso3 === iso)!.provisional?.score != null) expect(html, key).toContain('Thin data')
      // the Commodities section was reworded (fix/commodity-labels) and has its own tests in commodities.test.ts: left out on both sides
      expect(noCommodities(unThin(html)), key).toBe(noCommodities(snap[key]))
    }
  })
})

describe('graph-only Networks view', () => {
  it('edge cap: at most Top K edges (25–500) above the minimum strength, never more than shipped; "of N" = all edges', async () => {
    const { minSteps } = await import('./network')
    for (const k of [25, 150, 500]) {
      const s = filterEdges(trade, 'absolute', k, 0, null)
      expect(s.edges.length).toBe(Math.min(k, trade.edges.length))
      expect(s.total).toBe(trade.edges_total)
    }
    const min = minSteps(trade, 'absolute')[3].value                                     // $1B
    const capped = filterEdges(trade, 'absolute', 500, min, null)
    expect(capped.edges.every((e) => e.w >= min)).toBe(true)
    expect(capped.edges.length).toBeLessThanOrEqual(500)
    const sanc = net('sanctions')
    expect(filterEdges(sanc, 'absolute', 500, 0, null).edges.length).toBe(sanc.edges_total) // fewer edges than K: all shown
    const dep = filterEdges(trade, 'dependence', 150, 0.25, null)
    expect(dep.edges.every((e) => Math.max(e.exp_share ?? 0, e.imp_share ?? 0) >= 0.25)).toBe(true)
  })

  it('default view: the globe unless Networks is on; Networks off by default; outlines on by default; no arcs anywhere', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    // off unless the address says ?net=… (a shared Networks link); the default URL state has no Networks tab
    expect(app).toContain('const [networksOn, setNetworksOn] = useState(() => !!readUrlState(window.location.search).net || !!ctgInit)') // off unless ?net= or a ?ctg= link
    expect(app).toMatch(/\{networksOn \? \([\s\S]*<NetworkGraph[\s\S]*\) : <GlobeView/)  // the graph replaces the globe
    expect(app).toContain('useState(true) // Louvain community outlines on by default')
    expect(app).not.toMatch(/netArcs|arcsData|Globe arcs/)
  })

  it('the graph has a "Back to globe" button, a Force / Map position switch and Reset layout', async () => {
    const { default: NetworkGraph } = await import('./components/NetworkGraph')
    let back = 0
    const html = renderToStaticMarkup(createElement(NetworkGraph, { doc: trade, edges: filterEdges(trade, 'absolute', 150, 0, null).edges, mode: 'absolute',
      nodeColor: () => '#888', nodeRadius: () => 5, labels: new Set(['USA']), outline: true, highlight: null, nameOf, shortOf: nameOf, nodeTooltip: (id: string) => [id],
      positions: new Map(), onNodeClick: () => {}, onBackgroundClick: () => {}, onBack: () => { back++ } }))
    expect(html).toContain('>← Back to globe</button>')
    for (const s of ['>Force<', '>Map position<', '>Reset layout<', 'aria-label="Graph controls"']) expect(html).toContain(s)
    expect(html).toMatch(/aria-pressed="true">Force</)
    expect(html).toMatch(/network graph: \d+ nodes and 150 edges/)
  })

  it('the layout settles and stops (no endless jitter): alpha reaches its minimum within ~150 ticks', async () => {
    const { SETTLE_DECAY } = await import('./components/NetworkGraph')
    const ticks = Math.ceil(Math.log(0.001) / Math.log(1 - SETTLE_DECAY))           // d3 alphaMin = 0.001
    expect(ticks).toBeLessThanOrEqual(150)
  })

  it('arrowheads only where the data has a direction worth drawing (sanctions)', async () => {
    const { showArrows } = await import('./network')
    expect(showArrows(net('sanctions'))).toBe(true)
    expect(showArrows(net('alliances'))).toBe(false)   // undirected
    expect(showArrows(trade)).toBe(false)              // weighted flows; direction in the tooltip
  })
})

describe('Networks fixes', () => {
  it('per-tab, per-mode slider state: changing one tab never moves another; each tab starts at its own default', async () => {
    const { defaultSettings, getSettings, K_STEPS, putSettings } = await import('./network')
    let st = {}
    st = putSettings(st, 'trade', 'absolute', { minIdx: 3 })                 // $1B on Trade
    expect(getSettings(st, 'trade', 'absolute').minIdx).toBe(3)
    expect(getSettings(st, 'sanctions', 'absolute').minIdx).toBe(0)          // Sanctions untouched: EU, US, UK stay visible
    expect(getSettings(st, 'trade', 'dependence').minIdx).toBe(0)            // the other mode has its own state
    st = putSettings(st, 'trade', 'dependence', { kIdx: 1 })
    expect(getSettings(st, 'trade', 'absolute')).toEqual({ kIdx: defaultSettings('trade').kIdx, minIdx: 3 })
    expect(K_STEPS[defaultSettings('trade').kIdx]).toBe(150)
    expect(K_STEPS[defaultSettings('alliances').kIdx]).toBe(Infinity)
    expect(K_STEPS[defaultSettings('sanctions').kIdx]).toBe(Infinity)
  })

  it('slider values show their unit', async () => {
    const { kLabel, minLabel } = await import('./network')
    expect(kLabel(150, 24519)).toBe('150 edges'); expect(kLabel(Infinity, 236)).toBe('All (236)')
    expect(minLabel(trade, 'absolute', 1e10)).toBe('≥ $10B')
    expect(minLabel(trade, 'dependence', 0.25)).toBe('≥ 25% share')
    expect(minLabel(net('sanctions'), 'absolute', 2)).toBe('≥ 2 severity pts')
    expect(minLabel(trade, 'absolute', 0)).toBe('none')
  })

  it('Alliances default shows every bloc (all membership edges)', async () => {
    const { defaultSettings, K_STEPS } = await import('./network')
    const al = net('alliances')
    const shown = filterEdges(al, 'absolute', K_STEPS[defaultSettings('alliances').kIdx], 0, null)
    expect(shown.edges.length).toBe(al.edges_total)
    const hubs = new Set(shown.edges.map((e) => e.s))
    for (const b of ['NATO', 'EU', 'BRICS', 'ASEAN', 'OPEC', 'Arab League', 'CSTO', 'EAEU', 'SCO', 'AU', 'G7', 'G20', 'GCC']) expect(hubs, b).toContain(`bloc:${b}`)
    const html = renderToStaticMarkup(createElement(NetworkPanel, { index, doc: al, pickerKey: 'alliances', setPickerKey: () => {}, commodityId: '', setCommodityId: () => {},
      commodityLabels: {}, mode: 'absolute', setMode: () => {}, settings: defaultSettings('alliances'), setSettings: () => {}, shownDeg: new Map(), shortOf: (id: string) => id,
      shown, outline: true, setOutline: () => {}, ego: null, setEgo: () => {}, nameOf, narrow: false }))
    expect(html).toContain(`Showing ${al.edges_total} of ${al.edges_total} edges`)
    expect(html).toContain('All (236)')
    expect(html).not.toContain('Partner concentration')                    // meaningless for memberships
    expect(html).not.toContain('vessel')
    expect(html).toContain('square = bloc or organization')
    expect(html).toContain('>Memberships<')
  })

  it('fitView frames every node inside the canvas with padding', async () => {
    const { fitView } = await import('./network')
    const pts = [{ x: -500, y: 20, r: 10 }, { x: 900, y: -300, r: 5 }, { x: 100, y: 700, r: 16 }]
    for (const [w, h] of [[1000, 700], [600, 800], [300, 300]]) {
      const v = fitView(pts, w, h, 40)
      for (const p of pts) {
        const sx = v.x + p.x * v.k, sy = v.y + p.y * v.k, r = p.r * v.k
        expect(sx - r).toBeGreaterThanOrEqual(40 - 1e-9); expect(sx + r).toBeLessThanOrEqual(w - 40 + 1e-9)
        expect(sy - r).toBeGreaterThanOrEqual(40 - 1e-9); expect(sy + r).toBeLessThanOrEqual(h - 40 + 1e-9)
      }
    }
    expect(fitView([{ x: 0, y: 0 }, { x: 1, y: 1 }], 800, 600, 40, 4).k).toBe(4)  // zoom capped for tiny graphs
  })

  it('short names; overlapping labels are skipped in priority order', async () => {
    const { placeLabels, shortName } = await import('./network')
    expect(shortName('United Kingdom of Great Britain and Northern Ireland')).toBe('United Kingdom')
    expect(shortName("China (the People's Republic of)")).toBe('China')
    expect(shortName('Iran (Islamic Republic of)')).toBe('Iran')
    expect(shortName('Venezuela, Bolivarian Republic of')).toBe('Venezuela')
    expect(shortName('France')).toBe('France')
    const placed = placeLabels([{ id: 'hub', x: 0, y: 0, w: 50, h: 14 }, { id: 'a', x: 20, y: 5, w: 50, h: 14 }, { id: 'b', x: 200, y: 0, w: 50, h: 14 }])
    expect(placed.map((p) => p.id)).toEqual(['hub', 'b'])
  })

  it('Dependence mode ranks by the dependence shown on screen, not by dollars', () => {
    const shown = filterEdges(trade, 'dependence', 150, 0, null)
    const dep = shownDegree(shown.edges, 'dependence')
    const html = renderToStaticMarkup(createElement(NetworkPanel, { index, doc: trade, pickerKey: 'trade', setPickerKey: () => {}, commodityId: '', setCommodityId: () => {},
      commodityLabels: {}, mode: 'dependence', setMode: () => {}, settings: { kIdx: 5, minIdx: 0 }, setSettings: () => {}, shownDeg: dep, shortOf: (id: string) => id,
      shown, outline: true, setOutline: () => {}, ego: null, setEgo: () => {}, nameOf, narrow: false }))
    const top = [...dep.entries()].sort((a, b) => b[1] - a[1])[0]
    expect(html).toContain('Dependence (edges shown)')
    expect(html).toMatch(new RegExp(`<span class="cm-rank">1</span><span class="cm-name">${top[0]}</span><span class="cm-val wide">Σ \\d+%`))
  })
})
