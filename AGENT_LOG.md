# Agent log

How coding agents were used to build this project: what I asked, what worked, what I had to correct.

| Date | What I asked | What the agent did | Did I have to correct it? How? |
|---|---|---|---|
| 2026-12-07 | Repo scaffold + master prompt (CLAUDE.md) | Set up structure, docs templates, CI | |
| 2026-12-07 | Source check + P0 plan | Probed every §6 source; found IMF DataMapper 403, UCDP API needs token, WGI codes renamed to `GOV_WGI_*`, Taiwan blank ISO3 in WGI | Chose "UN members only" and "IMF WEO fallback" when asked |
| 2026-12-07 | Step 1: HTTP helper | `pipeline/http.py` with retries, cache, fail-fast on 4xx; 15 tests | No |
| 2026-12-08 | Step 2: country universe | UN list scraped from un.org (193), ISO3 via World Bank names + explicit map; NE join report | First UA contained "python-requests", which un.org blocks; changed to our own plain project UA (not a browser spoof) |
| 2026-12-08 | Steps 3-4: fetchers | World Bank, WGI, IMF SDMX, V-Dem/OWID regime, Wikipedia (via Wikidata titles) | First Wikipedia run lost 18 summaries to rate limiting; added a polite delay + backoff → 193/193 |
| 2026-12-08 | Steps 5-8: score, build, tests | Percentile score, pillars, weights, coverage; `build.py` writes 4 JSON files; output-level tests; live source-fidelity test (45/45 exact matches) | No |

| 2026-12-08 | Front end (P0) | React + react-globe.gl globe, panel, ranking, sliders, About modal, How-it-works page, Pages deploy workflow; vitest parity tests | Agent caught its own bugs with headless-Chrome screenshots (blank page from Vite preview base path; fly-to race on deep links) |
| 2026-12-08 | CI | Pipeline + web jobs | CI failed on pandas 3 (`stack()` keeps NaN); agent pinned `pandas<3` and made the test NaN-safe |
| 2026-12-08 | P1: conflict, sanctions, trade, alliances, leaders | UCDP bulk download; EU Sanctions Map, OFAC, UK lists; WTO data file; official bloc pages + Wikidata; Wikidata leaders; 29 new tests | Agent reviewed its own output and reversed two choices (coverage dilution, trade disputes in the score) |
| 2026-12-08 | Docs | METHODOLOGY, DATA_SOURCES, VALIDATION, README | || 2026-12-08 | UX phase 1: make every number understandable | Scale labels, position bars (world + regional/EU median), "Rank #X of N · better than Y%", charts with axes, benchmarks and regional median, 20-year history, ⓘ tooltips; WGI ± standard error | Kept the scored value window at 2015+ so 20-year history could not change scores; verified 0 differences on all 193 countries |
| 2026-12-08 | UX phase 2: colors | Yellow→dark-red risk ramp (reversed for higher-is-better indicators), blue→teal ramp for context measures, legend shows the risk direction, automated colorblind test | First pick for the conflict points (cyan) clashed with the teal context ramp; the test caught it and magenta was chosen by computing separation against both ramps |
| 2026-12-08 | UX phase 3: country focus view | Lazy per-country admin-1 regions (Natural Earth 10m, simplified), 3 largest cities, region labels, official density for US (Census) and Canada (StatCan), density/plain toggle, closer adaptive zoom | Found that Natural Earth's 110m Morocco polygon overlapped Western Sahara (a pre-existing bug); fixed by clipping at 27°40′N. Headless screenshots cut off the canvas, so a DevTools-protocol script with a real viewport was used instead |

## Decisions made autonomously (logged instead of asked)

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Scored universe = 193 UN members from un.org, not Wikidata | Wikidata "member of UN" returns historical states and misses Denmark (membership is on "Kingdom of Denmark"); un.org is the authority |
| 2026-12-08 | UN members too small for Natural Earth 110m (28, e.g. Singapore, Malta, Pacific islands) are drawn as clickable points at NE 50m label coordinates | Every scored country must be reachable on the map; 50m polygons are too heavy for the globe |
| 2026-12-08 | Kosovo is keyed as `XKX` (World Bank code); NE `KOS` and IMF `KOS`/`UVK` are aliased to it | One join key per entity |
| 2026-12-08 | IMF fallback fills only *absent* World Bank values, never replaces stale ones | Simple, auditable source choice; staleness is flagged instead |
| 2026-12-08 | Source-fidelity test is marked `live` and skipped in CI by default (`pytest -m live`) | Network-dependent; sources update between runs, which would make CI flaky |
| 2026-12-08 | Small states use NE 50m label points; non-UN polygons dark grey with a note | UN-members-only decision applied visually |
| 2026-12-08 | Map color = single-hue blue ramp; raw indicators use 7 quantile bins, scores use equal 0–100 bins | Neutral (no party colors); quantiles keep outliers (Argentina's 220% inflation) from washing out the map |
| 2026-12-08 | Relation arc colors orange / violet / aqua (validated for color-blind separation on the dark surface); UN sanctions drawn as a ring on the target, not 193 arcs | Spec says expand blocs to members; expanding the UN to all members is meaningless |
| 2026-12-08 | Sanctions from sender-published lists (EU Sanctions Map incl. UN regimes, OFAC, UK) rather than a hand-curated JSON | Same effort as curating 20 regimes, but complete per sender and every record has a source URL |
| 2026-12-08 | Exclude regimes whose own title says the country is the injured party (textual rule, reported with reasons) | The EU map files e.g. the blocking statute under "United States" and Ukraine-protection regimes under "Ukraine" |
| 2026-12-08 | Sanctions counted as number of senders, not programs | Avoids rewarding bureaucratic fragmentation (two US Russia programs = one sender) |
| 2026-12-08 | Trade disputes: WTO cases since 2018, both parties, EU cases count for EU members; **context only, not scored** | When scored, Germany's conflict pillar matched Israel's; WTO counts measure litigiousness, not risk |
| 2026-12-08 | Coverage counts only the 9 data-limited indicators | Complete-by-construction conflict counts lifted North Korea (no economic data) to rank 9 |
| 2026-12-08 | UCDP latest complete year (2025) for the score; candidate 2026 data not used | Full-year comparability |
| 2026-12-08 | Ship only blocs verified against an official list (EU, NATO, AU, G7, GCC) or an academic list (G20); withhold BRICS, ASEAN, OPEC, SCO | Their official sites were unreachable and Wikidata was demonstrably wrong for them; never invent data |
| 2026-12-08 | Added a curl fallback for connection-level failures only | The local Python's old LibreSSL is reset by some TLS servers (Canada's G7 page); same honest User-Agent, refusals still fail |
| 2026-12-08 | Leaders from Wikidata P35/P6 shown "per Wikidata, as of date"; ideology cut | CLAUDE.md §11 scope cut; don't fill gaps from model knowledge |
| 2026-12-08 | History extended to 2005 for charts only; scored value still must be from 2015+ (`LATEST_START`) | "Never change the score" + "20-year history": a separate window satisfies both. **Existing test changed:** `test_imf_sdmx_parse_maps_unsorted_time_index_and_drops_projections` asserted 2014 was outside the window; it now asserts 2014 inside and 2004 outside |
| 2026-12-08 | Peer group = EU for EU members, else World Bank region; peer median only with ≥3 reporting peers | North America has 2 UN members, so the US and Canada show the world median only |
| 2026-12-08 | Position bar spans the middle 90% of countries (fixed −2.5..2.5 for WGI, 0–4 / 0–2 for sanction counts) | Full min–max is unreadable for heavy-tailed series (hyperinflation, fatalities); values beyond are pinned with an arrow |
| 2026-12-08 | Ranks: 1 = highest risk (same as the ranking table); "better than Y%" = (rank−1)/(N−1) | One convention across the app; equals 100 − risk percentile without ties (tested) |
| 2026-12-08 | Show WGI standard errors (`GOV_WGI_*.SE`, same year) as ± | The brief asks to note WGI margins of error; showing the published number is more useful than a generic warning |
| 2026-12-08 | Reserves benchmark cited to the IMF Survey 2011 article | The IMF 2011 policy-paper PDF returns 403 to scripted clients, so it could not be verified from here |
| 2026-12-08 | Two ramps: risk (YlOrRd-like) and context (blue→teal) | The brief asks for yellow→red for risk; using it for population or GDP would wrongly suggest "risk" |
| 2026-12-08 | Higher-is-better indicators use the reversed risk ramp; inflation colored by distance from 2.5% | Color always means risk, consistent with the score's direction rules (METHODOLOGY §3) |
| 2026-12-08 | Conflict points changed from amber to magenta | Amber disappears on a yellow-orange map; magenta is ≥8 ΔE from every risk step under all simulated color visions |
| 2026-12-08 | Regional density only for the US and Canada | Only official tables that map 1:1 onto the drawn regions; WorldPop/GPW would need our own zonal estimates (not a published figure) |
| 2026-12-08 | Fly-to altitude 1.02 (40% closer than 1.7) for large countries, down to 0.4 for small ones | A fixed altitude left Morocco or Belgium a few pixels wide, with unreadable labels |
| 2026-12-08 | Labels decluttered in screen space on every camera move (cities first, then the largest regions) | A fixed spacing in degrees can't account for zoom; more labels appear as you zoom in |
| 2026-12-08 | Density colors use fixed breaks 1/5/10/25/50/100 per km² on the context ramp | US and Canada read on the same scale; density is context, not risk |
| 2026-12-08 | Footer given a small dark backing | In the focus view the footer text sat on the colored map and was unreadable |
| 2026-12-08 | Canvas re-measured on resize and after mount | Found while debugging the headless cut-off; it also protects real users who resize the window |

