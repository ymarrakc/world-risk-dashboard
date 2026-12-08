# Validation

**Summary:** 152 pipeline tests (107 offline + 45 live source-fidelity checks) and 16 front-end tests, all passing on 2026-12-08. CI runs the offline pipeline suite, the front-end suite and a production build on every push ([`.github/workflows/tests.yml`](.github/workflows/tests.yml)).

```bash
pytest                 # 107 offline tests: parsers, score math, and the shipped data itself
pytest -m live         # 45 live checks: shipped values vs. fresh, uncached source API calls
cd web && npm test     # 16 front-end tests (browser scoring parity, data loading, color scales)
```

Most tests run against **the JSON the app actually ships** (`web/public/data/`), not toy data. If a rebuild introduces a bad value, a broken join or an unsourced record, the suite fails.

## What is tested

| Check | What it verifies | How | Result |
|---|---|---|---|
| **Source fidelity** | Shipped values equal the source | `test_source_fidelity.py` (`-m live`): for USA, BRA, NGA, IND and DEU, each of the 9 API-sourced scored indicators is re-fetched from the World Bank, WGI or IMF API with the cache bypassed, and compared **exactly** (`==`, no tolerance) | **45/45 exact matches** |
| **Join integrity** | Every polygon ↔ a record, every record ↔ a shape | `test_output.py`: polygon ISO3 codes must be UN-member records or appear on an explicit, reviewed list of 12 unscored territories; all 193 records must have a polygon or a small-state point | 165 polygons + 28 points = 193/193. 0 unexplained mismatches |
| **Natural Earth `-99`** | France and Norway don't silently drop off the map | `test_natural_earth_minus99_cases_are_caught_and_resolved` + unit tests on `resolve_natural_earth_iso3` | FRA and NOR resolved via `ISO_A3_EH`; Kosovo, N. Cyprus and Somaliland via `ADM0_A3` |
| **Score math** | Percentiles in [0, 100]; ties; outlier robustness | `test_score.py` | Pass. Changing one value from 4 to 4000 leaves all percentiles unchanged |
| **Direction flips** | Higher = riskier everywhere | Raising reserves lowers risk; raising debt raises it; inflation is symmetric around 2.5% | Pass |
| **Weights** | Sum to 1; reordering works; missing pillars skipped | Weights normalize; economics-heavy and governance-heavy weights reorder a two-country example as expected; a missing pillar is re-normalized away, never treated as zero | Pass |
| **Missing values** | Pillar means skip NaN; coverage threshold | NaN is skipped (not 0); a country below 60% coverage is flagged and unranked; complete-by-construction indicators don't inflate coverage | Pass. 3 countries insufficient (CUB, MCO, PRK) |
| **Output consistency** | The shipped numbers agree with each other | On the real data: overall = weighted mean of the pillars; pillar = mean of its indicator scores; ranks are ordered by overall; coverage and insufficient flags agree | Pass for all 193 |
| **Browser = pipeline** | The live re-scoring in the browser matches Python | `web/src/score.test.ts` recomputes every overall score and rank from the pillars in TypeScript | 193/193 equal (to 1e-9); ranks identical |
| **Provenance** | Nothing shown without a source | Every non-missing value has `value`, `year`, `source`, an https `source_url` and an `as_of` date; every IMF-fallback value is labelled IMF; every entry in the sources list has a license | Pass |
| **Staleness** | Old series are flagged | `stale` ⇔ run year − value year > 2, checked on every value; the count matches `meta.json` | **63 stale values flagged** (e.g. Gabon current account 2015, DR Congo inflation 2016, Myanmar reserves 2019) |
| **Relations data** | Well-formed sanctions, embargoes and disputes | Every record has valid ISO3 or bloc codes, type and status, an https source and an `as_of` date; no duplicate ids; senders limited to UN/EU/USA/GBR | 237 relations pass; 38 regimes excluded, each with a stated reason |
| **Neutrality guards** | Injured-party regimes aren't shown as sanctions *on* that country | No sanction relation targets Ukraine; the EU blocking statute is not shown as an EU sanction on the US; the textual exclusion rule is unit-tested | Pass |
| **New sanctions programs** | Nothing is silently dropped | `unclassified` must be empty: a new OFAC or UK program fails the build tests until someone classifies it | Pass (0 unclassified) |
| **Alliances** | Member counts match each organization's official list | Shipped blocs must be verified; member count = the official stated count where the page states one (NATO 32, AU 55); expected counts EU 27, NATO 32, G7 7, GCC 6, AU 55; unverifiable blocs aren't shipped | Pass. 6 blocs shipped, 4 withheld (BRICS, ASEAN, OPEC, SCO) |
| **Conflict data** | No events lost in aggregation | 1° cells sum exactly to the country totals (245,464 fatalities in 2025); every UCDP country name maps to an ISO3 code or the build fails | Pass |
| **Sanction counts** | The score input matches the relations shown | Each country's `sanctions_senders` equals the distinct active senders in `relations.json` | Pass for all 193 |
| **HTTP layer** | Blocked sources fail loudly | 401/403/404 are never retried or cached; 429 and 5xx back off; an HTML error page served with status 200 is rejected; the curl fallback only follows connection-level failures | Pass |
| **Front end** | The app builds and loads all data | Every JSON file in `public/data` parses and has the fields the UI reads; every map measure yields a number or null for every country; every country gets a map anchor; `npm run build` in CI | Pass. A headless-Chrome screenshot was also checked after each UI change |

