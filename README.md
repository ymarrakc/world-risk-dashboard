# World Risk Dashboard

A 3D globe that scores the country risk of all 193 UN member states from public macro, fiscal, governance, conflict and trade data, with the source and date on every number.

**Live site:** https://ymarrakc.github.io/world-risk-dashboard/ (press **Demo** in the top bar for a 13-step tour)

![What if: the Strait of Hormuz closed, countries colored by the share of their trade exposed](docs/screenshots/live-demo/1440-step05.png)

What an analyst can do:
- **Compare country risk:** a four-pillar score (economic, fiscal and external, governance, geopolitical exposure) with 176 official ranks, adjustable weights that re-rank live, and each country's drivers, sources and data years.
- **Ask "what if":** close a chokepoint, cut trade or sanction a country and see whose trade is most exposed; set four real past disruptions (Ever Given, Red Sea, Panama drought, EU gas) beside the model estimate.
- **Follow the links:** trade, commodity, energy, sanctions and alliance networks, a contagion model, commodity producers and 30 currencies, all on the same map.

**Validation:** 322 offline Python tests, 469 web tests and headless-browser checks at 1440, 1100, 1024 and 390 px pass on this version; see [VALIDATION.md](VALIDATION.md).

## Limitations

- **Relative scores:** each score is a percentile among countries ("riskier than X% of countries"), so a worldwide deterioration does not move it.
- **Mostly annual data:** indicators are annual and lag by a year or more; values older than 2 years are flagged stale, never filled in.
- **Exposure estimates, not forecasts:** What if, Replays and Contagion estimate exposure from 2024 trade shares; no prices, rerouting or stockpiles.
- **Annual trade flows, not vessel movements:** networks and chokepoint dependence use annual trade data and a route model, not ship tracks.
- Sanctions are scored by severity points per sending authority, not by the scope of each regime; the Fiscal pillar does not capture reserve-currency status; resource rents end in 2021.

