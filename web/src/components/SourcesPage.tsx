import { useEffect, useMemo } from 'react'
import type { Dataset, IndicatorDef, Meta, SourceEntry } from '../types'
import { NSGT_AS_OF, NSGT_URL } from './TerritoryCard'
import { staleByIndicator } from '../staleness'

export interface SourceRow {
  id: string
  name: string
  group: string
  source: string
  url: string
  license: string
  asOf: string
  notes: string
}

const DERIVED: Record<string, string> = {
  sanctions_senders: 'sanctions / embargoes',
  arms_embargo_senders: 'sanctions / embargoes',
}

/** Every indicator and dataset the UI shows, with source, link, license, as-of date and notes.
 *  Built from meta.json (the same provenance the pipeline writes), plus the few cited pages. */
export function sourceRows(meta: Meta, ds?: Pick<Dataset, 'relations' | 'alliances'>): SourceRow[] {
  const bySrc = (key: string) => meta.sources.filter((s) => s.indicator === key)
  const fmt = (list: SourceEntry[], f: (s: SourceEntry) => string) => [...new Set(list.map(f).filter(Boolean))].join('; ')
  const ind = (d: IndicatorDef, group: string): SourceRow => {
    const list = bySrc(d.id).length ? bySrc(d.id) : bySrc(DERIVED[d.id] ?? '')
    return {
      id: d.id, name: d.label, group, source: fmt(list, (s) => `${s.source}${s.role === 'fallback' ? ' (fallback)' : ''}`) || d.source,
      url: list[0]?.source_url ?? '', license: fmt(list, (s) => s.license ?? ''), asOf: fmt(list, (s) => s.as_of ?? ''),
      notes: [d.code && `code ${d.code}`, d.help?.scale, d.pillar ? `scored (${d.pillar} pillar${d.optional ? '; counts when reported: World Bank IDS covers low- and middle-income countries only' : ''})` : 'context only, not scored'].filter(Boolean).join(' · '),
    }
  }
  const row = (id: string, name: string, key: string, notes: string): SourceRow => {
    const list = bySrc(key)
    return { id, name, group: 'Datasets', source: fmt(list, (s) => s.source), url: list[0]?.source_url ?? '',
      license: fmt(list, (s) => s.license ?? ''), asOf: fmt(list, (s) => s.as_of ?? ''), notes }
  }
  const rows: SourceRow[] = [
    ...meta.scored_indicators.map((d) => ind(d, 'Scored indicators')),
    ...meta.context_indicators.map((d) => ind(d, 'Context indicators')),
    row('score', 'Risk score (method)', 'universe', 'Percentile-based pillars and weighted mean; see METHODOLOGY.md. Universe: UN member states.'),
    row('regime', 'Regime type', 'regime', 'V-Dem Regimes of the World; context only'),
    row('leaders', 'Leaders (head of state / government)', 'leaders', 'Wikidata P35/P6; may lag events'),
    row('facts', 'Capital, official languages, currency', 'capital, official languages, currency', 'Wikidata; national-level languages only'),
    row('migration', 'Migration and diaspora', 'migration (emigrants / immigrants)', 'UN DESA mid-2024 migrant stock, top 5 corridors'),
    row('relations', 'Sanctions, embargoes, interstate conflict, WTO disputes', 'sanctions / embargoes', 'Relations view and Geopolitics tab; UCDP interstate dyads, WTO since 2018'),
    row('alliances', 'Bloc memberships', 'alliances', 'Official member lists (EU, NATO, AU, G7, GCC, SCO, CSTO, EAEU), G20 Research Group, and Wikipedia membership tables cross-checked with Wikidata P463 (BRICS, ASEAN, Arab League, OPEC), retrieved 2026-12-08; context only'),
    row('treaties', 'Treaty partners (defence treaties)', 'treaties', 'Only treaties whose text was read from a primary source; see data/curated/treaties.json'),
    row('exports', 'Main exports (HS chapters)', 'main exports', 'Top 5 HS chapters, % of goods exports; UN Comtrade'),
    { id: 'networks', name: 'Networks (informational, never scored)', group: 'Datasets',
      source: 'CEPII BACI V202601 (2024): trade, commodity and energy networks; EU Sanctions Map, US OFAC, UK government (sanctions network); bloc member lists (alliances network)',
      url: 'https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37', license: 'Etalab 2.0 (BACI); public sources; official pages / CC BY-SA 4.0 / CC0', asOf: '2026-12-20',
      notes: 'Edges are annual flows (trade value) or recorded relationships, not vessel movements. Metrics: weighted degree, partner HHI, betweenness (distance = 1/weight), Louvain communities. Copper, lithium, cobalt and rare earths have no network (no clean HS mapping)' },
    { id: 'commodities', name: 'Commodities (informational, never scored)', group: 'Datasets',
      source: 'World Bank WDI natural resource rents; CEPII BACI V202601 (2024); Our World in Data / Energy Institute (2024); USGS Mineral Commodity Summaries 2026 (2025 data); FAOSTAT QCL (2024)',
      url: 'https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37',
      license: 'CC BY 4.0; Etalab 2.0; CC BY 4.0; public domain (U.S. Government); CC BY 4.0', asOf: '2026-12-20',
      notes: 'Commodity selector, country-panel Commodities section: production share and rank, exporters and importers (BACI, by value), export composition by HS chapter, commodity share of exports (UNCTAD 60% convention), HHI, resource rents. Excluded from the score on purpose, to avoid double-counting with the Fiscal & external and Geopolitical exposure pillars' },
    { id: 'contagion', name: 'Contagion: exposure matrices (stylized model, informational, never scored)', group: 'Datasets',
      source: 'CEPII BACI V202601 (HS 2022), 2024, from UN Comtrade: full bilateral flows for Trade and six commodities; chokepoint seeds from the What if exposure estimate (§16)',
      url: 'https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37', license: 'Etalab Open Licence 2.0', asOf: '2026-12-20',
      notes: 'W[i][j] = imports of i from j / total imports of i from all partners (rows sum to at most 1; non-UN economies stay in the total). Linear model x = s + αWx. Stylized exposure model, not a forecast: no prices, stocks, rerouting or substitution. Not part of the score' },
    { id: 'replays', name: 'Replays: real past disruptions (informational, never scored)', group: 'Datasets',
      source: 'IMF PortWatch Daily_Chokepoints_Data (daily transits and capacity, 2019 onwards) and disruptions database (event dates); Eurostat nrg_ti_gasm (monthly natural gas imports by partner, million m³); event summaries from the cited pages in data/curated/replays.json',
      url: 'https://portwatch.imf.org/pages/data-and-methodology', license: 'IMF terms of use (free, with attribution); Eurostat: reuse authorised provided the source is acknowledged (modifications stated)', asOf: '2026-12-20',
      notes: 'Observed data shown next to the matching What if scenario, not as a check on it. Figures: baseline (90 days before), event average (or the latest 90 days if ongoing), change in %; Russia share of extra-EU gas imports, same month of 2021, 2022, 2023. Gaps stay gaps. Not part of the score' },
    { id: 'fx_ecb', name: 'Exchange rates: ECB reference rates (informational, never scored)', group: 'Datasets',
      source: 'European Central Bank, euro foreign exchange reference rates (end of day, about 16:00 CET), read through the Frankfurter API v2 pinned to the ECB provider',
      url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
      license: 'ECB: reuse allowed if reproduced accurately and the ECB is cited as the source; modifications must be stated (they are: USD crosses and % changes are computed here). Frankfurter code: MIT', asOf: 'see the Currencies panel header',
      notes: 'End-of-day reference rates, not live or tradable prices. The ECB quotes against the euro: USD/XXX = EUR/XXX divided by EUR/USD. About 30 currencies, exactly the ECB list; a missing rate is shown as not available. Not part of the score' },
    { id: 'fx_bis', name: 'Real effective exchange rates: BIS (informational, never scored)', group: 'Datasets',
      source: 'Bank for International Settlements, effective exchange rates (WS_EER), real, broad basket, monthly (64 economies)',
      url: 'https://data.bis.org/topics/EER', license: 'BIS terms: BIS statistics may be used with the BIS cited as the source (terms at bis.org/terms_conditions.htm)', asOf: 'latest month shown in the Currencies panel',
      notes: 'Hong Kong SAR, Taiwan and the euro area aggregate have no country in this app and are not shown. Not part of the score' },
    { id: 'fx_cofer', name: 'World reserve currency shares: IMF COFER (informational, never scored)', group: 'Datasets',
      source: 'International Monetary Fund, Currency Composition of Official Foreign Exchange Reserves (COFER), world total, quarterly',
      url: 'https://data.imf.org/en/datasets/IMF.STA:COFER', license: 'IMF data portal: cite the IMF (suggested citation on the dataset page); no separate reuse line found', asOf: 'latest quarter shown in the Currencies panel',
      notes: 'World totals only: country data is confidential. Unallocated reserves are reported separately. Context only, not part of any score' },
    { id: 'chokepoints', name: 'Maritime chokepoints (informational, never scored)', group: 'Datasets',
      source: 'IMF PortWatch chokepoints database and daily chokepoint transits (AIS-based; yearly averages 2019–2024 and the last 12 months); dependence estimated from CEPII BACI V202601 (2024) with a curated route model; bordering countries derived from Natural Earth 110m (within 100 km)',
      url: 'https://portwatch.imf.org/',
      license: 'IMF terms of use (free, attribution); Etalab 2.0; public domain', asOf: '2026-12-20',
      notes: 'Layers → Maritime chokepoints & trade routes (one layer). Markers sized by capacity (deadweight tonnes, last 12 months), cyan, with a thin outer ring for the average overall score of bordering UN members. Dependence shares are estimated, not reported. Share of world flow is not available from an open source (the EIA chokepoint page refused automated access). Panama, Cape of Good Hope, Taiwan Strait and Lombok have no dependence estimate. Never part of any score' },
    { id: 'routes', name: 'Trade routes (stylized, informational)', group: 'Datasets',
      source: 'Hand-drawn approximations by the project: waypoint lists along well-known sea lanes, smoothed for display; not from a published route dataset',
      url: 'https://github.com/ymarrakc/world-risk-dashboard/blob/main/web/public/data/routes.json',
      license: 'Project-made (no third-party licence)', asOf: '2026-12-20',
      notes: 'Layers → Maritime chokepoints & trade routes (one layer, together with the chokepoints). Ten main routes with the chokepoints each passes through. Not vessel tracks and not traffic volumes. The Northern Sea Route and the Northwest Passage are seasonal, ice-dependent and still minor in volume (dashed). Never part of any score' },
    { id: 'disruption', name: 'Disruption (what if): exposure estimate, never scored', group: 'Datasets',
      source: 'CEPII BACI V202601 (2024, from UN Comtrade): every bilateral goods flow between UN members, by product class; chokepoint route rules from data/curated/chokepoint_routes.json; the app\'s sanctions data; distances measured on the stylized route lines',
      url: 'https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37',
      license: 'Etalab 2.0 (trade); project-made (route rules and lines)', asOf: '2026-12-20',
      notes: 'Sidebar → Disruption (what if). Exposure = trade assigned to the disrupted chokepoints × the reduction ÷ total trade; countries the route rules cannot place are listed as not estimated (data/disruption/coverage.json), never as 0; network losses = the removed flows. Static 2024 trade shares; no price effects, no rerouting by third parties, no stockpiles. Panama, the Cape, the Taiwan Strait and Lombok have no country estimate. Added days assume 14 knots. An exposure estimate, not a forecast' },
    { id: 'us_states', name: 'US states (information only, never scored)', group: 'Datasets',
      source: 'U.S. Census Bureau Population Estimates (Vintage 2024); BEA GDP by state (SAGDP1), GDP by industry: oil and gas extraction (SAGDP2), per capita personal income (SAINC1); BLS Local Area Unemployment Statistics (seasonally adjusted, public API v1); USDA ERS Farm Income and Wealth Statistics (cash receipts by state: all commodities, corn, soybeans, wheat)',
      url: 'https://apps.bea.gov/regional/downloadzip.htm', license: 'Public domain (U.S. Government works)', asOf: '2026-12-20',
      notes: 'Open the United States: State data in the region legend colors the 50 states and DC; click a state for its panel (values, rank among the 50 states, trend). Ranks and colors use one common year per measure; DC is shown but not ranked; BEA-suppressed values stay missing. Oil and gas is value added in dollars, not production volumes: EIA state production downloads refuse automated access and the EIA API needs a key; NASS QuickStats needs a key. Never part of any score' },
    row('trade_partners', 'Top trading partners (goods)', 'trade partners', 'IMF IMTS (dataset IMF.STA:IMTS), latest year 2025; country partners only; reporter figures first, partner mirror figures flagged; shares of the published World total. Relations-view fill and Geopolitics tab; context only. Hub re-exports (Netherlands, Singapore, Hong Kong SAR, UAE) inflate some shares'),
    row('geometry', 'Country shapes', 'geometry', 'Natural Earth 110m; Morocco clipped at 27°40′N'),
    row('energy', 'Energy mix', 'energy mix', 'Primary energy and electricity shares by source; context only'),
    row('energy_sites', 'Energy sites (power plants)', 'energy sites', 'Top 300 plants per country by capacity; outliers outside the country not plotted'),
    row('disputed', 'Disputed areas overlay', 'disputed areas', 'Western Sahara, Somaliland, Palestinian territories, Kashmir region, Crimea, Northern Cyprus; UN-member borders unchanged'),
    row('regions', 'Sub-national regions and cities', 'admin1 regions + cities', 'Natural Earth admin-1 10m and populated places'),
    row('regional_density', 'Regional population density (US, Canada)', 'regional population density (USA)',
      'US Census Bureau 2020; Statistics Canada Census 2021 (see the next row)'),
    row('regional_density_can', 'Regional population density (Canada)', 'regional population density (CAN)', 'Statistics Canada Table 98-10-0001-01'),
    { id: 'nsgt', name: 'Western Sahara status', group: 'Datasets', source: 'United Nations, Non-Self-Governing Territories', url: NSGT_URL,
      license: 'UN website terms', asOf: NSGT_AS_OF, notes: 'Drawn separately from Morocco; not scored' },
    ...meta.scored_indicators.concat(meta.context_indicators).flatMap((d) => (d.benchmarks ?? []).map((b, i) => ({
      id: `bench-${d.id}-${i}`, name: `Benchmark: ${b.label}`, group: 'Chart reference lines', source: b.source, url: b.source_url,
      license: 'cited page', asOf: meta.generated_at, notes: `${d.label}; reference only, never scored`,
    }))),
  ]
  void ds
  return rows
}