## Bugs and data problems caught by validation

These were found by the checks above, or by inspecting the output, while the project was being built. None was found by luck.

1. **pandas 3 behavior change (CI).** CI installs the latest pandas; locally it's 2.3. `DataFrame.stack()` in pandas 3 keeps NaN values, so the "all scores within [0, 100]" test failed on countries with a missing pillar. Fix: pinned `pandas<3` and made the assertion NaN-safe.
2. **Coverage dilution.** After adding the conflict pillar, North Korea had *no* economic data but ranked 9th, and Monaco ranked as the least risky country on one economic indicator. The always-present conflict counts had pushed everyone above 60% coverage. Fix: coverage counts only data-limited indicators, with a regression test.
3. **Trade-dispute distortion.** Germany's conflict pillar came out roughly equal to Israel's, because EU-level WTO disputes count for every EU member. Trade disputes were moved to context only (METHODOLOGY §7).
4. **The EU sanctions map's "country" is not the target.** The EU blocking statute is filed under the United States, and five regimes protecting Ukraine are filed under Ukraine. Without the exclusion rule, the map would have shown "EU sanctions on Ukraine". This is now tested.
5. **Wikidata was wrong for 6 of 10 blocs.** Against the official pages, it missed the Netherlands (EU, NATO), Denmark (NATO) and 3 GCC members, still listed Angola in OPEC and Australia in ASEAN, and lacked Iran and Belarus in the SCO. The official-list cross-check caught all of these. Blocs that couldn't be verified are withheld.
6. **Wikidata's UN membership list** returns 192 current members plus historical states (Denmark's membership sits on "Kingdom of Denmark"). We switched to un.org, and a test asserts exactly 193.
7. **Renamed WGI codes.** `PV.EST` and the other old codes now return "Invalid value"; the current codes are `GOV_WGI_*.EST`. Found by the day-1 source check.
8. **Unsorted IMF time index.** The SDMX `TIME_PERIOD` list is not in year order, so mapping observations by position would have mislabelled years. The parser maps by index, and a fixture test pins it.
9. **Taiwan's blank ISO3 in WGI**, and **France and Norway's `-99` in Natural Earth.** Both are caught by unit tests and the join report.
10. **Wikipedia rate limiting.** The first run silently lost 18 of 193 summaries. Coverage reporting caught it; the fix was a polite delay plus backoff, giving 193/193. (The Wikipedia summary was later removed in the declutter pass.)
11. **Blank page in production preview.** Vite's preview mode used base `/`, so assets 404'd under `/world-risk-dashboard/`. Caught by the headless-browser screenshot check.
12. **Fly-to race.** Deep links selected the country before the globe was ready, so the camera never moved. Caught by a screenshot; fixed by gating on globe readiness.

## Known limitations

- **Percentiles are relative.** If every country deteriorates, scores don't move, and the size of the gaps between countries is lost.
- **Mixed vintages.** Latest years differ by country and source; 63 values are stale (flagged, still used). IMF values for 2025 may be staff estimates.
- **The IMF fallback** (20 values) fills only *absent* World Bank values. It never replaces stale ones.
- **Sanctions are counted by sender, not by severity**, and US and UK arms embargoes aren't captured. Sanctions start dates aren't available in machine-readable form and are left empty.
- **Blocs:** BRICS, ASEAN, OPEC and the SCO are withheld because no official list could be fetched. They can be added through `data/curated/alliances_overrides.json`, with a source.
- **Leaders** are whatever Wikidata says on the build date. They may lag events and are labelled as such.
- **UCDP conventions are followed** (e.g. events in the Palestinian territories are coded under Israel), and fatality counts are UCDP's "best" estimates.
- **The source-fidelity check** covers 5 countries × 9 API indicators. Derived conflict indicators are checked for internal consistency instead (sums and counts against the shipped relations and events).
- **Python version:** the local environment is Python 3.9, while CI uses 3.11. The code is written to run on both.