> Final project for CSCI-B 490 (Agentic Programming), Indiana University, Fall 2026. **How it works:** [/#/how](https://ymarrakc.github.io/world-risk-dashboard/#/how) · **Sources:** [/#/sources](https://ymarrakc.github.io/world-risk-dashboard/#/sources)

![tests](https://github.com/ymarrakc/world-risk-dashboard/actions/workflows/tests.yml/badge.svg) ![deploy](https://github.com/ymarrakc/world-risk-dashboard/actions/workflows/deploy.yml/badge.svg)

![Globe colored by overall risk](docs/screenshots/01-globe.png)

It combines macro, fiscal, governance, conflict, sanctions and trade-dependency data into a transparent, adjustable four-pillar risk score. Every number carries its source and as-of date; the Sources page lists them all.

## What it does

- **Default screen:** the globe, Color by, search, the Demo button and the legend. Everything else is one click away in the left rail:
  - Map and layers: conflict events, energy sites, maritime chokepoints and routes, rotation, and the **Alliance** picker (grouped blocs with member counts; one state at a time: picking an alliance clears the focused country)
  - Networks, What if, Commodities, Currencies, Ranking and Pillar weights
  - disputed areas are always drawn: subtle light-grey dotted hatching, UN borders unchanged
- **Globe:** colors all 193 UN member states by any measure. That means the overall score, the four pillars, the two geopolitical sub-scores, any indicator or context series, or the 5-year currency change. Risk measures use a yellow → dark-red scale, context measures blue → teal; both are colorblind-checked.
- **Focus view:** clicking a country flies the camera to it. Once the flight ends, its first-level regions fade in, with up to 3 city labels and decluttered region names.
  - US and Canadian regions can be colored by official population density (Census Bureau, Statistics Canada).
  - Western Sahara is drawn and labelled separately, as a UN non-self-governing territory.
- **Relations view:** zoom out or press "World view", and related countries get stripes:
  - "/" for hostile ties: orange = sanctions or arms embargo, red = interstate armed conflict (UCDP).
  - "\\" for cooperative ties: one fixed color per alliance the focused country belongs to (NATO, EU, BRICS, SCO, ASEAN, AU, Arab League; a pale stripe for any other shared bloc; G7/G20 not striped), up to three alternating; a neutral blue for a defence-treaty partner with no shared bloc.
  - Small countries get a solid tint; a one-line tooltip names the ties ("Germany · NATO, EU"; "China · EU sanctions measures (4)"). The legend is dynamic and collapsed by default.
  - There are no arcs or connecting lines.
- **Country panel:**
  - The headline score, the 4 pillar bars (Geopolitical exposure with its two sub-scores) and 5 key facts.
  - The currency line: 1 USD = X, and the 1/5/10-year change.
  - Everything else sits in collapsed sections: more facts, economic profile (main exports, sectors, natural resources, military spending), migration.
  - The Economy, Governance and Exposure tabs use an accordion: one indicator open at a time, with its scale label, position bar, rank, 20-year chart, regional median and cited benchmarks.
  - Explanations live in ⓘ tooltips, which link to the Sources page.
- **Compare mode** (`#/compare/AAA/BBB`, shareable): a "Compare to…" search in the panel header opens two columns with true-scale maps (equal-area projection centred on each country, one shared km-per-pixel, admin-1 regions, capital and three largest cities, a scale bar, "Japan is about 2.3× the size of Tunisia"), aligned rows (overall score and rank, mirrored pillar bars, the nine key numbers with the better side marked, currency, top exports, top energy sources) and a "Between them" strip (sanctions each way, shared blocs, treaties, trade). The pillar sliders stay live, with "▲/▼ vs default" changes; ⇄ swaps the pair.
- **Commodities** (left rail): pick one of ten commodities (crude oil, natural gas, coal, copper, lithium, cobalt, rare earths, wheat, soybeans, maize) to recolor the globe by share of world production, with the top 10 producers and top exporters/importers (rows focus the country) and a "Back to risk score" button. The country panel adds a collapsed Commodities section: top export groups, export concentration (HHI, worded as product spread), resource rents and top-10 producer status; the commodity share leads with the country's position among countries, and UNCTAD's 60% cutoff is a reference line with the count from the data. Rebuild with `python -m pipeline.commodities`. **Informational only:** commodity metrics are excluded from the score on purpose, to avoid double-counting with the Fiscal & external and Geopolitical exposure pillars.
- **Currencies** (left rail, coin icon): the ECB's end-of-day reference rates for about 30 currencies (via the Frankfurter API; **not live prices**) with 1-day, 1-month, year-to-date and 1-year changes, a USD / EUR base toggle, a one-year sparkline and sortable columns; click a row to open the issuing country. Two context cards: the BIS real effective exchange rate of the selected country and IMF COFER world reserve-currency shares. Refreshed on weekdays by its own workflow. Rebuild with `python -m pipeline.fx`. Information only, never scored.
- **Contagion** (Networks view, Contagion button, 2D): if a country or a chokepoint is hit, who is hit next, through which links, and how much? A stylized exposure model, not a forecast: each country passes a share α of its hit on to the countries that depend on it (2024 BACI shares), round by round, with a Cascade (once-only) option. The panel lists the most affected countries with their main channel, spreader and fragility scores, and a "How this was checked" table: four backtests on pre-event matrices agree only weakly with observed disruptions. Shareable with `?ctg=`. Never scored.
- **Starting views:** Trader, Macro and Geopolitics presets in the "View as" control at the bottom right (always visible); each is a normal shareable link. Trader colors the globe by crude oil production with the Commodities panel and the maritime layer; Macro colors by the Fiscal & external pillar with the Currencies panel; Geopolitics opens the Sanctions network with the conflict layer. They only use settings that already exist.
- **Replays** (What if panel, Replays tab): four real past disruptions next to the matching What if estimate. They are Ever Given in the Suez Canal (2021), attacks on shipping in the Red Sea (from Dec 2023, ongoing), the Panama Canal drought (2023–24) and EU natural gas imports from Russia (2021–23). The map is the model estimate. A chart shows what was observed (IMF PortWatch daily transits, Eurostat gas imports) with the event period shaded, a 90-day baseline and a plain "model vs. observed" line. They are shown side by side, not as a check on each other. Shareable with `?replay=` (Copy link). Rebuild with `python -m pipeline.replays`. Information only, never scored.
- **Disruption (what if)** (left rail, lightning icon): close or reduce chokepoints (25 / 50 / 100%), remove countries or blocs from the trade network, cut a pair, or cut a country off from its sanction senders; presets for Hormuz, Suez and Bab-el-Mandeb, Panama drought, a Taiwan Strait blockade, Russia sanctioned and China–US. The globe colors countries by the share of their 2024 trade exposed (or lost), affected routes turn red, alternatives appear in green with added distance and days, and a ranked table exports to CSV. Countries whose route can't be assigned are hatched as "not estimated", with the reason, never shown as 0%. The scenario lives in the URL (`?scn=`). Rebuild inputs with `python -m pipeline.disruption`. **An exposure estimate, not a forecast**; never scored.
- **US states** (open the United States, then State data in the region legend): the 50 states and DC colored by population, GDP, per capita income, unemployment, oil and gas value added or farm cash receipts (Census, BEA, BLS, USDA ERS; public domain). Click a state for its values, rank among the 50 states and a trend chart; the Commodities card shows the top states for crude oil, natural gas, maize, soybeans and wheat. Loaded only when the US is opened. Rebuild with `python -m pipeline.us_states`. Information only, never scored.
- **Maritime chokepoints & trade routes** (one checkbox in the rail's Map and layers panel, off by default; old `?layers=chokepoints` or `?layers=routes` links still turn it on): eleven chokepoints from IMF PortWatch (Hormuz, Suez, Panama, Bab-el-Mandeb, Malacca, Bosporus, Gibraltar, Danish Straits, Cape of Good Hope, Taiwan Strait, Lombok), drawn as cyan markers sized by shipping capacity over the last 12 months, with a thin outer ring showing the average risk of the bordering countries. The same layer draws ten main shipping routes (purple lines with a dark halo; stylized and hand-drawn, not vessel tracks; the Arctic routes are dashed as seasonal). Hovering a chokepoint highlights its routes, and clicking a route highlights its chokepoints. Hover for what passes through; click for the vessel mix, bordering countries' scores and the countries estimated to depend on it. With a country selected, the chokepoints it depends on most get a white ring. Dependence is **estimated** from BACI trade with a route model, not reported; share of world flow is not available from an open source. Rebuild with `python -m pipeline.chokepoints`. Informational only, never scored.
- **Networks** (left rail, off by default): trade, commodity, energy, sanctions and alliance networks drawn as a full-size 2D force-directed graph that replaces the globe ("← Back to globe" returns), with Force / Map position layouts, drag-to-pin, zoom and pan, Reset layout, Absolute / Dependence edge strength, Top K and minimum-strength filters ("showing K of N edges"), click-to-highlight (opens the country panel), and precomputed metrics (weighted degree, partner HHI, betweenness, Louvain communities). Rebuild with `python -m pipeline.networks`. Informational only, never scored; edges are annual flows or recorded relationships, not vessel movements. A **2D / 3D** switch shows the same network in 3D: height = overall risk (unranked below the floor, blocs on top, or off for a pure 3D layout), with orbit, Top view, Side view and Auto-rotate; the 3D view loads on demand (5 KB gzipped on top of the globe's three.js).
- **Analysis tools:**
  - Four weight sliders with "Solo" buttons, which re-score and re-rank live.
  - A sortable, searchable ranking table (Rank 1 = lowest risk, with a flip toggle).

| Focus view (US, regional density) | Relations view (Russia, stripes) |
|---|---|
| ![](docs/screenshots/06-focus-density.png) | ![](docs/screenshots/03-relations-view.png) |

| Economy accordion | Overview: four pillars and economic profile |
|---|---|
| ![](docs/screenshots/02-country-economy.png) | ![](docs/screenshots/07-overview-facts.png) |

| Networks (trade graph) | Disruption: Suez and Bab-el-Mandeb closed |
|---|---|
| ![](docs/screenshots/08-networks.png) | ![](docs/screenshots/09-disruption.png) |

| Compare (Japan and Tunisia, true scale) | Commodities (cobalt) | Maritime chokepoints and routes |
|---|---|---|
| ![](docs/screenshots/10-compare.png) | ![](docs/screenshots/11-commodities.png) | ![](docs/screenshots/12-maritime.png) |

| Currencies (ECB reference rates, BIS REER, IMF COFER) |
|---|
| ![](docs/screenshots/fx-panel-1440.png) |

| Contagion: wheat, origin Russia (stylized model, not a forecast) |
|---|
| ![](docs/screenshots/contagion-wheat-russia-1440.png) |

| "View as" at the bottom right: Macro with Currencies and Japan open |
|---|
| ![](docs/screenshots/personas-dock-country-1440.png) |

| Replay: Ever Given blocks the Suez Canal (model map + observed transits) |
|---|
| ![](docs/screenshots/replays-ever_given-1440.png) |

**Layout:** a slim icon rail on the left holds every panel (Map and layers with the alliance picker, Networks, What if, Commodities, Currencies, Ranking, Pillar weights); one opens at a time, the last one is remembered, and clicking its icon again collapses it. The top bar keeps only Color by and Search. Search, "Compare to…" and the ranking filter also understand common short names, former names and abbreviations (UK, South Korea, Turkey, DRC, Burma); these are for search only and are never displayed. A name that fits several countries ("Korea", "Congo") lists them to choose from, and no match says so. The legend is one chip at the bottom left (click for the full legend). The country panel shows the score, the four pillars and six key facts first, with the rest under "Show more". Controls fade while the globe is dragged.

**Links, navigation and performance:**
- The address keeps the whole view, so a link or a refresh restores it: Color by (`?measure=`), alliance (`?bloc=`), layers (`?layers=conflict,energy,maritime`), Networks tab and mode (`?net=sanctions&mode=dependence`), commodity (`?com=cobalt`), open rail panel (`?panel=fx`), disruption scenario (`?scn=`), replay (`?replay=ever_given`), country and tab (`#/c/FRA/economy`), and compare pair (`#/compare/JPN/TUN`).
- Back and Forward step through the countries you opened. Esc closes the innermost thing first: popup, chokepoint panel, route highlight, zoomed country, then the country panel.
- **Live demo:** the "Demo" button in the top bar runs 13 steps that change the real app (a country, its ties, layers, a what-if scenario, a replay, networks, contagion, commodities, currencies, the ranking and the weights), with Egypt and the Suez Canal as the story (the what-if step closes the Strait of Hormuz, where all but four countries with trade data have an estimate); when it ends, the view you had comes back. A first visit shows a small card that offers it.

  ![Live demo, step 5 of 13: the What if panel with the Strait of Hormuz closed](docs/screenshots/live-demo/1440-step05.png)
- The footer shows when the risk data was built, the date of the currency rates (once they load) and how many values are stale, linked to the Sources page.
- The globe (three.js), charts, Networks graph, Compare and the info pages load on demand: the first download is 147 KB gzipped. `npm run check:bundle` enforces the budget in CI.
- Keyboard: every control is reachable, focus is always visible, ranking rows open with Enter. With "reduce motion" on in the operating system, the globe doesn't rotate or fly and the graph doesn't animate.

**Demo deep links:**
- [Ukraine](https://ymarrakc.github.io/world-risk-dashboard/#/c/UKR)
- [Russia, Geopolitics](https://ymarrakc.github.io/world-risk-dashboard/#/c/RUS/geopolitics) (press "World view")
- [USA, Economy](https://ymarrakc.github.io/world-risk-dashboard/#/c/USA/economy)
- [Geopolitical exposure map](https://ymarrakc.github.io/world-risk-dashboard/?measure=pillar_geopolitical)
- [Sanctions network](https://ymarrakc.github.io/world-risk-dashboard/?net=sanctions)
- [Strait of Hormuz closed](https://ymarrakc.github.io/world-risk-dashboard/?scn=cp.hormuz.100)
- [Japan and Tunisia compared](https://ymarrakc.github.io/world-risk-dashboard/#/compare/JPN/TUN)
- [Sources](https://ymarrakc.github.io/world-risk-dashboard/#/sources)

## How the risk score works

1. **Four pillars, each indicator in exactly one:**
   - Economic: growth, inflation, unemployment, UNDP's Human Development Index, GDP growth volatility (10-year standard deviation).
   - Fiscal & external: debt, primary balance, interest / revenue, current account, reserves; plus three external-debt indicators that count when reported (low- and middle-income countries only).
   - Governance: the 6 WGI estimates.
   - Geopolitical exposure.
2. **Indicators → percentiles (0–100), higher = riskier.** Inflation is scored as its distance from 2.5%.
3. **Geopolitical exposure = ½ security + ½ dependency.**
   - **Security is the *highest* of:** own conflict deaths (log scale, 0 → 0), conflict in land neighbours (capped at 50), and sanction and arms-embargo severity. So a war can't be averaged away.
   - **Dependency is the *average* of:** energy-import, trade-openness and top-partner percentiles (2 of 3 needed). Without dependency data the pillar is unavailable.
4. **Each pillar → a percentile among countries *before* weighting,** so a 25% slider really means 25%.
5. **Overall = the weighted mean of the pillar percentiles** (equal 25% defaults). At least 3 of the 4 pillars and 80% coverage are needed; otherwise it has **thin data** (17 of 193): no official rank; with at least 2 pillars it gets a provisional score, hatched on the overall map, placed against the official ranks ("≈N").

The score measures **vulnerability, not wealth**. Regime type, leaders, alliances, treaties, WTO disputes and military spending are **context only**. Full reasoning: [METHODOLOGY.md](METHODOLOGY.md).

## Validation

322 offline pipeline tests and 469 front-end tests run in CI on every push. Headless-browser checks (`web/scripts/*-browser-check.mjs`) cover transitions, layout at 1440, 1100, 1024 and 390 px, the live demo and performance. Highlights:
- **Exact source fidelity** against fresh API calls (`pytest -m live`).
- **Four-pillar math:**
  - each indicator in exactly one pillar
  - Solo pillar = that pillar's percentile
  - the 3-of-4 rule
  - Ukraine's security sub-score is 100
  - a peaceful island scores 0
  - spillover for Poland
  - missing dependency is never counted as zero
- **Regression:** old vs new ranks, with a written reason for each of the 10 biggest movers.
- **Torn-polygon fix:** transition frames before and after, in [`docs/validation/transitions/`](docs/validation/transitions/).
- **Provenance:** every value has a source and an as-of date, and every indicator shown has a Sources-page entry.

Details, results and known limitations are in [VALIDATION.md](VALIDATION.md).

## Data sources

All sources are free, fetched by the pipeline, and listed with license and as-of date in [DATA_SOURCES.md](DATA_SOURCES.md) and on the in-app Sources page:
- World Bank WDI, WGI and IDS
- IMF WEO
- UCDP GED
- the EU Sanctions Map, OFAC and the UK government
- the WTO
- UNCTADstat
- UN Comtrade
- UN DESA migrant stock
- SIPRI (via the World Bank)
- V-Dem (via OWID)
- Wikidata
- Natural Earth
- the US Census Bureau and Statistics Canada
- official bloc pages
- treaty texts

## Running it locally

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m pipeline.build          # fetch + process everything -> web/public/data/ (first run ~45 min: UN Comtrade is rate-limited; cached after)
pytest                            # offline validation suite
pytest -m live                    # source-fidelity checks against the live APIs
python -m pipeline.validation.rank_changes   # old vs new rank comparison

cd web
npm install
npm run dev                       # http://localhost:5173
npm test                          # front-end tests
npm run build && npm run preview  # production build at http://localhost:4173/world-risk-dashboard/
```

The UNCTAD bulk file is a 7-Zip archive. On Linux, `bsdtar` (`libarchive-tools`) or `7z` is needed to rebuild.

## Repository layout

```
pipeline/fetch/       one module per source (worldbank, wgi, imf, unctad, comtrade, exports, regime, facts, migration,
                      naturalearth, admin1, density, un_members, ucdp, sanctions, trade, alliances, government)
pipeline/transform/   indicators, score (4 pillars), conflict, neighbors
pipeline/validation/  rank_changes (old vs new scores)
pipeline/tests/       pytest suite
data/curated/         UN member list, bloc overrides (SCO, CSTO), treaties
data/validation/      3-pillar score snapshot, rank changes and their reasons
web/src/              React + TypeScript app (react-globe.gl, recharts)
web/public/data/      pipeline output shipped with the site (admin1/ is loaded per country)
```

## How coding agents were used

The project was built mostly by Claude Code working from [CLAUDE.md](CLAUDE.md). It covered the source checks, the pipeline, the tests, the front end and the docs. Every autonomous decision, every self-correction and every change to an existing test is logged in [AGENT_LOG.md](AGENT_LOG.md). Examples:
- diagnosing the torn-polygon bug from captured frames
- catching a fade-in that never finished
- reversing a coverage rule that let North Korea rank 9th

## Roadmap (not done, and why)

- **OPEC+ and BRICS partner countries.** BRICS, ASEAN, the Arab League and OPEC are shipped from Wikipedia membership tables cross-checked with Wikidata (their official pages refused automated reading); OPEC+ has no Wikidata members to cross-check, and Wikipedia has no BRICS partner table.
- **China–Russia, Russia–North Korea and China–North Korea treaties** (tried twice). The primary texts couldn't be fetched (kremlin.ru timeouts and 404s, an MFA redirect). They are listed as "not added" in `treaties.json`. (US–Japan was added in Stage 1.5 from the GRIPS / University of Tokyo treaty database.)
- **Oil/gas fields and coal mines (Global Energy Monitor).** Downloads require registration; the Energy sites layer shows power plants from WRI GPPD only.
- **USGS top minerals.** No verifiable country-level table; the app uses World Bank resource rents instead.
- **Ethnic composition.** No open, cited source with population shares for all countries.
- **Regional population density outside the US and Canada.** No official table matches the drawn regions.
- **Left/right ideology of governments.** Cut early (CLAUDE.md §11).