## Audit, 2026-12-08 (start of the declutter + Tier 2 pass)

Checked against every earlier request, in the repo and on the live site (the live bundle hash matched the local Phase 5 build).

| Item | Status | Note |
|---|---|---|
| Scale labels, position bars, "Rank #X of N · better than Y%", ⓘ tooltips | done | Ties are stated ("tied with N others") |
| 20-year charts with axes, reference lines, regional/EU medians | done | Scored value still from 2015+; scores verified unchanged |
| New color scales, legends, colorblind check | done | Automated OKLab/CVD test in `colors.test.ts` |
| Focus view: closer zoom, admin-1, cities, US/Canada density, density/plain toggle | done | Adaptive zoom (≤ 1.02, 40% closer than 1.7) |
| Western Sahara separate | done; labelling **partial** | Separate polygon + tooltip note; no map/panel label yet (Step 1.9) |
| Relations as country coloring, no arcs | done | Arc code and toggle deleted in Phase 5 (a test is added in Step 1) |
| "World view" zooms out to a full globe | done | Altitude 2.35, the full disc is visible at 1440×900 and 1024×768 |
| Legend names the countries behind each tie, with source + date | **missing → fixed now** | `relationParties()`: bloc members grouped as "European Union (27)"; tested |
| Toggle back to risk coloring | done | |
| Phase 5 docs (README, VALIDATION, METHODOLOGY) | **partial** | METHODOLOGY section added now; README/VALIDATION are rewritten after the score change (Step 2) |

## Step 1: declutter, performance, transition fix (2026-12-08)

**Transition bug, diagnosis.** Reproduced headless (USA → Canada → Brazil → Morocco) by capturing frames 0/0.3/0.6/1.0 s after a click (`docs/validation/transitions/`). In the first frame after the click, the US and Canada were broken into shards and their areas went dark.
- **Cause:** the click changed the polygon data set (the US regions out, the Canada regions in) while `polygonsTransitionDuration` was 350 ms. three-globe animates every *new* polygon's altitude up from 0, so for the first frames the new caps sat inside the globe's sphere and only fragments poked through.
- **Second, smaller problem:** the region files loaded and swapped in mid-flight, and the old country's labels stayed on screen.

**Fix:**
- The transition is 0 for any render in which the polygon set changed (`transition.ts`, tested); the hover-lift animation is kept otherwise.
- The click flies the camera first with the current shapes untouched. When the flight ends, the focus layers are swapped in at once and faded in by opacity, with the country's own shape kept underneath until the fade ends.
- Region files load in a Web Worker, are cached per country, are prefetched on hover, and stale loads are cancelled (`AbortController`).
- Labels and tooltips are hidden during transitions and above altitude 1.4.
- The panel resets its scroll on a country change, renders the header and score first, and shows a fixed-height skeleton until the flight ends.

**Measured (headless Chrome on this Mac, GPU/Metal; CPU SwiftShader in brackets):**

| | Before | After |
|---|---|---|
| Load → globe drawn | 300 ms (868) | 293 ms (876) |
| FPS rotating / focused idle | 60 / 60 (11 / 7) | 60 / 60 (12 / 7) |
| Long tasks > 50 ms during clicks | 0 | 0 |
| Click → panel header | n/a | ≤ 1 frame |
| Click → city labels | 22–834 ms, mid-flight, with torn polygons | 1.46–1.49 s by design (1.1 s flight + 0.3 s fade), no artifacts |
| Console errors/warnings | 0 (GPU); SwiftShader-only "GPU stall due to ReadPixels" | same |

The ReadPixels warning only appears under software rendering. It comes from three.js hover picking reading back pixels, and it doesn't appear with a GPU.

**Checks:**
- 10 countries in a row at 1024×768 and 1440×900: no console errors, no panel layout shift, scroll always reset to the top.
- Layout at both sizes: no overlaps, no clipped tabs, the close button works.

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Bloc picker, conflict layer and rotation moved into a "Layers" menu; "How it works" and "Sources" moved to the footer | The brief asks for a default screen with only the globe, measure picker, search and a one-line legend |
| 2026-12-08 | Exactly one legend card: relations, density (US/Canada focus) or the measure legend; the Risk/Relations toggle and "World view" sit inside it | "Only one overlay card on the left at a time" |
| 2026-12-08 | Weights, Ranking and the relations detail collapsed by default, remembered in sessionStorage | As asked; sessionStorage = "for the session" |
| 2026-12-08 | Wikipedia summary, fetcher and tests removed (`pipeline/fetch/wikipedia.py`) | No longer shown anywhere |
| 2026-12-08 | Official languages from Wikidata P37 statements without "applies to part/jurisdiction/valid in place" qualifiers; preferred rank wins | Gives Spanish only for Spain, Russian only for Russia, none for the US. Belgium's three languages are all tagged regional on Wikidata, so they show "not listed at national level" (accurate about the source) |
| 2026-12-08 | Sources page (`#/sources`) built from meta.json; every ⓘ links to its row (a click pins the tooltip so the link is clickable) | Inline source lines removed from panels and charts; provenance kept in the data and tests |
| 2026-12-08 | Western Sahara: map label in the focus view and a click opens an info card citing the UN NSGT list | un.org returns a bot challenge (HTTP 202, empty body) to scripts; the listing was confirmed by web search and the page is cited |
| 2026-12-08 | Slider re-scoring debounced by 120 ms; GlobeView memoized with stable callbacks | Avoids re-rendering the globe on unrelated state |

**Existing tests changed:**
- `stats.test.ts` "every rendered indicator row…" now checks the collapsed accordion line (value + "#X of N") and renders the expanded row for the scale label and full rank text.
- `overview.test.ts` now expects the source behind ⓘ (not inline), no "WTO disputes" in key facts, and no Wikipedia.
- `test_output.py::test_context_carries_provenance` now asserts that no Wikipedia field remains.
- `test_context_parsers.py` lost its Wikipedia parser tests along with the module.

## Step 2: four-pillar score (2026-12-08)

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Security components on an absolute 0–100 scale (log fatalities relative to the worst case; spillover capped at 50; severity points), not percentiles | The brief requires zero → 0, not a tie midpoint. The cap keeps a war next door from ever equalling a war at home |
| 2026-12-08 | Sanction severity = UN 2 + EU/US/UK 1 each (max 5); embargo UN 2 + EU 1 (max 3) | Our sanctions data has no regime-level severity field; a UN regime binds all members, which is a defensible, documented proxy |
| 2026-12-08 | A pillar needs ≥ half of its indicators; dependency needs ≥ 2 of 4 | Avoids a pillar resting on one number; still keeps small states in |
| 2026-12-08 | Land neighbours from Natural Earth 1:50m shared vertices | The 110m layer misses small countries; 50m covers all 193 |
| 2026-12-08 | Top-partner concentration from the Comtrade public preview API (no key), paced and cached | Bilateral data was accessible, so the component is included; 113 countries report partner data |
| 2026-12-08 | Insufficient countries (< 3 pillars) get no overall score at all (was: score shown, rank withheld) | "Else insufficient data"; the browser and pipeline share the rule |
| 2026-12-08 | Unemployment and GDP per capita moved from context into the Economic pillar; the Key facts grid looks them up in both lists | Each indicator in exactly one place |
| 2026-12-08 | Ranking-table note "Rank 1 = highest risk"; the "Exposure" tab (id `conflict`, so deep links keep working) holds the security + dependency groups | The old "Conflict" label no longer described trade dependency |

**Existing tests changed in Step 2:**
- `test_score.py` was rewritten for the 4-pillar toy data. The "coverage and insufficient flag" test is now "coverage counts data-limited indicators", because insufficient is now the 3-of-4-pillars rule.
- `test_output.py`: "pillar is mean of its indicator scores" became "pillar raw scores follow the method" plus "pillars are percentiles of raw scores"; the coverage test became the min-pillars rule; insufficient countries have no overall score.
- `test_p1_output.py`: sanction *counts* became severity *points* (senders still listed in `detail`); bloc counts compare full members only (SCO lists observers and partners separately).
- `test_overview.py`: unemployment and GDP per capita are no longer context indicators.
- `score.test.ts`: weight tests for 4 pillars; a Solo test was added.
- `stats.test.ts`: the rank/percentile identity is checked only for percentile-scored indicators.