export default function SourcesPage({ ds, onBack }: { ds: Dataset; onBack: () => void }) {
  const rows = sourceRows(ds.meta, ds)
  const groups = [...new Set(rows.map((r) => r.group))]
  const target = window.location.hash.split('/')[2] ?? ''
  useEffect(() => {
    if (target) document.getElementById(`src-${target}`)?.scrollIntoView({ block: 'center' })
  }, [target])
  const stale = useMemo(() => staleByIndicator(ds.countries), [ds.countries])
  return (
    <div className="how sources-page">
      <button className="link-btn back" onClick={onBack}>← Back to the map</button>
      <h1>Sources</h1>
      <p className="lede">Every number in the app comes from one of these sources; each value also carries its own source and as-of date in the data files. Data generated {ds.meta.generated_at}.
        A <span className="badge warn">stale</span> badge counts the countries whose latest value is more than {ds.meta.stale_after_years} years old (shown as such in the app, never filled in).</p>
      {groups.map((g) => (
        <section key={g}>
          <h2>{g}</h2>
          <table className="src-table">
            <thead><tr><th>Name</th><th>Source</th><th>License</th><th>As of</th><th>Notes</th></tr></thead>
            <tbody>
              {rows.filter((r) => r.group === g).map((r) => (
                <tr key={r.id} id={`src-${r.id}`} className={r.id === target ? 'target' : ''}>
                  <td>{r.name}</td>
                  <td>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.source || r.url}</a> : r.source}</td>
                  <td>{r.license || '—'}</td>
                  <td>{r.asOf || '—'}{stale.get(r.id)?.stale ? <span className="badge warn" title={`Latest value more than ${ds.meta.stale_after_years} years old for ${stale.get(r.id)!.stale} of ${stale.get(r.id)!.total} countries`}>stale: {stale.get(r.id)!.stale} of {stale.get(r.id)!.total}</span> : null}</td>
                  <td className="muted">{r.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  )
}
