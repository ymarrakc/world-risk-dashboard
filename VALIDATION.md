# Validation

**Summary (2026-12-08):**
- 155 offline pipeline tests plus the live source-fidelity checks (`pytest -m live`), and 64 front-end tests. All pass.
- Headless-browser checks of transitions, layout and performance at 1024×768 and 1440×900 (below).
- CI runs the offline pipeline suite, the front-end suite and a production build on every push ([`.github/workflows/tests.yml`](.github/workflows/tests.yml)).

```bash
pytest                 # 155 offline tests: parsers, score math, and the shipped data itself
pytest -m live         # 45 live checks: shipped values vs. fresh, uncached source API calls
cd web && npm test     # 64 front-end tests (scoring parity, panel rendering, colors, relations, Sources page)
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

## Four-pillar score (Step 2): what is tested

| Check | How | Result |
|---|---|---|
| Each indicator in exactly one pillar | `test_each_real_indicator_is_in_exactly_one_pillar` | 23 indicators, 4 pillars; WTO disputes not scored |
| Weights normalize; equal defaults | Python and TS tests | 25/25/25/25 |
| Pillar percentiles in [0, 100] and computed from the raw pillar scores | `test_pillars_are_percentiles_of_raw_scores` (real data, average-rank ties) | Pass for all 4 pillars |
| Direction flips | reserves ↑ → risk ↓; debt ↑ → risk ↑; inflation symmetric around 2.5% | Pass |
| Solo pillar = that pillar's percentile | `test_solo_pillar_score_equals…` (Python) and "Solo" (TS, every country, every pillar) | Exact (1e-9) |
| Weights reorder a toy ranking as expected | `test_changing_weights_changes_ranking_as_expected` | Pass |
| Minimum 3 of 4 pillars | Toy test + `test_coverage_and_min_pillars_rule` (real data) | 2 countries insufficient (North Korea, Monaco: 2 pillars each) |
| War not diluted; zero = 0 | `test_war_is_not_diluted`, `test_zero_fatality_country_scores_at_the_bottom…` | Ukraine security = 100; Spain (0 deaths) conflict score 0 and security ≤ 5; Sudan ≥ 80 |
| Peace maps to 0 | `test_peaceful_country_without_sanctions…` | Iceland security = 0 |
| Spillover | `test_bordering_an_active_conflict_gives_spillover` | Poland > 0 (borders Ukraine) and ≤ 50 |
| Missing dependency ≠ 0 | Toy test + real data (10 countries without a dependency sub-score use security alone) | Pass |
| Browser = pipeline | `score.test.ts` | 192/193 overall scores and all ranks identical |
| Regression, old vs new | `test_regression.py` recomputes the biggest movers from the saved 3-pillar snapshot and requires a written reason for each | Median change 15 places over 190 countries |

**Biggest rank changes (3 pillars at 45/35/20 → 4 pillars at 25 each).** Rank 1 = highest risk; "+" = moved toward riskier.

| Country | Old rank | New rank | Change | Why |
|---|---|---|---|---|
| Chad | 31 | 135 | -104 | GDP per capita is no longer scored (final spec: Economic = inflation, growth, unemployment), and its measured unemployment (1.1%) and growth (5.6%) look benign; spillover from Sudan and neighbours gives security 50, not more. |
| Liberia | 51 | 141 | -90 | GDP per capita no longer scored; peace and no sanctions give security 0, and no dependency data exists, so Geopolitical rests on security alone. |
| Kyrgyzstan | 52 | 139 | -87 | At peace with no sanctions (security 0) and a sound fiscal position; GDP per capita no longer scored. |
| Jordan | 107 | 30 | +77 | Spillover from neighbouring conflicts (security 43), unemployment of 16.5%, interest at 18.6% of revenue, and high trade openness and energy imports (dependency 67). |
| Papua New Guinea | 75 | 152 | -77 | GDP per capita no longer scored; no dependency data, so Geopolitical rests on security (30) alone. |
| Sierra Leone | 26 | 99 | -73 | GDP per capita no longer scored; peace (security 0) and no dependency data. |
| Finland | 137 | 72 | +65 | Unemployment of 9.5% and near-zero growth (Economic 94), a fiscal deficit, spillover from Russia (security 37) and an open economy; it ranked low before partly because of its high income, which is no longer scored. |
| Comoros | 97 | 161 | -64 | GDP per capita no longer scored; peace and no sanctions (security 0). |
| Madagascar | 37 | 100 | -63 | GDP per capita no longer scored; peace and no sanctions (security 0). |
| Costa Rica | 139 | 77 | +62 | UCDP records 142 deaths in two non-state conflicts between armed groups in 2025 (security 43), plus high trade openness, energy imports and partner concentration (dependency 66). |

**Final iteration:** Economic is now inflation, growth and unemployment only, so GDP per capita is context. That moves several low-income countries with benign measured unemployment toward safer ranks (Chad, Liberia, Sierra Leone). This is a direct consequence of the specification, reported here rather than adjusted.

Earlier common causes:
- **Countries at peace with no sanctions** lost the old "tie at zero ≈ 41" conflict percentile. Their security score is now 0 (Kyrgyzstan, Serbia).
- **War next door** now counts through spillover (Jordan, Rwanda).
- **The new fiscal indicators:** primary deficits and interest burdens (Kiribati, St Vincent, Bahrain).
- **Equal weights** give governance the same weight as the economy (Turkmenistan, Botswana).

## Declutter and transition fix (Step 1): browser evidence

- **Torn polygons, before and after.** Frames at 0 / 0.3 / 0.6 / 1.0 s after clicking, for USA→Canada, Canada→Brazil and Brazil→Morocco at 1440×900, and USA→Canada at 1024×768: [`docs/validation/transitions/`](docs/validation/transitions/). `BEFORE-FIX_USA-CAN_0.0.jpg` shows the shards. All the after-frames show whole shapes. The cause and the fix are in AGENT_LOG.md.
- **10 countries in a row** (USA, CAN, BRA, MAR, RUS, UKR, CHN, IND, NGA, FRA) at both sizes: 0 console errors, no layout shift in the panel header or score, and the scroll reset to the top every time.
- **Layout** at 1024×768 and 1440×900: no overlaps between the top bar, sidebar, panel and footer; no clipped tabs; the close button works.
- **Performance** (headless Chrome, GPU): load 293 ms; 60 fps rotating, focused and during transitions; 0 long tasks. Click → panel header within 1 frame; → labels 1.46–1.49 s by design (flight + fade). Before/after numbers are in AGENT_LOG.md.
- **Unit tests:** no arc/ring/path layer anywhere in the code; every indicator and every ⓘ link target has a Sources-page row with a source, link and date; polygon transitions are off when the set changes; the region loader caches and cancels.

## Focus mode (final iteration, phase 4)

- **Click gate (unit test):** a double-click never selects, whichever order the browser's `dblclick` and the globe's click callbacks arrive in; a single click still selects.
- **Headless check:** a double-click on the globe with nothing selected selected nothing; a single click entered focus (other countries greyed, "Exit focus" shown); a double-click and Esc each restored the previous view without changing the country.
- **Exit frames** (`docs/validation/transitions/fx_exit_*.jpg`, Canada, 0/0.3/0.6/1.0 s) show whole shapes. Greying is a color change only, so the polygon set never changes on enter or exit.
- **10 countries in a row** at 1024×768 and 1440×900: no console errors, no panel layout shift.

## External benchmark and stability (final iteration, phase 6)

**Benchmark: OECD Country Risk Classification** (valid as of 16 October 2026, [PDF](https://www.oecd.org/content/dam/oecd/en/topics/policy-sub-issues/country-risk-classification/cre-crc-current-english.pdf)).
- The OECD CRC (0 = lowest risk, 7 = highest) is openly published by the OECD. **What it measures:** country credit risk for officially supported **export credits**, i.e. transfer and convertibility risk (the risk that a borrower cannot convert and transfer payments) and cases of force majeure. **It does not measure sovereign default risk**; it is not a sovereign credit rating, so moderate agreement is expected.
- **Coverage:** the current list (valid as of 16 October 2026) has 201 countries, of which 137 carry a 0–7 category. High-income OECD and euro-area countries are not classified. 130 of those also have an overall score here and are compared.
- The rating agencies' sovereign ratings are not openly published as a dataset, so they were not used, and no paid site was scraped. The CRC is a country-risk classification, not a credit rating.
- High-income OECD countries are not classified ("-") and are left out rather than guessed.
- 201 rows parsed, 130 countries compared.

| Spearman ρ with the CRC | Overall | Economic | Fiscal & external | Governance | Geopolitical |
|---|---|---|---|---|---|
| | 0.49 | 0.20 | 0.20 | 0.71 | 0.21 |

![Composite score vs OECD CRC](docs/validation/crc_scatter.svg)

The composite agrees in direction with the OECD classification (moderate correlation). Governance tracks it most closely. The other pillars measure things the CRC weighs differently, such as cyclical conditions, trade dependency and neighbour spillover. **Largest disagreements** (rank-percentile gap):
- The composite places Romania higher than its OECD category (3); its Economic pillar is at the 91st percentile.
- The composite places Mexico higher than its OECD category (3); its Geopolitical exposure pillar is at the 95th percentile.
- The composite places Colombia higher than its OECD category (4); its Economic pillar is at the 83rd percentile.
- The composite places Panama higher than its OECD category (4); its Fiscal & external pillar is at the 86th percentile.
- The composite places Brazil higher than its OECD category (4); its Economic pillar is at the 78th percentile.
- The composite places Antigua and Barbuda lower than its OECD category (7); its Economic pillar is at the 14th percentile.
- The composite places Turkmenistan lower than its OECD category (7); its Economic pillar is at the 5th percentile.
- The composite places Tajikistan lower than its OECD category (7); its Fiscal & external pillar is at the 4th percentile.
- The composite places Liberia lower than its OECD category (7); its Geopolitical exposure pillar is at the 5th percentile.
- The composite places Ghana lower than its OECD category (7); its Economic pillar is at the 33rd percentile.

**Stability: drop one indicator.** Each indicator is removed in turn and the score recomputed: Spearman ρ with the baseline, and the number of countries that move more than 10 ranks.

| Dropped indicator | ρ with baseline | Countries moving > 10 ranks |
|---|---|---|
| conflict_fatalities | 0.927 | 102 |
| neighbor_fatalities | 0.960 | 95 |
| gdp_growth | 0.963 | 69 |
| inflation | 0.966 | 87 |
| unemployment | 0.966 | 70 |
| partner_concentration | 0.967 | 68 |
| energy_imports | 0.970 | 52 |
| current_account | 0.982 | 55 |
| primary_balance | 0.982 | 53 |
| trade_openness | 0.983 | 36 |
| interest_revenue | 0.983 | 43 |
| gov_debt | 0.984 | 38 |
| reserves_months | 0.985 | 47 |
| sanctions_senders | 0.992 | 5 |
| wgi_political_stability | 0.998 | 2 |
| wgi_voice_accountability | 0.999 | 0 |
| wgi_regulatory_quality | 0.999 | 1 |
| wgi_government_effectiveness | 0.999 | 0 |
| wgi_control_of_corruption | 0.999 | 0 |
| wgi_rule_of_law | 0.999 | 0 |
| arms_embargo_senders | 1.000 | 0 |

**Stability: 1,000 weight perturbations** (each pillar weight × U(0.8, 1.2), renormalized):
- median Spearman ρ 0.996 (minimum 0.983)
- median top-20 overlap 95%
- median bottom-20 overlap 95%

The ranking is robust to reasonable disagreement about the weights. It is most sensitive to the conflict-deaths indicator, which drives the security sub-score.

Reproduce: `python -m pipeline.validation.robustness`. Tests: `pipeline/tests/test_validation.py`.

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
13. **Torn polygons on click.** New polygons were animated up from inside the globe. Reproduced with captured frames and fixed (Step 1).
14. **Fade-in never finishing.** The swap effect's cleanup cancelled the fade, so the focus regions stayed transparent and the labels never appeared. Caught by a screenshot.
15. **Mixed UCDP sides.** "Government of Mali, Wagner" would have been read as one government called "Mali, Wagner". Caught by a unit test before it reached the data.
17. **Double-click selected a country.** The globe library reports its clicks after the browser's `dblclick`, so the first gate let a double-click through. Caught by the headless check; the gate now treats two clicks within 260 ms as a double-click.
16. **Wikidata label gaps.** Oslo had only a language-neutral (`mul`) label, so Norway showed no capital; Denmark was dropped by a "sovereign state" filter. Both were caught by output tests.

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
