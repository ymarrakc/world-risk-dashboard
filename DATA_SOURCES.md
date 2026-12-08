# Data sources

Every source was checked with a real request on **2026-12-07/08**. Exact `as_of` dates for each value are in `web/public/data/meta.json` (`sources`) and on every value in `countries.json`.

| Source | What we use | Access | License / terms | Coverage (UN members) | Update frequency | Caveats | Checked on |
|---|---|---|---|---|---|---|---|
| [World Bank Indicators API](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392) | Inflation `FP.CPI.TOTL.ZG`, GDP growth `NY.GDP.MKTP.KD.ZG`, current account `BN.CAB.XOKA.GD.ZS`, reserves `FI.RES.TOTL.MO`; context: unemployment `SL.UEM.TOTL.ZS`, population `SP.POP.TOTL`, GDP `NY.GDP.MKTP.CD` | `api.worldbank.org/v2/country/all/indicator/{code}?format=json&date=2015:2025`, no key | CC BY 4.0 | inflation 181, growth 190, CA 180, reserves 166 | WDI updates several times a year (last 2026-11-11) | Aggregates (WLD, income groups) are filtered out; no data for Taiwan | 2026-12-07 |
| [Worldwide Governance Indicators](https://www.worldbank.org/en/publication/worldwide-governance-indicators) | `GOV_WGI_PV.EST`, `GOV_WGI_RL.EST`, `GOV_WGI_CC.EST`, `GOV_WGI_GE.EST` | World Bank API with `source=3`, no key | CC BY 4.0 | 193 | Annual (2025 data, updated 2026-09-25) | **The old codes `PV.EST` etc. no longer work.** Taiwan is returned with a blank ISO3 code ("Taiwan, China") | 2026-12-07 |
| [IMF World Economic Outlook](https://data.imf.org/en/datasets/IMF.RES:WEO) | Gov. gross debt `GGXWDG_NGDP`; fallbacks `PCPIPCH`, `NGDP_RPCH`, `BCA_NGDPD` | **SDMX 3.0 API** `api.imf.org/external/sdmx/3.0/data/dataflow/IMF.RES/WEO/+/*.{code}.A`, no key | IMF copyright; free reuse with attribution ([terms](https://www.imf.org/external/terms.htm)) | debt 186 | Twice a year (WEO Apr/Oct) | **The DataMapper API returns HTTP 403 (Akamai) to scripted clients**, so we use SDMX instead. Series include projections; years after 2025 are dropped. `TIME_PERIOD` comes back unordered | 2026-12-07 |
| [V-Dem Regimes of the World](https://v-dem.net/) via [Our World in Data](https://ourworldindata.org/grapher/political-regime) | Regime type (closed autocracy … liberal democracy), context only | OWID grapher CSV, no key | V-Dem CC BY-SA 4.0; OWID processing CC BY 4.0 | 172 (no microstates) | Annual (V-Dem v16, March 2026) | OWID uses `OWID_*` codes for historical entities; those are ignored | 2026-12-07 |
| [UN member states](https://www.un.org/en/about-us/member-states) | The scored universe (193) | Web page, parsed | UN website terms | 193 | When membership changes | Blocks user agents containing "python-requests" | 2026-12-08 |
| [Wikidata SPARQL](https://query.wikidata.org/) | ISO3 → English Wikipedia title | Public endpoint, no key | CC0 | 193 | Live | Its "UN member" data is unreliable (historical states; Denmark's membership is on "Kingdom of Denmark"), so it is not used for the universe | 2026-12-07 |
| [Wikipedia REST API](https://en.wikipedia.org/api/rest_v1/) | Page summary (lead extract + link) | `/page/summary/{title}`, no key | CC BY-SA 4.0 | 193 | Live (`as_of` = last revision) | Rate-limits bursts; we pause and back off | 2026-12-08 |
| [Natural Earth admin-0](https://www.naturalearthdata.com/) | 110m country polygons; 50m label points for 28 small states | GitHub raw GeoJSON (`nvkelso/natural-earth-vector`) | Public domain | 165 polygons + 28 points = 193 | Rare | `ISO_A3 = -99` for France, Norway, Kosovo, N. Cyprus, Somaliland (handled) | 2026-12-07 |
| [UCDP](https://ucdp.uu.se/downloads/) | Conflict events (GED 26.1 + candidate GED 2026), conflict list | **API needs a token (HTTP 401)**, so we use the yearly bulk downloads (no key) | CC BY 4.0 | Global | Yearly + monthly candidate releases | See the conflict section once built | 2026-12-07 |

## Checked but not used (deadline scope, CLAUDE.md §11)

| Source | Status on 2026-12-07 | Why not used |
|---|---|---|
| IMF DataMapper API | HTTP 403 (Access Denied) | Blocked; the SDMX API serves the same WEO data |
| UCDP API | HTTP 401, token required | Bulk downloads have the same data without a token |
| Global Sanctions Data Base | Site up, data on request | Access request not feasible in 5 days |
| OpenSanctions | Up; CC BY-NC 4.0 (non-commercial) | Entity-level lists, not country-pair regimes |
| Global Trade Alert | Up; API needs a key | Key not available |
| SIPRI arms embargoes | Up; no API | — |
| ParlGov, V-Party | Up | Ideology is out of scope (first cut in CLAUDE.md §11) |
| Database of Political Institutions (IDB) | HTTP 403 | Blocked |
| Manifesto Project API | Timed out; needs a key | Blocked |
