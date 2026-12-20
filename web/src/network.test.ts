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
      commodityLabels: {}, mode: 'absolute', setMode: () => {}, k: 150, setK: () => {}, minIdx: 0, setMinIdx: () => {},
      shown, outline: false, setOutline: () => {}, ego: null, setEgo: () => {}, nameOf, narrow: false }))
    expect(html).toContain(`Showing 150 of ${trade.edges_total.toLocaleString('en-US')} edges`)
    for (const s of ['Absolute', 'Dependence', 'Top K edges', 'Min. strength', '$100B', 'annual flows, not vessel movements', 'About: network metrics'])
      expect(html).toContain(s)
    expect(html).toMatch(/aria-pressed="true">Trade</)
    expect((html.match(/type="range"/g) ?? []).length).toBe(2)
    expect(html).toContain('title="Highlight United States of America and open its panel"')
    expect(html).not.toContain('Globe arcs')                                     // the arcs mode is gone
    const narrow = renderToStaticMarkup(createElement(NetworkPanel, { index, doc: trade, pickerKey: 'trade', setPickerKey: () => {}, commodityId: '', setCommodityId: () => {},
      commodityLabels: {}, mode: 'dependence', setMode: () => {}, k: 150, setK: () => {}, minIdx: 0, setMinIdx: () => {},
      shown, outline: false, setOutline: () => {}, ego: 'DEU', setEgo: () => {}, nameOf, narrow: true }))
    expect(narrow).toContain('<details class="net-menu">')                    // mobile: picker collapses into a menu
    expect(narrow).toContain('Clear (Esc)')
    expect(narrow).toContain('larger of the two shares')
  })

  it('a skipped commodity says why there is no network', () => {
    const html = renderToStaticMarkup(createElement(NetworkPanel, { index, doc: null, pickerKey: 'commodity', setPickerKey: () => {}, commodityId: 'cobalt', setCommodityId: () => {},
      commodityLabels: { cobalt: 'Cobalt' }, mode: 'absolute', setMode: () => {}, k: 150, setK: () => {}, minIdx: 0, setMinIdx: () => {},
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
      expect(html, key).toBe(snap[key])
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
    expect(app).toContain('const [networksOn, setNetworksOn] = useState(false)')
    expect(app).toMatch(/\{networksOn \? \([\s\S]*<NetworkGraph[\s\S]*\) : <GlobeView/)  // the graph replaces the globe
    expect(app).toContain('useState(true) // Louvain community outlines on by default')
    expect(app).not.toMatch(/netArcs|arcsData|Globe arcs/)
  })

  it('the graph has a "Back to globe" button, a Force / Map position switch and Reset layout', async () => {
    const { default: NetworkGraph } = await import('./components/NetworkGraph')
    let back = 0
    const html = renderToStaticMarkup(createElement(NetworkGraph, { doc: trade, edges: filterEdges(trade, 'absolute', 150, 0, null).edges, mode: 'absolute',
      nodeColor: () => '#888', nodeRadius: () => 5, labels: new Set(['USA']), outline: true, highlight: null, nameOf, nodeTooltip: (id: string) => [id],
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