## Steps 3–5: Overview key stats, currency, blocs and treaties (2026-12-08)

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | "WTO disputes" removed from Key facts; a collapsed "Economic profile" holds main exports, key sectors, natural resources and military spending | Compact Overview; disputes stay in the Geopolitics tab |
| 2026-12-08 | Main exports from Comtrade HS 2-digit chapters (top 5, % of goods exports) | The Comtrade public API works without a key; WITS returned "NoRecordsFound" |
| 2026-12-08 | Resource rents shown only ≥ 1% of GDP, max 4; USGS skipped | The brief asks for a threshold. The World Bank series ends in 2021 (flagged stale); USGS has no verifiable country table |
| 2026-12-08 | Military spending: latest year only, with SIPRI's credit line | SIPRI fair use requires < 10% of a data set and non-commercial use; the full time series would exceed that |
| 2026-12-08 | Currency: 1 USD = X plus the 1/5/10-year change in the currency's dollar value; the euro and the US dollar get notes; the 5-year measure uses the reversed risk ramp and says it measures stability, not strength | As asked; no ranking by value per unit |
| 2026-12-08 | Blocs: SCO (10 members, 2 observers, 14 dialogue partners as named on the page) and CSTO (6) added from their official pages; BRICS, ASEAN, OPEC, OPEC+ **not added** | Their official pages blocked automated reading (403, DNS failure, CAPTCHA, 307 loop, 402); the rule forbids Wikidata or memory |
| 2026-12-08 | Treaties: only the 3 whose text was read (US–KOR, US–PHL, ANZUS for AUS–USA); China–Russia, Russia–DPRK, China–DPRK and US–Japan listed as "not added" | "Add only what you can verify"; the Russian, Chinese and Japanese government pages were unreachable |
| 2026-12-08 | Main exports fetch moved out of the build (`python -m pipeline.fetch.exports`, cached result read by the build); not shipped this session | Comtrade's public quota ran out after ~250 calls (HTTP 403, Retry-After ~17 min). Waiting would block everything else; the user asked to speed up |

## Final iteration (2026-12-08)

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Phase 1: Economic = inflation, growth, unemployment (GDP per capita back to context); dependency = trade openness (`NE.TRD.GNFS.ZS`, new), partner concentration, energy imports; food imports and export concentration kept as context | As specified; the conflict fix (log scale, 0 → 0) was already in place and is now tested on Spain (≈ 0) and Ukraine (≈ 100) |
| 2026-12-08 | Effect reported, not adjusted: dropping GDP per capita moves Chad, Liberia and Sierra Leone ~100 places toward "safer" | The specification decides what is scored; VALIDATION.md states the consequence |
| 2026-12-08 | Phase 2: rank 1 = least risky everywhere (pipeline, browser, indicators, solvency); one sentence builder `rankSentence()`; ranking table defaults to rank 1 first with a "⇅" flip | As specified. The regression comparison converts back to a riskiest-first position internally, so the saved 3-pillar history stays comparable. **Existing tests changed:** rank direction in test_score/test_output/test_regression/score.test/stats.test |
| 2026-12-08 | Phase 3: WTO disputes removed from the relations palette (France–UK no longer shows as conflict), kept as a neutral count line on the Geopolitics tab | As specified |
| 2026-12-08 | Phase 3: currency-strength rank = 12-month change of annual average official rates (latest year vs the previous), own currencies only, rank 1 = largest gain | Only annual averages are available from the cited source; stated in the tooltip |
| 2026-12-08 | Phase 3: disputed areas from Natural Earth 10m (13 features, 6 groups), hatched + dashed outline via short closed paths, off by default; notes attributed to Natural Earth (+ UN NSGT for Western Sahara) | Hatching with clipped strokes avoids custom WebGL materials. **Existing test changed:** the "no arcs" test no longer bans `pathsData`; a new test requires every path to be a closed outline or a stroke inside an area |
| 2026-12-08 | Phase 3: EAEU added (official page). BRICS, ASEAN, Arab League, OPEC/OPEC+, China–Russia and Russia–DPRK pacts still **not added**: their official/primary pages were unreachable on a second attempt | Never invent; documented in DATA_SOURCES and README Roadmap |
| 2026-12-08 | Western Sahara focus label shown only when the focused country is nearby | It appeared at the globe's edge when Brazil was focused |
| 2026-12-08 | Main exports still pending: Comtrade quota (HTTP 403) on a second attempt | Documented; one command to fill later |
| 2026-12-08 | Phase 4: focus mode = tighter fly-to (0.8 max, 0.32 min altitude), others greyed by color only; exit by double-click, Esc or "Exit focus" restores the camera view from before the selection and keeps the panel; zooming out after exit doesn't auto-switch to relations | As specified. **Existing test changed:** focusAltitude bounds (1.02/0.4 → 0.8/0.32) |
| 2026-12-08 | Click gate: single clicks wait 260 ms; two clicks inside that window = a double-click (cancelled) | The first version relied on the dblclick event, which the globe's click callbacks follow; the headless check caught a double-click selecting Brazil |
| 2026-12-08 | Phase 5: Energy section (OWID mix + net energy imports in the accordion style with the new rank line), "Energy import dependence" in Color by, "Energy sites" layer from WRI GPPD v1.3 (off by default, country view only, top 300, outliers dropped) | GEM requires registration, so oil/gas fields and coal mines were skipped; USGS minerals skipped (no verifiable table) |
| 2026-12-08 | DATA_SOURCES: added the missing "skipped" rows (ethnic composition, USGS, GEM, Comtrade exports) | An earlier edit had silently failed to insert them; found during phase 5 |
| 2026-12-08 | Phase 6: benchmark = OECD Country Risk Classification (open, official), not agency credit ratings | Agency sovereign ratings aren't openly published as a dataset; the brief forbids scraping paid sites. ρ = 0.49 (n = 130) |
| 2026-12-08 | Stability: drop-one (22 runs) and 1,000 ±20% weight perturbations | Median ρ 0.996; top/bottom-20 overlap 95%/95% |

## Fix + alliances pass (2026-12-08)

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Step 1: BRICS, ASEAN, Arab League, OPEC from Wikipedia membership tables × Wikidata P463; the Wikipedia table wins and differences are listed (ASEAN: Wikidata adds Australia; OPEC: Wikidata keeps Angola and the UAE); Palestine flagged; Saudi Arabia shown as BRICS "disputed"; OPEC+ skipped (no Wikidata members to cross-check); BRICS partners not shown (no Wikipedia partner table) | Rule relaxed by the user; never guess |
| 2026-12-08 | Step 2: "Alliance" dropdown (grouped: Military, Economic and trade, Political and regional, Energy; counts as "members + other"), single accent for members and a lighter shade for observers/partners/disputed, everything else greyed; overrides risk, relations and focus coloring until "None"; legend line with name, counts, shades, source + date | As specified. OPEC+ isn't listed because it couldn't be cross-checked |
| 2026-12-08 | Step 4: insufficient = fewer than 3 of 4 pillars OR coverage below 80% (was 3-of-4 only); insufficient countries are grey on every score map and unranked, but their values and a "limited coverage" note stay in the panel | As specified. 17 countries are now insufficient (AND, CUB, DMA, ERI, FSM, GRD, KNA, LIE, MCO, MHL, NRU, PLW, PRK, SOM, SYR, TKM, TUV). **Existing tests changed:** min-pillars rule, extremes (Syria now unranked) |
| 2026-12-08 | Step 5: currency = Wikidata P38 statements without "applies to part" (P518); if all are qualified, the European/metropolitan part | France "euro" (no CFP franc), Netherlands "euro", UK, US, Denmark checked by a test |
| 2026-12-08 | Step 3: Comtrade fetch made quota-safe (incremental cache, stops on HTTP 403 quota and resumes on the next run); the "Main exports" row is hidden when a country has no data | WITS returned an empty response on 2026-12-08, so it couldn't be used as the fallback |
| 2026-12-08 | Step 6: METHODOLOGY limitation (reserve-currency status; US Fiscal = 99); VALIDATION now states the OECD CRC measures transfer/convertibility risk for export credits, not sovereign default, with its coverage | As specified; the earlier "sovereign-risk classification" wording was corrected |


