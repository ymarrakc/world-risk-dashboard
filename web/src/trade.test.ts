// Stage 3: trade-share fill, tooltip phrase, Geopolitics-tab lists.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TradeAndAllies } from './components/CountryPanel'
import { stripeTooltip } from './relstripes'
import { alliesOf, TRADE_NONE, TRADE_RAMP, tradeColor, tradePhraseFor, topPartners } from './trade'
import type { AlliancesFile, Country, TradePartnersFile, TreatiesFile } from './types'

const DATA = join(__dirname, '..', 'public', 'data')
const load = <T,>(f: string) => JSON.parse(readFileSync(join(DATA, f), 'utf8')) as T
const trade = load<TradePartnersFile>('trade_partners.json')
const blocs = load<AlliancesFile>('alliances.json').blocs
const treaties = load<TreatiesFile>('treaties.json').treaties
const countries = load<{ countries: Country[] }>('countries.json').countries
const nameOf = (c: string) => countries.find((x) => x.iso3 === c)?.name ?? c

describe('trade-share fill (Stage 3.2)', () => {
  it('one sequential ramp; no data = grey; bins are monotone', () => {
    expect(tradeColor(undefined)).toBe(TRADE_NONE)
    expect(tradeColor(0.05)).toBe(TRADE_RAMP[0])
    expect(tradeColor(15)).toBe(TRADE_RAMP[6])
    const xs = [0.01, 0.2, 0.7, 1.5, 3, 7, 20].map(tradeColor)
    expect(new Set(xs).size).toBe(7)
  })

  it('the list and the map agree: every top partner is filled with its own share', () => {
    for (const [iso, c] of Object.entries(trade.countries)) {
      for (const r of c.top) expect(Math.abs(c.shares[r.iso3] - r.trade_share!), `${iso}-${r.iso3}`).toBeLessThan(0.006) // same number, 2-decimal rounding
      // the biggest partner is in the top bins
      if (c.top[0]?.trade_share && c.top[0].trade_share >= 10) expect(tradeColor(c.shares[c.top[0].iso3])).toBe(TRADE_RAMP[6])
    }
  })

  it('tooltip: "China · 9.2% of France\'s imports (#n) · EU sanctions measures"', () => {
    const t = tradePhraseFor('FRA', 'France', 'CHN', trade)!
    expect(t).toMatch(/^[\d.]+% of France's exports \(#\d+\), [\d.]+% of imports \(#\d+\)$/)
    expect(stripeTooltip('China', undefined, t)).toBe(`China · ${t}`)
    expect(tradePhraseFor('FRA', 'France', 'JPN', trade)).toMatch(/^[\d.]+% of France's goods trade$/) // outside the top 10: total share
    expect(tradePhraseFor('FRA', 'France', 'TUV', trade)).toBeNull()                                   // below 0.01%: nothing shown
    expect(tradePhraseFor('AND', 'Andorra', 'FRA', trade)).toBeNull() // no IMTS data for Andorra
  })
})

describe('Geopolitics tab lists (Stage 3.3)', () => {
  it('top 5 trading partners with shares, year and source; rows fly the globe', () => {
    expect(topPartners(trade, 'DEU', 5).map((r) => r.iso3)).toEqual(expect.arrayContaining(['USA', 'FRA']))
    const html = renderToStaticMarkup(createElement(TradeAndAllies, {
      c: countries.find((x) => x.iso3 === 'FRA')!, p: { trade, alliances: { blocs } as AlliancesFile, treaties: { treaties, not_added: [] }, nameOf, onSelectCountry: () => {}, countries },
    }))
    expect(html).toContain('Top 5 trading partners')
    expect(html).toContain('title="Fly to Germany"')
    expect(html).toContain(`${trade.countries.FRA.year}`)
    expect(html).toContain('About: trading partners')
    expect(html).toContain('Allies and treaty partners')
    expect(html).toContain('>NATO <')
  })

  it('allies = full members of shared blocs (no G7/G20); treaty partners from the tracked texts', () => {
    const us = alliesOf('USA', blocs, treaties)
    expect(us.blocs.map((b) => b.bloc.id)).toEqual(['NATO'])
    expect(us.treaty.map((t) => t.partner).sort()).toEqual(['AUS', 'JPN', 'KOR', 'PHL'])
    const ind = alliesOf('IND', blocs, treaties)
    expect(ind.blocs.map((b) => b.bloc.id).sort()).toEqual(['BRICS', 'SCO'])
  })
})
