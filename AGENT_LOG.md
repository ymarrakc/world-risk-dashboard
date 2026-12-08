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
