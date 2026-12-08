// Phase 1: medians, ranks, scale labels and the panel text built from them.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CountryPanel, { IndicatorRow, rankText, scaleLabel, type Tab } from './components/CountryPanel'
import { mergeSeries } from './components/TrendChart'
import { scoreAll } from './score'
import {
  groupMedian, indicatorRank, latestValues, median, medianHistory, MIN_GROUP, peerGroup, positionPct,
  quantile, rankInfo, rankPcts, rankSentence, scaleDomain,
} from './stats'
import type { AlliancesFile, Country, Meta } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const load = <T,>(f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8')) as T
const meta = load<Meta>('meta.json')
const countries = load<{ countries: Country[] }>('countries.json').countries
const alliances = load<AlliancesFile>('alliances.json')
const eu = new Set(alliances.blocs.find((b) => b.id === 'EU')!.members.map((m) => m.iso3))
const allDefs = [...meta.scored_indicators, ...meta.context_indicators]

const toy = (iso3: string, v: number | null, hist: [number, number][] = [], region = 'R1'): Country => ({
  iso3, name: iso3, indicators: { x: v === null ? null : { value: v, year: 2025, source: 's', source_url: 'https://s', as_of: '2026-01-01', stale: false, fallback: false } },
  history: { x: hist }, pillars: { economic: null, fiscal: null, governance: null, geopolitical: null }, overall: null, coverage: 1,
  insufficient: false, rank: null, regime: null,
  region: { id: region, name: region, source: 's', source_url: 'https://s', as_of: '2026-01-01' },
})

describe('medians', () => {
  it('median and quantile on toy data (odd, even, NaN skipped)', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([NaN, 5])).toBe(5)
    expect(median([])).toBeNull()
    expect(quantile([0, 10], 0.5)).toBe(5)
  })

  it('missing values are skipped, not treated as 0', () => {
    const cs = [toy('A', 1), toy('B', null), toy('C', 3), toy('D', 10, [], 'R2')]
    expect(latestValues(cs, 'x')).toEqual([1, 3, 10])
    expect(median(latestValues(cs, 'x'))).toBe(3)
    expect(groupMedian(cs, 'x', new Set(['A', 'B', 'C']))).toBeNull() // only 2 values < MIN_GROUP
    expect(MIN_GROUP).toBe(3)
  })

  it('median history uses only the years each country reported', () => {
    const cs = [toy('A', 1, [[2005, 1], [2006, 2]]), toy('B', 1, [[2005, 3]]), toy('C', 1, [[2005, 5], [2006, 4]])]
    expect(medianHistory(cs, 'x', new Set(['A', 'B', 'C']))).toEqual([[2005, 3]]) // 2006 has only 2 reporters
  })

  it('world median on the real data splits the countries in half', () => {
    for (const d of allDefs) {
      const v = latestValues(countries, d.id)
      const m = median(v)!
      expect(v.filter((x) => x < m).length, d.id).toBeLessThanOrEqual(v.length / 2)
      expect(v.filter((x) => x > m).length, d.id).toBeLessThanOrEqual(v.length / 2)
    }
  })

  it('EU members compare with the EU, others with their World Bank region', () => {
    const deu = countries.find((c) => c.iso3 === 'DEU')!
    const bra = countries.find((c) => c.iso3 === 'BRA')!
    expect(peerGroup(deu, countries, eu)!.label).toBe('EU')
    expect(peerGroup(deu, countries, eu)!.members.size).toBe(27)
    const g = peerGroup(bra, countries, eu)!
    expect(g.id).toBe('LCN')
    expect([...g.members].every((i) => countries.find((c) => c.iso3 === i)!.region!.id === 'LCN')).toBe(true)
    // the EU median of debt equals a direct computation over the 27 members
    const direct = median(countries.filter((c) => eu.has(c.iso3)).map((c) => c.indicators.gov_debt?.value).filter((x): x is number => x != null))
    expect(groupMedian(countries, 'gov_debt', eu)).toBe(direct)
  })
})