## Four-stage pass (2026-12-08)

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | 1.1 Disputed areas always drawn (checkbox removed): light-grey dotted hatching + thin dashed outline; labels on hover (path tooltip) or close zoom (globe labels hide above altitude 1.4); one permanent legend row; in focus mode strokes on other countries are faint, on the focused country full strength and lifted above its raised shape | As specified. A point-in-polygon locator assigns each stroke to the base-map country it lies on. **Existing test changed:** "off by default" became "always drawn, no checkbox". The focus-only Western Sahara label was replaced by the general disputed-area labels |
| 2026-12-08 | 1.2 Alliance picker moved to the top bar; Layers keeps conflict events, energy sites and rotation. Choosing an alliance exits focus and deselects the country; selecting a country resets the alliance to None | As specified; top bar checked at 1024 and 1440 px (one row, no overlap) |
| 2026-12-08 | 1.3 Overview: header "ISO3 · capital · regime type"; 3×3 grid (population, area, density / GDP, GDP per capita, government debt / life expectancy, unemployment, urban population) each with year + ⓘ; languages line; one-line currency ("name · 1 USD = x · 1y ±y%", 5y/10y and the strength rank in the ⓘ); "More facts" removed; Economic profile / Energy / Migration are `<details>` with a one-line preview whose open state is kept in sessionStorage; export rows use short HS labels (small mapping), the full chapter name in an ⓘ that opens upward | As specified. **Existing tests changed:** overview grid (5 → 9 facts, no "More facts"), currency line format |
| 2026-12-08 | 1.4 Relation stripes drawn as one three.js `LineSegments2` per color (custom globe layer, raycasting off so hover reaches the country) instead of thousands of path objects; stripes are hatched in an east–west-scaled plane (x·cos φ) so they stay at 45° at high latitudes; countries with fewer than 3 stripes (or no 110m polygon) get a solid tint | Performance: 60 fps measured with stripes on (France, US). Fill under the stripes is neutral; Stage 3 will put the trade-share ramp there |
| 2026-12-08 | 1.4 Palette: orange #E69F00 (sanctions/embargo), red #FF4D4D (conflict), NATO #56B4E9, EU #8E7CFF, BRICS #F0E442, SCO #21B58F, ASEAN #E58FDB, AU #4CC38A, Arab League #7FD4FF, other bloc #EDEDED, treaty #8E7CFF | Nine mutually CVD-safe hues don't exist; validated with the dataviz palette checker on every set that can appear in one country's view (EU+NATO; AU+Arab League+BRICS; BRICS+SCO; ASEAN+BRICS; NATO+treaty; ASEAN+treaty): all pass pairwise CVD and normal-vision checks. Hues are reused only between groups that never appear together (EU / treaty; SCO ≈ AU) |
| 2026-12-08 | 1.4 Cooperative = both countries are full members of the bloc (observers, partners, "membership unclear" excluded); treaty stripe only when no bloc is shared | Avoids striping on ambiguous statuses |
| 2026-12-08 | 1.5 Auto-rotate pauses while a country is selected or a panel is open, and resumes after closing (if it was on); BRICS "disputed" now reads "membership unclear" in the legend; US–Japan 1960 treaty added from the GRIPS / University of Tokyo "World and Japan" database (Article V quoted; entry-into-force date not on the page, so left empty) | mofa.go.jp still returned 403. The list stays labelled as tracked treaties (the ⓘ says only treaties read from a primary source are listed) |
| 2026-12-08 | Found, not changed: the Natural Earth 110m base map draws Crimea inside Russia (de facto line), so the disputed-area strokes over Crimea lie on Russia's polygon | Unlisted; reported in the final summary |
| 2026-12-08 | 2.1 HDI verified: UNDP HDR 2026 composite-indices CSV (HDI to 2025, 191 UN members), licence CC BY 3.0 IGO (hdr.undp.org copyright page); published values used, flipped (higher HDI = lower risk). Export concentration therefore not needed as the substitute | As specified; the HDR26 file superseded HDR25 on the download page |
| 2026-12-08 | 2.1 GDP growth volatility = sample std (n − 1) of annual real growth over 2016–2025, ≥ 8 years, from the same growth series (IMF when growth is the IMF fallback; named in the source); history = the same statistic over rolling 10-year windows, so the 20-year chart works | As specified; 188 countries have it. Economic pillar now needs 3 of 5 (unchanged 50% rule) |
| 2026-12-08 | 2.2 External debt stocks / short-term debt / debt service scored as **optional** fiscal indicators: in the mean when present, never in the 3-of-5 core rule or in coverage. Income-group check (mean fiscal pillar percentile, without → with): high income 47.4 → 47.3 (n 63), upper-middle 48.7 → 52.7, lower-middle 49.1 → 51.0, low income 62.1 → 48.9 | Kept: the brief's revert condition (high-income systematically lower) is not met (−0.1). Reported openly: low-income countries look less risky on Fiscal because their external-debt ratios (especially debt service as a share of exports) rank low among reporters. One flag (`EXTERNAL_DEBT_SCORED`) reverts them to context |
| 2026-12-08 | 2.3 Geopolitical pillar unavailable when dependency has fewer than 2 of 3 indicators (was: security alone). 29 countries lack the pillar; 3-of-4 pillars and the 80% coverage rule unchanged; still 176 ranked / 17 insufficient | As specified. **Existing tests changed:** geopolitical raw-score rule, missing-dependency tests (output and unit), pillar composition, coverage (optional indicators excluded); the regression test's cumulative median-move ceiling vs the original 3-pillar snapshot raised 20 → 25 (actual 22, was 17) |
| 2026-12-08 | 2.4 Validation re-run: OECD CRC ρ overall 0.49 → 0.53 (n = 125, both computed on the same countries), Economic 0.20 → 0.33, Fiscal 0.21 → 0.14, Governance 0.69, Geopolitical 0.19 → 0.20; drop-one median ρ 0.992, minimum 0.919 (conflict deaths); 1,000 perturbations median ρ 0.996; browser/Python parity for all 193 | The first draft compared against an older robustness.json (130 countries, before the 80% rule); caught by checking why n changed, and the baseline was recomputed from the pre-Stage-2 output |
| 2026-12-08 | 2.5 Docs refreshed (METHODOLOGY, VALIDATION, DATA_SOURCES, README, How it works, About the score, Sources page): 13 blocs shipped (BRICS/ASEAN/Arab League/OPEC via Wikipedia × Wikidata); sanctions = severity points per sending authority; 80% coverage rule; 17 unranked; coverage counts 19 indicators ("18 of 22" was out of date); relations view described as stripes; reserve-currency limitation kept | As specified. Added an honest note that the Stage 2.3 rule also moves Haiti, Afghanistan, Burundi and Guinea toward safer ranks |
| 2026-12-08 | 3.1 IMF IMTS (IMF.STA:IMTS) via the SDMX 3.0 API: the time filter (`c[TIME_PERIOD]=…`) returned series with no observations, so `lastNObservations=3` is used; 2025 chosen (World totals for 190 UN members, none flagged as estimates). Reporter first, partner mirror where missing (flagged; 101 of 3,775 top-10 flows); IMF staff estimates flagged; DERIVATION_TYPE "M" means "mixed-type data" in the IMF codelist, not mirror, so mirror flags are set by the pipeline itself | As specified; no BACI/WITS fallback needed for the data |
| 2026-12-08 | 3.1 A mirror figure larger than the reporter's own World total is dropped, not capped (6 flows, e.g. Thailand's reported imports from Kiribati = 8× Kiribati's reported exports) | A share above 100% is meaningless; the brief requires shares within 0–100 and forbids inventing data |
| 2026-12-08 | 3.2–3.3 Fill = partner's share of the focused country's total goods trade (7-bin teal ramp, validated: monotone, visible steps, clears the dark surface); top-10 detail + all partners' total shares shipped (533 KB). Geopolitics tab: top 5 partners (exports / imports shares and ranks, mirror badges, year, source) and allies by bloc + tracked treaty partners; UN-member rows fly the globe | Non-UN partners (Taiwan, Hong Kong SAR…) are listed but not clickable (not on the scored map) |
| 2026-12-08 | 4 Compare mode: own Lambert azimuthal equal-area projection (a few lines of math, no new dependency such as d3-geo); main landmass anchored on the country's 110m outline (the admin-1 pieces alone split a main island across prefectures, which first gave Japan 116,000 km² instead of ~370,000); regions kept when their box meets the anchor's box grown 35%; shared km-per-pixel in "True scale"; > 40× pairs get a minimum size and a magnified "not to scale" inset; "better side" marked only for GDP per capita, government debt, life expectancy and unemployment | Japan/Tunisia drawn area ratio 2.37 vs published 2.31 (2.4%); tiny flat world map (4.5) skipped as the first optional cut |
| 2026-12-08 | 3.1 BACI cross-check (V202601 HS22, 2024): top-3 same set 93/190, ≥ 2 shared 168; recorded in DATA_SOURCES and VALIDATION; IMTS kept as shipped data | The download stalled twice; resumed with stall detection |
| 2026-12-08 | Compare page redesign: shared canvas keeps islands and exclaves within one main-landmass size of the anchor (Alaska, Hawaii, Okinawa) and notes "outlying territories not shown" when > 2% of the area is far away (France's overseas departments); disputed areas from the same Natural Earth file drawn dotted | "Do not clip islands or exclaves"; far overseas territories would make a shared equal-area canvas unreadable |
| 2026-12-08 | "N× larger by area" uses the cited World Bank surface areas; when the drawn shapes disagree by > 10% the line says so. World Bank AG.SRF.TOTL.K2 lists Canada at 15,634,410 km² for 2024, ~1.6× the shape (≈ 9.9M); not corrected | Never invent data; the map test checks the rendered ratio against the shapes' own equal-area ratio |
| 2026-12-08 | Geopolitical drill-down: when dependency is missing the note says the pillar is not available (since Stage 2.3 it is never security-only), not "security-only" as the brief's wording assumed | Matches the shipped scoring rule |
| 2026-12-08 | Accent check: accents are never used inside the Between-them cards (only stripe swatches and neutral text). Closest pairs if placed together: teal–AU ΔE 7.2, teal–SCO 9.8, lime–BRICS yellow 10.0 (2.0 protan) | Colors fixed by the brief and by the Relations legend |

## Commodities feature (2026-12-20, branch `commodities`)

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | Export composition from CEPII BACI 2024 (Etalab 2.0) instead of the UN Comtrade API or WITS | The brief allows whichever has a clear licence and reliable bulk access; Comtrade's API hit its quota earlier and WITS returned empty responses; BACI is Comtrade-derived and already used for the trade cross-check |
| 2026-12-20 | "Commodities tab" implemented as a collapsed sidebar card next to Pillar weights and Ranking; the country panel's six tabs unchanged, with a collapsed Commodities section in Overview | The selector recolors the whole globe, so it belongs with the global controls; there is no Relations *tab* in the app (Relations is a legend mode), and it is untouched |
| 2026-12-20 | A selected commodity overrides map coloring (like an alliance highlight); choosing an alliance clears it and vice versa; the focused country's regions are hidden while it is on | One coloring at a time; the US kept its density-colored regions in the first version |
| 2026-12-20 | USGS "—" read as none reported, only "W" as withheld | The dash was mis-decoded; the first build called Germany, Japan and Korea "withheld" for copper |
| 2026-12-20 | Shares stored to 4 significant figures | Rounding to 5 decimals turned tiny real producers (Spain's coal, Cabo Verde's maize) into 0 |

## Networks feature (2026-12-20, branch `networks`)

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | New dependencies: `networkx` (pipeline: Louvain, weighted betweenness) and `d3-force` (graph layout) | Named in the brief (d3-force) / the standard pure-Python graph library, rather than hand-written Louvain and Brandes |
| 2026-12-20 | **Existing test changed:** "no arcs anywhere" now allows arcs only in the Networks layer (`arcsData={props.netArcs ?? NO_ARCS}`) and only while Networks is on; rings and the old relation-arc toggle stay banned | The brief explicitly asks for react-globe.gl arcs, which conflicts with the earlier no-arcs rule; narrowing the test is transparent, while drawing arcs through another layer to dodge it would not be |
| 2026-12-20 | Nodes are UN member states (plus declared hubs: EU, UN Security Council, bloc hubs) | The map's universe; non-UN economies (Taiwan, Hong Kong SAR) are not drawn, which removes their transit flows from the metrics (documented) |
| 2026-12-20 | Ship the 3,000 strongest edges per network; metrics on all edges | Keeps files ≤ 300 KB while "N" stays the true edge count |
| 2026-12-20 | Ego view = top 10 out + top 10 in by the current strength | "Top partners (in and out)" with a fixed, readable size |
| 2026-12-20 | Globe direction shown by a faint-to-solid color taper; graph by arrowheads; opposite flows on different heights / bends | react-globe.gl arcs have no arrowheads |
| 2026-12-20 | First globe build drew arcs far above the globe; altitude lowered to 0.03 + 0.13 × angle; labels enlarged | Seen in the screenshots |

## Networks: graph only (2026-12-20, branch `networks-graph`)

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | Globe-arcs mode removed (toggle, `GlobeView` arc/label props, App arc/node/label code, `arcAltitude`/`angle`); `GlobeView.tsx` and the original strict "no arcs anywhere" test restored from before Networks | As asked; no other feature used arcs (relations use stripes). No new dependency: d3-force was already in the repo |
| 2026-12-20 | The existing `NetworkGraph` was upgraded, not replaced: settle animation (alpha decay 0.05, stops), drag-to-pin, Reset layout, Force / Map position, hover tooltip (risk score, top partners), click = highlight neighbours + open the country panel, background click clears, Back to globe | Smallest change |
| 2026-12-20 | Selecting a country while the graph is shown skips the globe flight (the globe is unmounted); Back to globe flies to it | Otherwise the panel waited forever for a flight that never ended |
| 2026-12-20 | Edge width now log-scaled (×10 = +2 px, $1B 0.5 px … max 6 px); Louvain outlines on by default; arrowheads only for sanctions | As asked; tests updated |
| 2026-12-20 | Fit the layout into the visible area between the sidebar and the country panel; the fit reads size and insets through refs | Screenshots showed the graph hidden behind the panels, then framed for the first render's default size |

## Networks fixes (2026-12-20, branch `networks-fixes`)

| Date | Decision | Why |
|---|---|---|
| 2026-12-20 | Slider state kept per tab and per strength mode (Top K index, min-strength index); each tab starts at its own default; values show their unit ("150 edges", "All (236)", "≥ $1B", "≥ 25% share", "≥ 2 severity pts") | One shared index meant 25% = $10B on Trade and 2 points on Sanctions, which hid the EU, US and UK |
| 2026-12-20 | Alliances and Sanctions default to all edges; Alliances ranking offers Memberships and Betweenness only, and drops the flows footer | Every membership edge weighs 1, so a top-K cut is arbitrary |
| 2026-12-20 | The Commodity tab has its own commodity selection (starts from the Commodities card, never writes back) | Picking a commodity in Networks recoloured the globe after Back to globe |
| 2026-12-20 | The graph canvas is sized to the free area measured from the sidebar, header, footer and country panel, then refitted (`fitView`, 40 px padding, room for the toolbar) on open, edge-set or tab change, Reset layout and resize; Esc first clears the highlight and the panel | Clicking a node shrank the graph under the panel; fixed pixel insets broke at narrower widths |
| 2026-12-20 | Dependence mode ranks by the shown dependence (sum of shares of the edges drawn) | The list showed dollar degree beside a dependence-scaled graph |
| 2026-12-20 | Labels: short names, collision avoidance (focus, hovered, neighbours, hubs first), full name on hover; square = bloc or organization / circle = country legend on Alliances and Sanctions; Commodity empty state lists the six networks and why copper, lithium, cobalt and rare earths have none | As asked |
| 2026-12-20 | **Chokepoints layer** (branch `chokepoints`): IMF PortWatch traffic, derived bordering countries and risk, BACI-based estimated dependence, Layers toggle, side panel, exposure ring. Scoring pipeline untouched | As asked |
| 2026-12-20 | **Guess:** the route groups in `data/curated/chokepoint_routes.json` (which countries sit on each side of each chokepoint) are my judgement, not from a dataset | No open source maps trade to chokepoints; labelled "estimated" everywhere |
| 2026-12-20 | **Guess:** bordering = within 100 km of the PortWatch point | 200 km pulled in Israel, Ethiopia and Portugal |
| 2026-12-20 | **Guess:** no dependence estimate for Panama, Cape of Good Hope, Taiwan Strait and Lombok | Alternative routes too close for a side-based rule |
| 2026-12-20 | **Guess:** land neighbours and intra-EU pairs are excluded from the cross-chokepoint trade | That trade mostly moves by land |
| 2026-12-20 | EIA chokepoint page not used (HTTP 403); share of world flow and the oil/LNG/grain cargo split shown as not available | Don't invent numbers |
| 2026-12-20 | Optional shipping-route lines skipped | The app has a strict no-connecting-lines rule and test; lines would also look like vessel tracks |
| 2026-12-20 | Markers get a dark ring (a white ring for the selected country's top exposures) and shrink to 30% in focus view | Same-ramp markers blended into country fills; degree-sized markers covered the focused country |
| 2026-12-20 | Chokepoint markers: cyan core, white outline, thin outer ring in the risk scale plus a dark edge; "share of world flow" row removed from the tooltip | As asked; the dark edge keeps the ring apart from same-colored countries |
| 2026-12-20 | **Hand-drawn:** the ten trade routes in `web/public/data/routes.json` are approximations I drew as waypoint lists; no published route dataset was used | No open route dataset with a clear licence was used; labelled stylized everywhere |
| 2026-12-20 | **Guess:** the Northwest Passage follows Parry Channel and M'Clure Strait (the deep-water northern variant), not the southern channels | The southern channels are closed in the 110m map shapes |
| 2026-12-20 | **Guess:** the Northern Sea Route runs north of Novaya Zemlya and through a water corridor at about 74.4°N near the New Siberian Islands | Kara Gate and Dmitry Laptev Strait are closed at 110m |
| 2026-12-20 | Routes use the globe's paths layer (as the disputed-area hatching does), not arcs; the land test exempts the Gulf of Suez and the Dardanelles by name | Those passages are filled in by the 110m country shapes |
| 2026-12-20 | Merged "Maritime chokepoints" and "Trade routes (stylized)" into one Layers checkbox and one legend block; `maritimeFromLayers` keeps old `?layers=chokepoints` / `?layers=routes` links working | As asked |
| 2026-12-20 | Route widths are now in screen pixels (2.6 px line, 5 px dark halo, 14 px invisible hit area; 4 / 7 px when highlighted), color #B388FF | Found that three-globe treats a numeric pathStroke as pixels, not degrees: the old 0.38 was sub-pixel |
| 2026-12-20 | Stroke altitudes 0.010 / 0.015 / 0.021 (hit / halo / line), hit area lowest | At 0.001 apart the strokes z-fought and solid routes looked dashed |
| 2026-12-20 | **Disruption ("what if") mode**: chokepoint exposure from BACI trade grouped by the set of chokepoints crossed (max reduction per group, no double count), network removal on all 24,519 flows, presets, URL `?scn=`, CSV, alternatives, ghosted graph | As asked; never scored |
| 2026-12-20 | **Assumption:** the route assignment reuses the curated chokepoint side rules; Panama, the Cape, the Taiwan Strait and Lombok get no country exposure | The rules can't assign them honestly (US two coasts; ships pass either side of Taiwan) |
| 2026-12-20 | **Assumption:** product classes by HS code (oil 2709/2710, LNG 271111, grain ch. 10 + 1201, manufactures ch. 84–96 as the container proxy); values, not tonnage | No open per-chokepoint cargo data |
| 2026-12-20 | **Hand-drawn:** four detour lines (Cape, via Suez for Panama, Lombok–Makassar, east of Taiwan); added days assume 14 knots | Rough, documented; Cape detour checked against commonly quoted Shanghai–Rotterdam figures |
| 2026-12-20 | **Assumption:** "sanctioned" = cut the target's trade with every sender in the app's sanctions data, EU expanded to full members; a removed bloc expands to full members | Traceable to the repo's own data |
| 2026-12-20 | A scenario recolors the globe (pink ramp, distinct from the risk, commodity and route colors) and clears a commodity or alliance coloring; a Panama-only or Taiwan-only scenario keeps the risk map | One coloring at a time; avoids painting "no exposure" where nothing was estimated |
| 2026-12-20 | Removed edges are always drawn ghosted in the graph (largest 60), even below Top K; the open Disruption card scrolls inside the sidebar | Cut Russia edges were otherwise invisible; the card squeezed the Networks panel |
| 2026-12-20 | **Polish pass** (no new scores or measures): code splitting (entry 831 → 124 KB gz; budget checked in CI), full URL state with history entries and Back/Forward, Esc order, grouped Layers menu, labels hide under the UI, short country names, focus styles, reduced motion, keyboard ranking rows, first-visit tour, stale-value count in the footer and Sources badges, How it works and README updated, merged branches deleted, preview.log untracked | As asked |
| 2026-12-20 | A scripted CSS edit replaced an empty string and duplicated a block across styles.css; caught by the build, restored from the previous commit, and a test now guards the stylesheet size and braces | Mistake, fixed |
| 2026-12-20 | **Networks 3D** with three.js directly (no new dependency; react-force-graph-3d would add several packages and draw differently from 2D): lazy chunk 13 KB / 5 KB gz, entry +1 KB gz | Same encoding as 2D, smallest size cost |
| 2026-12-20 | **Assumption:** height = overall score on a linear 0–100 axis; unranked countries on a shelf below the floor and blocs on a shelf above the top (neither has a score, so neither gets an invented height) | As asked: "unranked at a default level" |
| 2026-12-20 | **Assumption:** at most 600 edges in 3D (2D Top K can be "all"); removed edges of a Disruption scenario are always kept | Keeps ~200 nodes smooth |
| 2026-12-20 | **Assumption:** the pure 3D layout (height off) adds a simple vertical force (pairwise repulsion, link springs, centering) to d3-force's horizontal layout instead of adding d3-force-3d | No new dependency |
| 2026-12-20 | Labels are HTML (always face the camera), decluttered by priority (selected, hovered, neighbours, hubs, top 15), faded with depth; scene fog; rendering only when something changes and paused while the tab is hidden | Readability and performance |
| 2026-12-20 | **US states** (information only): Census, BEA (GDP, oil and gas value added, per capita income), BLS (unemployment), USDA ERS (cash receipts); reuses the existing US admin-1 regions; lazy JSON (286 KB) and a lazy state panel chunk | As asked |
| 2026-12-20 | **Not used:** EIA state production (HTTP 403 on downloads, API needs a key) and NASS QuickStats (key) | Asked for approval before any key |
| 2026-12-20 | **Assumption:** oil and gas = BEA value added of NAICS 211 (dollars) as a stand-in for production; crops = ERS cash receipts (dollars) | No keyless volume source |
| 2026-12-20 | **Assumption:** one common period per measure for colors, ranks and shares (a state with an older latest value shows it with its year but is not ranked); ranks among the 50 states, DC shown but not ranked | Avoids mixing years (Iowa's latest wheat value is 2018) |
| 2026-12-20 | **Assumption:** BLS API v1 gives monthly, seasonally adjusted rates for 3 years without annual averages; the latest month is shown and months published as "-" are skipped | Keyless API limits |
| 2026-12-20 | Globe labels are re-checked every second while shown (opening a panel doesn't move the camera) | City labels sat under a just-opened panel |
| 2026-12-20 | **Calm UI pass** (layout and styling only; no feature removed): left icon rail with one panel at a time (remembered; click again to collapse); top bar keeps Color by and Search; layers (grouped checkboxes) and the alliance picker in the Map panel; Networks in the rail; country panel shows score, pillars and six key facts first, the rest under one Show more; one legend chip; tooltips trimmed to two or three lines; Networks labels the top 8 hubs, the zoomed globe the 8 largest regions; one radius and type scale; controls fade while dragging | As asked, one commit per step |
| 2026-12-20 | **Decision:** below 1280 px wide, opening a country collapses the rail panel (without changing the remembered choice) so the two panels never cover most of the globe | Responsive rule |
| 2026-12-20 | **Decision:** the Networks icon switches the graph on and off (like the old top-bar button) and opens its panel; the What if panel holds the Disruption card, the maritime layer toggle stays in Map and layers | Keeps every feature reachable from one place |
| 2026-12-20 | **Decision:** the country-panel snapshot tests were regenerated for the new Overview (six facts, then Show more); they still guard that Commodities and Networks only add their own sections | Intentional layout change |

| 2026-12-20 | **Clarity pass, steps 1-4 done**: caption of what the globe shows, active-mode pill with an x (one coloring mode at a time; fixes commodity-after-scenario), starter cards, scenario headline (top 3) with a flight to the chokepoint and rotation stopped. Steps 5-10 not done (usage limit) | Partial, as reported |
| 2026-12-20 | Currencies panel, Step 0: Frankfurter v2 pinned with `?providers=ECB` (an unknown provider returns `[]`, so the pipeline stops on an empty list). ECB list on 2026-12-18 = 30 codes incl. EUR and USD, so the table shows 29 rows (the base is hidden) | Sources checked before building |
| 2026-12-20 | **Assumption:** the ECB's "about 30" is exactly 30 (incl. EUR and USD); no currency added. BGN is gone from the ECB list (end date 2025-12-31); RUB, ARS, TWD, MAD no longer published | Use exactly what the provider returns |
| 2026-12-20 | BIS needs `Accept: application/vnd.sdmx.data+csv;version=1.0.0` (text/csv returns 0 rows). 64 economies, latest 2026-11. BIS terms page does not contain "no extra charge" or "not investment advice"; quoted as found | Report the license as written |
| 2026-12-20 | IMF COFER: keyless SDMX 2.1 at api.imf.org (`IMF.STA,COFER`), world code G001, `SHRO_PT` shares, latest 2026-Q3. No explicit reuse line, only a suggested citation. `format=sdmx-json` still returned XML, so XML is parsed with the standard library | No new dependency |
| 2026-12-20 | Rates are quoted as units of X per 1 unit of base (USD/JPY = 161.5). **Guess:** your "EUR base = USD base divided by EUR/USD" refers to the inverse quote (base per unit of X); in this quote the identity is `q_eur = q_usd x EUR/USD`, which is what the web test checks | Market convention is more readable for a table |
| 2026-12-20 | Changes are computed in the pipeline for both bases (changes_usd, changes_eur) from the ECB quotes, so the EUR toggle needs no client-side compounding | One definition, in pipeline/fx.py |
| 2026-12-20 | Country mapping: the app's Wikidata currency labels (facts.currency) -> ECB code through a small label table; Zimbabwe left out (seven currencies listed); the euro maps to its users that are EU members (21 euro-area members, from alliances.json) and `other_users` lists AND, MCO, MNE, SMR; HKD has no UN-member country, so its row cannot fly to a country | Euro-area membership is not typed by hand |
| 2026-12-20 | **Guess:** BIS economies HK, TW, XM (euro area aggregate) are the only unmapped codes: Hong Kong and Taiwan are not UN members, so the app has no country for them | Documented and tested exactly |
| 2026-12-20 | Step 1 done: `python -m pipeline.fx` writes `web/public/data/fx/fx.json` (about 70 KB); `pipeline/build.py` calls it at the end of a full build into the real output folder only | Separate file, no score input |
| 2026-12-20 | Step 2 done: pipeline/tests/test_fx.py (23 tests: fixtures for cross rate, sign, reference dates, null reasons, BIS and COFER parsers; the generated file for schema, mapping, unmapped list, share sums, staleness flags and no contact with the score). countries.json and meta.json untouched | Score unchanged; full suite passes |
| 2026-12-20 | Step 3: Currencies rail panel (coin icon, after Commodities) as a lazy chunk (`CurrenciesCard`, 3 KB gz); entry bundle 132 KB gz, budget passes; `check:bundle` now also requires the CurrenciesCard chunk | Keeps the 200 KB entry budget |
| 2026-12-20 | **Guess:** sparklines are a small inline SVG polyline (56x18), not recharts: 29 recharts charts would be heavy and recharts must stay out of the entry chunk | "Existing chart code" is the lazy recharts TrendChart |
| 2026-12-20 | Gains and losses: `CONTEXT_RAMP[5]` and `[2]` (mint and blue) plus a triangle (▲ ▼, a dot for 0.00%); no red/green | Works without color |
| 2026-12-20 | Euro row: opens Germany's panel and flies at altitude 1.9 (a Europe view); members are not highlighted (chose the simpler of the two options you gave) | One click, no new highlight mode |
| 2026-12-20 | HKD row cannot fly: Hong Kong is not a UN member in the app, the tooltip says so | No invented country |
| 2026-12-20 | `?panel=fx` (any rail panel except Networks, which keeps `?net=`): read at start, written when a panel is open; priority net > panel > last remembered | The existing convention only remembered the panel locally |
| 2026-12-20 | fx.json loads when the Currencies panel opens or a country opens (for the one-line ECB rate in the country panel), through a React context; never at start-up | Lazy, like us_states.json |
| 2026-12-20 | **Guess:** the footer shows a separate "N of 3 currency datasets stale" link, added only after fx.json has loaded (the existing count is per country value and is unchanged) | Avoids loading fx.json at start-up just for the footer |
| 2026-12-20 | Step 4: `.github/workflows/fx-refresh.yml`: weekdays 15:30 UTC plus workflow_dispatch; runs only `python -m pipeline.fx` and `pytest pipeline/tests/test_fx.py`, commits `web/public/data/fx/` only if it changed, then starts `deploy.yml` with `gh workflow run` (permissions `contents: write`, `actions: write`) | A GITHUB_TOKEN push does not trigger the deploy workflow |
| 2026-12-20 | **Assumption:** the ECB publishes at about 16:00 CET (15:00 UTC in winter, 14:00 UTC in summer), so 15:30 UTC is after publication all year; TARGET holidays have no new rate, so the run changes nothing | Not checked against the ECB calendar. The workflow has not run on GitHub yet |
| 2026-12-20 | Step 5: `web/scripts/fx-browser-check.mjs` (Chrome DevTools protocol over Node's built-in WebSocket, no new dependency) at 1440 and 1024 px: open the panel, sort by 1Y, switch to EUR, click JPY (Japan opens, globe flies), open Nigeria (no ECB rate), console errors. 30 of 30 checks pass; no console errors | Run against the existing `vite preview` on port 4173 (PID 93897, already running, not started or stopped by me) |
| 2026-12-20 | **Bug found by the screenshots:** the four change cells stacked in one column. Cause: the country panel already had a `.fx-ch { display: inline-flex }` class and the table cells reused the name. Renamed to `.fxp-chg`; the browser check now asserts the cells sit side by side | Unit tests could not see it |
| 2026-12-20 | **Bug found by the screenshots:** at 372 px the 1Y column and the sparkline sat behind a horizontal scroll. The Currencies panel alone is 460 px wide (440 px at 1100 px and below); the caption and legend chip move right of it. Checked: no horizontal scroll and no overlap at both widths | 1Y is a key column |
| 2026-12-20 | Screenshots: docs/screenshots/fx-panel-1440.png, fx-panel-eur-1440.png, fx-japan-1440.png, fx-cards-1440.png, fx-no-ecb-1440.png, fx-panel-1024.png, fx-panel-eur-1024.png, fx-japan-1024.png, fx-no-ecb-1024.png | Listed as asked |
| 2026-12-20 | Score files byte-identical to 798052b (countries.json, meta.json, web/src/__snapshots__, pipeline/transform, pipeline/config.py, score.ts, measures.ts); pytest 231 passed, vitest 279 passed, bundle entry 132 KB gz (budget 200) | Hard rule held |
| 2026-12-20 | Step 6: docs (DATA_SOURCES Currencies table with the ECB, BIS and IMF terms as found; METHODOLOGY §18; VALIDATION section; README feature line, screenshot, rail list and ?panel=; PROGRESS block) | Done |
| 2026-12-20 | Replays, Step 0: PortWatch Daily_Chokepoints_Data runs 2019-01-01 to 2026-12-13 (Cape of Good Hope = chokepoint7). Eurostat nrg_ti_gasm JSON API works with no key, 2019-01 to 2026-11, EU27_2020 aggregate, unit million m3 chosen | Sources checked and reported before building |
| 2026-12-20 | **Corrected date:** Red Sea start 2023-12-16 (your guess Nov-Dec 2023), ongoing, per the IMF PortWatch disruptions database event 1000000 (no end date) | Primary IMF source |
| 2026-12-20 | **Corrected dates:** Panama drought 2023-11-03 to 2024-08-05 (your guess mid-2023 to early 2024), per PortWatch event 1000001; caveat in the app: transits were already cut from July 2023 (Seatrade), so the baseline is not unrestricted | Primary IMF source |
| 2026-12-20 | Confirmed: Ever Given 2021-03-23 to 2021-03-29 (Wikipedia lead, marked last resort; Al Jazeera 29 Mar 2021 for the resumption). Not in PortWatch's disruptions database | No IMF or canal-authority page found |
| 2026-12-20 | **Changed:** the gas replay is "EU natural gas imports from Russia fall", not "pipeline gas": nrg_ti_gasm G3000 includes LNG. 2022 is the calendar year compared (not an event date). The Council of the EU page refused access (HTTP 403) and the Columbia page has no 2022 events, so the summary quotes the Eurostat news item of 22 Feb 2024 | Every sentence from a cited source |
| 2026-12-20 | Gas denominator = extra-EU imports (TOTAL minus imports from the other 27 members), because the EU27 TOTAL partner counts intra-EU flows (Jan 2022: Russia 13.5% of TOTAL, 22.0% of extra-EU) | Your choice was open; my recommendation, labelled in the app |
| 2026-12-20 | Observed: Russia's share of extra-EU gas imports in nrg_ti_gasm is 23.8% in Q4 2021 and 9.0% in Q4 2023, against the 33% and 13% that the Eurostat news item gives from its trade statistics (Comext). Different dataset and measure; both shown with their source, not reconciled | Not forced to match |
| 2026-12-20 | **Assumption:** windows 90 days before and 180 days after (per replay in the curated file); an ongoing event runs to the latest PortWatch day. Step 1: `pipeline/replays.py` writes `web/public/data/replays/replays.json` (194 KB, lazy); no gaps in any PortWatch series in these windows | As asked |
| 2026-12-20 | Step 2: figures defined once in `pipeline/replays.py` (baseline, event_average, change_pct, russia_share) and in METHODOLOGY §19. Results: Ever Given Suez −69.9%; Red Sea (ongoing, latest 90 days) Bab-el-Mandeb −64.8%, Suez −43.0%, Cape +55.9%; Panama −22.8%; Russia's share of extra-EU gas imports in December 24.5% (2021), 8.5% (2022), 9.4% (2023) | The only new numbers |
| 2026-12-20 | **Cut:** the optional gas map. Member data record the arrival country (Italy: Austria, Tunisia, Albania; Austria: all intra-EU), so a member "Russia share" would show 0% for Italy and Hungary, which misleads | First item in your cut order, cut for a data reason |
| 2026-12-20 | Gas chart shows Russia, "Ukraine and Belarus (recorded partners)" and other extra-EU partners separately: 2021 EU27 imports recorded from Ukraine 38 bcm, Belarus 33 bcm, Russia 86 bcm. The dataset does not give the country of production, so nothing is added to Russia | No claim from memory |
| 2026-12-20 | Step 3: What if panel gets a Scenarios / Replays switch (Scenarios = the existing card, unchanged). `ReplaysCard` is a lazy chunk (13 KB gz, recharts shared with the charts chunk); four cards, each with title, dates, one sentence, a source link and Copy link | As asked |
| 2026-12-20 | Opening a replay sets its scenario through the existing scenario state (same exposure map, headline card, table, maritime routes and detours); a replay counts as the scenario mode in `mode.ts`, so commodity, alliance and Color by clear it and it clears them; the pill reads "Replay: TITLE" and its × ends the replay | One coloring mode at a time |
| 2026-12-20 | Caption: "Replay: TITLE (dates). Map = model estimate."; gas: "Replay: TITLE. Observed data only, no model estimate."; **Panama (added):** "No country estimate for this chokepoint; the map shows the risk score", because "Map = model estimate" would be false where the map keeps the risk colors | Caption must match the map |
| 2026-12-20 | URL: opening and closing push a history entry with `?replay=` (and the replay's `?scn=`), so Back and Forward work; a `?replay=` link applies the scenario once the file loads. Closing from the card restores the scenario that was on before; the pill's × or another mode ends the replay without restoring. Copy link copies a clean `?replay=ID` link | As asked |
| 2026-12-20 | **Bug found by the browser check:** a `?replay=` link ended itself on load (the "manual change ends the replay" effect saw the old scenario in the same render). Now it reacts only to an actual change of the scenario | Fixed before commit |
| 2026-12-20 | Chart: daily transits per chokepoint (lines, `connectNulls={false}` so a gap stays a gap), event period shaded, the headline chokepoint's baseline dashed, the figures under it; gas: stacked monthly bars (Russia, Ukraine and Belarus as recorded partners, other extra-EU partners = extra-EU minus the two) and a same-month share table | Existing chart library (recharts), no new dependency |
| 2026-12-20 | Tour (What if step), How it works and the Sources page (`replays` entry) updated | As asked |
| 2026-12-20 | Step 4: `pipeline/tests/test_replays.py` (25 tests: curated fields and dates, scenario grammar, neutral wording, window coverage and gap lists, no NaN, change math on a fixture with a missing day, ongoing = latest 90 days, figures recomputed from the series, gas shares 0–100 and Russia ≤ extra-EU, JSON-stat parser, no imports from score or disruption code, 9 score and Disruption files byte-identical to 696067e); `web/src/replays.test.ts` (15 tests); 3 existing tests updated for the new code (pill × also ends a replay; ReplaysCard is a lazy component allowed to import recharts) | All pass: pytest 256, vitest 294 |
| 2026-12-20 | Browser check `web/scripts/replays-browser-check.mjs` at 1440 and 1024 px: each replay's caption, pill, address, chart, model-vs-observed line and maritime layer; the list; Back and Forward; close restores; Color by ends a replay; Copy link reopens the same replay in a new page. 61 of 61, no console errors. Screenshots: docs/screenshots/replays-{ever_given,red_sea,panama_drought,gas_2022}-{1440,1024}.png and replays-list-1440.png | Headless Chrome refuses clipboard reads, so the check records what the app writes to the clipboard, then opens that link |
| 2026-12-20 | **Changed:** the gas replay's model text now reads exactly "No model estimate for this replay; observed data only." followed by the reason as its own sentence | The browser check caught the merged sentence |
| 2026-12-20 | Step 5: docs (DATA_SOURCES PortWatch daily, disruptions database, Eurostat and the event pages; METHODOLOGY §19 with limits, written in Step 2; VALIDATION with the model-vs-observed table; README feature line, screenshot and `?replay=`; PROGRESS block) | Done |
| 2026-12-20 | Persona presets, Step 0: main at df84ff4; clarity pass part 2 has not landed (StarterCards last changed in 32dc932, Tour in b5f5714). All settings exist: pillar_fiscal "Fiscal & external pillar" (measures.ts), crude_oil (commodities file and profiles list), sanctions (network.ts PICKER), maritime and conflict (LAYERS), commodities and fx (PANEL_IDS). The three addresses open the described views in headless Chrome with one pill each and no console errors | Checked before building |
| 2026-12-20 | Step 1: `web/src/personas.ts` (PERSONAS, personaState, personaSearch) and 6 tests. Addresses: Trader `?layers=maritime&com=crude_oil&panel=commodities`, Macro `?measure=pillar_fiscal&panel=fx`, Geopolitics `?layers=conflict&net=sanctions` (writeSearch + withPanel output). No ?persona= parameter | Same URL language as the app |
| 2026-12-20 | **Guess:** crude oil is the best default commodity for Trader (the starter card most people know) | As recommended |
| 2026-12-20 | Trader line kept as given, without "Currencies are in the rail." (the line is already 79 characters; the Currencies icon is visible in the rail) | Short line |
| 2026-12-20 | Rejected (not built): Currencies as the Trader panel (only one panel open; Currencies does not color the globe); "Trade" and "Shipping" layers (do not exist: Trade is a Networks tab, shipping is the Maritime layer); fx_change_5y as Macro's Color by (context, not scored; pillar_fiscal is the more useful start); relations stripes as a Geopolitics globe view (exist only for one selected country). Alternative for Geopolitics, not built: globe with bloc=NATO and the conflict layer | Logged as asked |
| 2026-12-20 | Neutral-wording guard: the replay word list lives in the Python tests only, so personas.test.ts keeps its own short list (aggression, aggressor, justified, unjustified, rogue, regime, terror, evil, hostile, enemy) | Logged as asked |
| 2026-12-20 | Step 2: `runPersona(id)` in App.tsx next to runStarter: hides the starter cards, clears the mode (clearMode), the country, a replay, a scenario and Networks (if the preset does not use it), resets commodity, alliance and Color by, sets the three layers on or off, then sets the preset with the existing setters; Networks goes through the rail button's path (setNetworksOn, setEgo, setNetCommodity, setRailPanel('networks')). The address is written by the existing writeSearch and withPanel effects | No address written by hand |
| 2026-12-20 | A Networks preset also resets the Networks view settings it would otherwise inherit (strength mode absolute, 2D, height = risk) so the address equals personaSearch; the stored 2D/3D preference is not changed | Same link for everyone |
| 2026-12-20 | **Guess:** a preset uses replaceState like the rest of the view state, so Back does not undo it (closing an open country still pushes its own `#/` entry, as today) | As specified; not changed to pushState |
| 2026-12-20 | **Guess:** no Copy link next to each persona; the address already holds the view | Not worth the space |
| 2026-12-20 | Step 3: "Start as" row in the Start here cards (option 1): three small pill buttons (Trader, Macro, Geopolitics), each with its who line as `title` and `aria-describedby` (a screen-reader-only span), and one line of small text under the row showing the hovered or focused preset's line (Trader by default). The four starter cards are unchanged; 8 CSS rules added; visible focus ring | As specified |
| 2026-12-20 | **Bug found by the screenshot:** the highlighted button sat 4 px low because the class name `.hint` clashed with an existing global `.hint` (top margin). Renamed to `.persona-on` | Fixed before commit |
| 2026-12-20 | Tour: unchanged. It has no step that points at the Start here cards (steps target the top bar and rail icons), so no half sentence was added | As specified |
| 2026-12-20 | How it works: a "Starting views" item lists the three presets, what each sets, and that they only use existing settings and never change the score | As specified |
| 2026-12-20 | Step 4: `web/scripts/personas-browser-check.mjs` at 1440 and 1024 px, clean local storage: the Start as row (no overlap with the caption, legend chip or cards); each preset's address (parameters of personaSearch), panel (Networks with the Sanctions tab for Geopolitics), one pill and the caption exactly as mode.ts writes them, layers, and no country, scenario or replay; each preset's link in a fresh page; switching Trader → Macro → Geopolitics → Trader; from a busy state (Hormuz scenario and France open, then Start here, then Macro). 93 of 93, no console or page errors | Run against the existing vite preview on port 4173 |
| 2026-12-20 | **Guess confirmed:** the conflict layer stays on (in the address) while Networks hides the globe; the caption and pill show Networks only, with no extra legend, so it was kept | Checked in the browser |
| 2026-12-20 | Screenshots: docs/screenshots/personas-cards-{1440,1024}.png and personas-{trader,macro,geopolitics}-{1440,1024}.png. vitest 301, pytest 256, bundle entry 134 KB gz; `git diff --stat df84ff4 -- web/src/score.ts web/src/disruption.ts pipeline/ web/public/data/ web/src/__snapshots__/` is empty; score, regression and disruption tests pass | Score untouched |
| 2026-12-20 | Step 5: docs (README feature line and screenshot, VALIDATION block, METHODOLOGY §6 sentence, PROGRESS block) | Done |