describe('ranks', () => {
  it('rank = 1 + number of countries with a strictly higher risk score, for every scored indicator', () => {
    for (const d of meta.scored_indicators) {
      const scored = countries.filter((c) => typeof c.indicators[d.id]?.score === 'number')
      for (const c of scored) {
        const r = indicatorRank(countries, d.id, c.iso3)!
        const mine = c.indicators[d.id]!.score!
        expect(r.rank).toBe(1 + scored.filter((x) => x.indicators[d.id]!.score! < mine).length) // 1 = least risky
        expect(r.n).toBe(scored.length)
        if (d.subscore === 'security') continue // absolute 0–100 components, not percentiles
        // without ties, "% that do better" equals the risk percentile
        const ties = scored.filter((x) => x.indicators[d.id]!.score === mine).length
        expect(Math.abs(rankPcts(r).better - mine)).toBeLessThanOrEqual((100 * ties) / (r.n - 1) + 1)
      }
    }
  })

  it('ties are stated', () => {
    const r = indicatorRank(countries, 'sanctions_senders', 'UKR')!
    const zero = countries.filter((c) => c.indicators.sanctions_senders?.value === 0).length
    expect(r.rank).toBe(1)              // no sanctions = the best end
    expect(r.tied).toBe(zero - 1)
    expect(rankText(r)).toContain(`tied with ${zero - 1} others`)
  })

  it('direction: rank 1 = least risky (more debt = riskier = HIGHER rank number)', () => {
    const debt = (iso: string) => countries.find((c) => c.iso3 === iso)!.indicators.gov_debt!.value
    const [a, b] = ['JPN', 'EST'].map((i) => indicatorRank(countries, 'gov_debt', i)!)
    expect(debt('JPN')).toBeGreaterThan(debt('EST'))
    expect(a.rank).toBeGreaterThan(b.rank)
    const scored = scoreAll(countries, meta.default_weights)
    const ranked = countries.filter((c) => scored.get(c.iso3)!.rank)
    const first = ranked.find((c) => scored.get(c.iso3)!.rank === 1)!
    expect(scored.get(first.iso3)!.overall).toBe(Math.min(...ranked.map((c) => scored.get(c.iso3)!.overall!)))
    expect(scored.get('SDN')!.rank).toBeGreaterThan(ranked.length - 5)
  })

  it('sentence: "% do worse" while fewer than half do better, else "% do better"; exact wording and spacing', () => {
    expect(rankSentence({ rank: 1, n: 192 }, 2025)).toBe('2025 · Rank #1 of 192 · 100% of countries do worse')
    expect(rankSentence({ rank: 192, n: 192 }, 2025)).toBe('2025 · Rank #192 of 192 · 100% of countries do better')
    expect(rankSentence({ rank: 50, n: 101 })).toBe('Rank #50 of 101 · 51% of countries do worse')   // better = 49
    expect(rankSentence({ rank: 51, n: 101 })).toBe('Rank #51 of 101 · 50% of countries do better')  // better = 50
    expect(rankSentence({ rank: 3, n: 10, tied: 1 }, 2024)).toBe('2024 · Rank #3 of 10 · tied with 1 other · 78% of countries do worse')
    // the year never touches the word "Rank"
    expect(rankSentence({ rank: 7, n: 9 }, 2023)).toMatch(/^2023 · Rank #/)
    expect(rankSentence({ rank: 7, n: 9 }, 2023)).not.toMatch(/\dRank/)
  })

  it('bounds: percentages stay in 0..100 and better + worse = 100', () => {
    for (let n = 2; n < 40; n++) for (let r = 1; r <= n; r++) {
      const p = rankPcts({ rank: r, n })
      expect(p.better).toBeGreaterThanOrEqual(0); expect(p.worse).toBeLessThanOrEqual(100)
      expect(Math.abs(p.better + p.worse - 100)).toBeLessThanOrEqual(1)
    }
    expect(rankPcts({ rank: 1, n: 1 })).toEqual({ better: 0, worse: 0 })
  })

  it('the overall rank shown in the panel equals the live ranking', () => {
    const scored = scoreAll(countries, meta.default_weights)
    const n = meta.counts.countries - meta.counts.insufficient
    expect([...scored.values()].filter((s) => s.rank !== null).length).toBe(n)
    for (const c of countries.filter((x) => !x.insufficient)) {
      const html = renderToStaticMarkup(createElement(CountryPanel, {
        country: c, countries, meta, scored: scored.get(c.iso3), relations: null, alliances, nameOf: (x: string) => x,
        tab: 'overview' as Tab, setTab: () => {}, onClose: () => {},
      }))
      expect(html).toContain(rankText(rankInfo(scored.get(c.iso3)!.rank!, n)).replace(/&/g, '&amp;'))
      expect(c.rank).toBe(scored.get(c.iso3)!.rank) // pipeline rank == browser rank
    }
  })
})

describe('labels and scales', () => {
  it('every indicator has a unit/scale label; WGI states its scale and world average', () => {
    for (const d of allDefs) {
      expect(scaleLabel(d).length, d.id).toBeGreaterThan(3)
      expect(d.help?.measures && d.help.why, d.id).toBeTruthy()
    }
    for (const d of meta.scored_indicators.filter((x) => x.id.startsWith('wgi_'))) {
      expect(scaleLabel(d)).toContain('−2.5 (worst) to +2.5 (best)')
      expect(scaleLabel(d)).toContain('world average 0')
      expect(d.help!.note).toMatch(/margin/)
    }
  })

  it('every indicator row (accordion) shows value + rank when collapsed, and scale label + full rank text when open', () => {
    const scored = scoreAll(countries, meta.default_weights)
    const tabs: [Tab, string][] = [['economy', 'economic'], ['economy', 'fiscal'], ['governance', 'governance'], ['conflict', 'geopolitical']]
    for (const iso of ['USA', 'BRA', 'DEU', 'NGA', 'IND']) {
      const c = countries.find((x) => x.iso3 === iso)!
      for (const [tab, pillar] of tabs) {
        const html = renderToStaticMarkup(createElement(CountryPanel, {
          country: c, countries, meta, scored: scored.get(iso), relations: null, alliances, nameOf: (x: string) => x,
          tab, setTab: () => {}, onClose: () => {},
        }))
        expect(html).not.toMatch(/acc-body/) // all collapsed by default
        for (const d of meta.scored_indicators.filter((x) => x.pillar === pillar)) {
          const r = indicatorRank(countries, d.id, iso)
          if (r) expect(html, `${iso} ${d.id}`).toContain(`#${r.rank} of ${r.n}`)
          const open = renderToStaticMarkup(createElement(IndicatorRow, { def: d, country: c, countries, peer: null, open: true, onToggle: () => {} }))
          expect(open, `${iso} ${d.id}`).toContain(scaleLabel(d).replace(/&/g, '&amp;'))
          if (r && typeof c.indicators[d.id]?.score === 'number') expect(open).toContain(rankSentence(r, c.indicators[d.id]!.year).replace(/&/g, '&amp;'))
          expect(open).not.toMatch(/risk percentile \d/) // only inside the ⓘ tooltip
        }
      }
    }
  })

  it('WGI bars use the fixed −2.5..+2.5 scale; others the middle 90%, with pinning beyond', () => {
    const wgi = meta.scored_indicators.find((d) => d.id === 'wgi_rule_of_law')!
    expect(scaleDomain(wgi, [])).toEqual({ lo: -2.5, hi: 2.5, fixed: true })
    expect(scaleDomain({ id: 'sanctions_senders', unit: 'points' }, [0, 1])).toEqual({ lo: 0, hi: 5, fixed: true })
    expect(positionPct(0, -2.5, 2.5)).toEqual({ pct: 50, out: 0 })
    expect(positionPct(300, 0, 30)).toEqual({ pct: 100, out: 1 })
  })

  it('chart series keep gaps as gaps (no interpolation)', () => {
    const d = mergeSeries([[2005, 1], [2007, 3]], [[2005, 2], [2006, 2], [2007, 2]])
    expect(d).toEqual([{ year: 2005, value: 1, median: 2 }, { year: 2006, value: null, median: 2 }, { year: 2007, value: 3, median: 2 }])
  })
})
