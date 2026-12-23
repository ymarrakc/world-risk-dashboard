# Validation

**Summary (2026-12-22, ship blockers):**
- 322 offline pipeline tests (110 live checks deselected; run them with `pytest -m live`) and 473 front-end tests. All pass.
- Headless-browser checks (`web/scripts/*-browser-check.mjs`) at 1440, 1100, 1024 and 390 px: layout, the live demo, legend, personas, currencies, replays, contagion (results in the sections below and in "Ship blockers").
- The first summary (2026-12-08) counted 176 pipeline and 95 front-end tests; the sections below keep each feature's results as they were recorded.
- CI runs the offline pipeline suite, the front-end suite and a production build on every push ([`.github/workflows/tests.yml`](.github/workflows/tests.yml)).

```bash
pytest                 # 322 offline tests: parsers, score math, and the shipped data itself
pytest -m live         # 110 live checks (45 in the first build): shipped values vs. fresh, uncached source API calls
cd web && npm test     # 473 front-end tests (scoring parity, panel rendering, colors, relations, Sources page, demo, layout)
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
| **Missing values** | Pillar means skip NaN; coverage threshold | NaN is skipped (not 0); a country below 60% coverage is flagged and unranked; complete-by-construction indicators don't inflate coverage | Pass. 17 countries insufficient in the current build (80% coverage and 3-of-4 pillars rule; 3 in the first build: CUB, MCO, PRK) |
| **Output consistency** | The shipped numbers agree with each other | On the real data: overall = weighted mean of the pillars; pillar = mean of its indicator scores; ranks are ordered by overall; coverage and insufficient flags agree | Pass for all 193 |
| **Browser = pipeline** | The live re-scoring in the browser matches Python | `web/src/score.test.ts` recomputes every overall score and rank from the pillars in TypeScript | 193/193 equal (to 1e-9); ranks identical |
| **Provenance** | Nothing shown without a source | Every non-missing value has `value`, `year`, `source`, an https `source_url` and an `as_of` date; every IMF-fallback value is labelled IMF; every entry in the sources list has a license | Pass |
| **Staleness** | Old series are flagged | `stale` ⇔ run year − value year > 2, checked on every value; the count matches `meta.json` | **1,203 of 8,459 values flagged** in the current build (`meta.json`; 63 in the first build), e.g. Gabon current account 2015, DR Congo inflation 2016, Myanmar reserves 2019 |
| **Relations data** | Well-formed sanctions, embargoes and disputes | Every record has valid ISO3 or bloc codes, type and status, an https source and an `as_of` date; no duplicate ids; senders limited to UN/EU/USA/GBR | 237 relations pass; 38 regimes excluded, each with a stated reason |
| **Neutrality guards** | Injured-party regimes aren't shown as sanctions *on* that country | No sanction relation targets Ukraine; the EU blocking statute is not shown as an EU sanction on the US; the textual exclusion rule is unit-tested | Pass |
| **New sanctions programs** | Nothing is silently dropped | `unclassified` must be empty: a new OFAC or UK program fails the build tests until someone classifies it | Pass (0 unclassified) |
| **Alliances** | Member counts match each organization's official list | Shipped blocs must be verified; member count = the official stated count where the page states one (NATO 32, AU 55); expected counts EU 27, NATO 32, G7 7, GCC 6, AU 55; unverifiable blocs aren't shipped | Pass. 6 blocs shipped, 4 withheld (BRICS, ASEAN, OPEC, SCO) |
| **Conflict data** | No events lost in aggregation | 1° cells sum exactly to the country totals (245,464 fatalities in 2025); every UCDP country name maps to an ISO3 code or the build fails | Pass |
| **Sanction counts** | The score input matches the relations shown | Each country's `sanctions_senders` equals the distinct active senders in `relations.json` | Pass for all 193 |
| **HTTP layer** | Blocked sources fail loudly | 401/403/404 are never retried or cached; 429 and 5xx back off; an HTML error page served with status 200 is rejected; the curl fallback only follows connection-level failures | Pass |
| **Front end** | The app builds and loads all data | Every JSON file in `public/data` parses and has the fields the UI reads; every map measure yields a number or null for every country; every country gets a map anchor; `npm run build` in CI | Pass. A headless-Chrome screenshot was also checked after each UI change |

## Four-pillar score: what is tested

| Check | How | Result |
|---|---|---|
| Each indicator in exactly one pillar | `test_each_real_indicator_is_in_exactly_one_pillar` | 26 indicators (3 optional), 4 pillars; WTO disputes not scored |
| Weights normalize; equal defaults | Python and TS tests | 25/25/25/25 |
| Pillar percentiles in [0, 100] and computed from the raw pillar scores | `test_pillars_are_percentiles_of_raw_scores` (real data, average-rank ties) | Pass for all 4 pillars |
| Direction flips | reserves ↑ → risk ↓; debt ↑ → risk ↑; inflation symmetric around 2.5%; **HDI ↑ → risk ↓** (`test_hdi_is_flipped…`) | Pass |
| GDP growth volatility formula | `test_volatility_is_the_sample_std_of_a_known_series` (n − 1, 2020 included) and `test_volatility_needs_8_of_the_10_years` | Pass |
| Optional indicators (external debt) | `test_optional_indicators_count_when_present_but_not_toward_the_core_rule` (in the mean when present; not in the 3-of-5 rule or coverage) | Pass |
| Solo pillar = that pillar's percentile | `test_solo_pillar_score_equals…` (Python) and "Solo" (TS, every country, every pillar) | Exact (1e-9) |
| Weights reorder a toy ranking as expected | `test_changing_weights_changes_ranking_as_expected` | Pass |
| Minimum 3 of 4 pillars and 80% coverage | Toy test + `test_coverage_and_min_pillars_rule` (real data) | 17 countries insufficient (shown grey, values kept in the panel) |
| War not diluted; zero = 0 | `test_war_is_not_diluted`, `test_zero_fatality_country_scores_at_the_bottom…` | Ukraine security = 100; Spain (0 deaths) conflict score 0 and security ≤ 5; Sudan ≥ 80 |
| Peace maps to 0 | `test_peaceful_country_without_sanctions…` | Iceland security = 0 |
| Spillover | `test_bordering_an_active_conflict_gives_spillover` | Poland > 0 (borders Ukraine) and ≤ 50 |
| Missing dependency ≠ 0, and no "security alone" fallback (Stage 2.3) | Toy test (`test_geopolitical_pillar_needs_dependency`) + real data (`test_missing_dependency_is_not_zero`) | 29 countries have no Geopolitical pillar; none is scored on security alone |
| Browser = pipeline | `score.test.ts` (parity for all 193 countries) | Every overall score (1e-9) and every rank identical |
| Regression, original 3-pillar snapshot vs now | `test_regression.py` recomputes the biggest movers from the saved snapshot and requires a written reason for each | Median change 22 places over 176 countries (17 before Stage 2) |

**Biggest rank changes since the original 3-pillar version** (45/35/20 → 4 pillars at 25 each, with the Stage 2 changes). Positions are counted riskiest-first here (1 = riskiest), as in the saved snapshot; "+" = moved toward riskier.

| Country | Old position | New position | Change | Why |
|---|---|---|---|---|
| Cabo Verde | 175 | 96 | +79 | Riskier: the new Fiscal pillar (government debt 115% of GDP) and Geopolitical pillar (dependency 79) did not exist in the 3-pillar score, and Economic rose from 30 to 64 with growth volatility of 9.4 pp (95th risk percentile) and unemployment of 11.9%. |
| Dominican Republic | 103 | 30 | +73 | Riskier: Geopolitical exposure 83 (dependency 70, security 34) and Fiscal 74 (interest at 19.3% of revenue) are new pillars; Economic rose from 55 to 71 with growth volatility of 5.5 pp. |
| Chad | 31 | 104 | -73 | Safer: GDP per capita is no longer scored, and measured unemployment (1.1%) and growth (5.6%) look benign; Fiscal is low (6) and dependency is low (15). HDI (0.43, 98th risk percentile) offsets part of this but not all; spillover gives security 50, not more. |
| Jordan | 107 | 37 | +70 | Spillover from neighbouring conflicts (security 43), unemployment of 16.5%, interest at 18.6% of revenue, and high trade openness and energy imports (dependency 67). |
| Rwanda | 93 | 24 | +69 | Riskier: Fiscal 84 (current-account deficit 12% of GDP) and Geopolitical 70 (security 40 from neighbouring conflict) are new pillars; Economic rose from 57 to 79 (unemployment 11.4%, inflation 5.9%, HDI 0.59). |
| Armenia | 100 | 32 | +68 | Riskier: Fiscal 89 (current-account deficit 8.7% of GDP, 3.3 months of reserves) and Geopolitical 85 (dependency 76, security 31) are new pillars. |
| Jamaica | 113 | 46 | +67 | Riskier: Fiscal 73 (interest at 22.4% of revenue) and Geopolitical 63 (dependency 86) are new pillars; Economic rose from 53 to 75 (growth 0.1%). |
| Barbados | 109 | 44 | +65 | Riskier: Fiscal 90 (debt 96% of GDP, interest 25.6% of revenue, 1.3 months of reserves) is a new pillar; Economic 84 (growth volatility 8.3 pp). Geopolitical is now unavailable (no dependency data), so the low security-only value (0) no longer pulls the score down (Stage 2.3). |
| Georgia | 126 | 62 | +64 | Riskier: Geopolitical 79 (dependency 61, security 37) and Fiscal 67 are new pillars; unemployment of 12.1% and growth volatility of 5.0 pp. |
| Madagascar | 37 | 99 | -62 | Safer: GDP per capita is no longer scored; peace and no sanctions (security 0) with low dependency give Geopolitical 1, and Fiscal is 32. HDI (0.48) raises Economic to 81 but does not offset the two low pillars. |

## Stage 2 score changes (2026-12-08)

What changed: Economic gained the **UNDP Human Development Index** (HDR 2026, published values, CC BY 3.0 IGO) and **GDP growth volatility** (sample standard deviation of real growth over 2016–2025, at least 8 of 10 years); Fiscal gained three **optional** external-debt indicators (World Bank IDS); Geopolitical is now **unavailable without dependency data** instead of resting on security alone.

**New top 10 (rank 1 = least risky, 176 ranked):** 1 Denmark (8.6), 2 Norway (10.8), 3 Japan (11.0), 4 Qatar (12.5), 5 Republic of Korea (15.0), 6 Sweden (15.7), 7 Czechia (17.4), 8 Australia (18.0), 9 Germany (18.4), 10 Samoa (19.0).

**New bottom 10:** 167 Zambia (76.4), 168 Venezuela, Bolivarian Republic of (77.3), 169 Suriname (80.7), 170 South Sudan (80.7), 171 Libya (80.7), 172 Mozambique (83.9), 173 Ukraine (87.9), 174 Lebanon (89.3), 175 Yemen (89.9), 176 Sudan (94.7).

**External-debt indicators by income group** (mean Fiscal pillar percentile, without → with the three optional indicators; World Bank income classification):

| Income group | Countries | Without | With | Shift |
|---|---|---|---|---|
| High income | 63 | 47.4 | 47.3 | -0.1 |
| Low income | 23 | 62.1 | 48.9 | -13.2 |
| Lower middle income | 46 | 49.1 | 51.0 | +1.9 |
| Upper middle income | 56 | 48.7 | 52.7 | +4.0 |

The brief's revert condition (high-income countries systematically lower) is not met: their mean moves by −0.1. Reported rather than hidden: **low-income countries look markedly less risky on Fiscal** (−13.2), because their external-debt ratios (especially debt service as a share of exports) rank low among the reporting countries. The flag `EXTERNAL_DEBT_SCORED` in `pipeline/config.py` returns the three indicators to context.

**Every country that moved more than 15 ranks** (70; rank 1 = least risky; "+" = toward riskier; driver = the pillar percentile that changed most). Full list with values: [`data/validation/stage2_rank_changes.json`](data/validation/stage2_rank_changes.json).

| Country | Before | After | Change | Main driver |
|---|---|---|---|---|
| Barbados | 65 | 133 | +68 | Geopolitical pillar now unavailable (no dependency data; was 5 from security alone) |
| Algeria | 115 | 52 | -63 | Fiscal & external pillar -48 (69 → 21) |
| Liberia | 42 | 99 | +57 | Geopolitical pillar now unavailable (no dependency data; was 5 from security alone) |
| Cabo Verde | 25 | 81 | +56 | Economic pillar +42 (22 → 64) |
| Vanuatu | 16 | 65 | +49 | Geopolitical pillar now unavailable (no dependency data; was 5 from security alone) |
| Finland | 109 | 63 | -46 | Economic pillar -39 (94 → 55) |
| Sao Tome and Principe | 151 | 105 | -46 | Fiscal & external pillar -37 (95 → 57) |
| Kyrgyzstan | 45 | 88 | +43 | Fiscal & external pillar +24 (30 → 55) |
| Sierra Leone | 83 | 126 | +43 | Geopolitical pillar now unavailable (no dependency data; was 5 from security alone) |
| Papua New Guinea | 31 | 70 | +39 | Geopolitical pillar now unavailable (no dependency data; was 31 from security alone) |
| Saint Lucia | 80 | 117 | +37 | Geopolitical pillar now unavailable (no dependency data; was 5 from security alone) |
| Guinea | 133 | 97 | -36 | Geopolitical pillar now unavailable (no dependency data; was 56 from security alone) |
| Jamaica | 95 | 131 | +36 | Fiscal & external pillar +35 (37 → 73) |
| Gabon | 145 | 112 | -33 | Economic pillar -23 (72 → 49) |
| Honduras | 110 | 143 | +33 | Economic pillar +26 (53 → 78) |
| Mongolia | 102 | 135 | +33 | Fiscal & external pillar +36 (35 → 71) |
| Lithuania | 74 | 42 | -32 | Economic pillar -36 (60 → 24) |
| El Salvador | 125 | 157 | +32 | Economic pillar +32 (34 → 66) |
| Slovakia | 156 | 124 | -32 | Economic pillar -36 (74 → 38) |
| Pakistan | 124 | 155 | +31 | Fiscal & external pillar +20 (42 → 62) |
| Burundi | 140 | 110 | -30 | Geopolitical pillar now unavailable (no dependency data; was 58 from security alone) |
| Nicaragua | 92 | 122 | +30 | Economic pillar +19 (14 → 33) |
| Saint Vincent and the Grenadines | 97 | 127 | +30 | Geopolitical pillar now unavailable (no dependency data; was 5 from security alone) |
| Belgium | 75 | 46 | -29 | Economic pillar -27 (47 → 19) |
| Lao People’s Democratic Republic | 76 | 104 | +28 | Fiscal & external pillar +27 (37 → 64) |
| Latvia | 108 | 80 | -28 | Economic pillar -24 (65 → 41) |
| Nigeria | 101 | 129 | +28 | Fiscal & external pillar +25 (7 → 32) |
| Austria | 73 | 47 | -26 | Economic pillar -25 (68 → 43) |
| Chad | 47 | 73 | +26 | Economic pillar +35 (23 → 58) |
| Ethiopia | 128 | 103 | -25 | Fiscal & external pillar -27 (66 → 39) |
| Haiti | 166 | 141 | -25 | Geopolitical pillar now unavailable (no dependency data; was 100 from security alone) |
| Peru | 41 | 66 | +25 | Economic pillar +24 (32 → 56) |
| Russian Federation | 116 | 91 | -25 | Economic pillar -23 (67 → 45) |
| Kenya | 106 | 82 | -24 | Fiscal & external pillar -12 (83 → 71) |
| Canada | 58 | 35 | -23 | Economic pillar -30 (57 → 27) |
| China (the People's Republic of) | 55 | 32 | -23 | Economic pillar -18 (38 → 20) |
| Paraguay | 49 | 72 | +23 | Fiscal & external pillar +25 (31 → 56) |
| Serbia | 64 | 41 | -23 | Economic pillar -27 (71 → 44) |
| Bangladesh | 129 | 107 | -22 | Economic pillar -16 (61 → 45) |
| Congo | 139 | 161 | +22 | Economic pillar +21 (54 → 75) |
| Sri Lanka | 72 | 94 | +22 | Fiscal & external pillar +19 (68 → 87) |
| Bhutan | 53 | 74 | +21 | Economic pillar +21 (6 → 26) |
| France | 122 | 101 | -21 | Economic pillar -17 (85 → 67) |
| Georgia | 94 | 115 | +21 | Fiscal & external pillar +29 (38 → 67) |
| India | 100 | 79 | -21 | Fiscal & external pillar -30 (80 → 50) |
| Solomon Islands | 6 | 27 | +21 | Geopolitical pillar now unavailable (no dependency data; was 5 from security alone) |
| United States of America | 59 | 38 | -21 | Economic pillar -24 (29 → 5) |
| Republic of Moldova | 134 | 154 | +20 | Economic pillar +16 (52 → 68) |
| Fiji | 90 | 109 | +19 | Economic pillar +17 (69 → 87) |
| United Kingdom of Great Britain and Northern Ireland | 68 | 49 | -19 | Economic pillar -16 (62 → 46) |
| Seychelles | 50 | 69 | +19 | Economic pillar +23 (31 → 53) |
| Uganda | 119 | 100 | -19 | Fiscal & external pillar -16 (94 → 78) |
| Armenia | 127 | 145 | +18 | Economic pillar +13 (29 → 42) |
| Chile | 85 | 67 | -18 | Economic pillar -9 (79 → 70) |
| Cyprus | 61 | 43 | -18 | Economic pillar -20 (55 → 35) |
| Ecuador | 93 | 111 | +18 | Economic pillar +21 (32 → 53) |
| Greece | 77 | 59 | -18 | Economic pillar -11 (48 → 37) |
| Luxembourg | 39 | 21 | -18 | Economic pillar -34 (57 → 24) |
| Dominican Republic | 130 | 147 | +17 | Economic pillar +12 (59 → 71) |
| Estonia | 79 | 62 | -17 | Economic pillar -14 (92 → 78) |
| Guyana | 38 | 55 | +17 | Geopolitical pillar now unavailable (no dependency data; was 26 from security alone) |
| Nepal | 54 | 71 | +17 | Economic pillar +20 (27 → 47) |
| Afghanistan | 165 | 149 | -16 | Geopolitical pillar now unavailable (no dependency data; was 98 from security alone) |
| Azerbaijan | 103 | 87 | -16 | Economic pillar -9 (85 → 76) |
| Switzerland | 28 | 12 | -16 | Economic pillar -47 (76 → 29) |
| Gambia (Republic of The) | 112 | 96 | -16 | Fiscal & external pillar -9 (73 → 64) |
| Libya | 155 | 171 | +16 | Economic pillar +43 (27 → 69) |
| San Marino | 8 | 24 | +16 | Geopolitical pillar now unavailable (no dependency data; was 5 from security alone) |
| Eswatini | 144 | 128 | -16 | Fiscal & external pillar -22 (64 → 42) |
| Timor-Leste | 69 | 85 | +16 | Economic pillar +41 (11 → 52) |

Common causes: countries whose Geopolitical pillar rested on security alone now lack the pillar. That moves small states with near-zero security toward riskier ranks (Barbados, Liberia, Vanuatu, Sierra Leone) and conflict-affected states with high security toward safer ones (Haiti, Afghanistan, Burundi, Guinea). Volatile growth (Cabo Verde, Kyrgyzstan) or a low HDI raise Economic; very low external debt lowers Fiscal (Algeria).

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
- **Coverage:** the current list (valid as of 16 October 2026) has 201 countries, of which 137 carry a 0–7 category. High-income OECD and euro-area countries are not classified. 125 of those also have an overall score here and are compared (the earlier published figure, 130, predates the fix pass's 80% coverage rule).
- The rating agencies' sovereign ratings are not openly published as a dataset, so they were not used, and no paid site was scraped. The CRC is a country-risk classification, not a credit rating.
- High-income OECD countries are not classified ("-") and are left out rather than guessed.
- 201 rows parsed, 125 countries compared.

| Spearman ρ with the CRC | Overall | Economic | Fiscal & external | Governance | Geopolitical |
|---|---|---|---|---|---|
| Before Stage 2 (n = 125) | 0.49 | 0.20 | 0.21 | 0.69 | 0.19 |
| **After Stage 2** (n = 125) | **0.53** | **0.33** | **0.14** | **0.69** | **0.20** |

Agreement rose overall (0.49 → 0.53), mostly through Economic (0.20 → 0.33: HDI and growth volatility move it toward what the CRC weighs). Fiscal fell (0.21 → 0.14), consistent with the income-group effect of the external-debt indicators described above.

![Composite score vs OECD CRC](docs/validation/crc_scatter.svg)

The composite agrees in direction with the OECD classification (moderate correlation). Governance tracks it most closely. The other pillars measure things the CRC weighs differently, such as cyclical conditions, trade dependency and neighbour spillover. **Largest disagreements** (rank-percentile gap):
- The composite places Romania higher than its OECD category (3); its Fiscal & external pillar is at the 81st percentile.
- The composite places Colombia higher than its OECD category (4); its Economic pillar is at the 85th percentile.
- The composite places Panama higher than its OECD category (4); its Fiscal & external pillar is at the 83rd percentile.
- The composite places Mexico higher than its OECD category (3); its Geopolitical exposure pillar is at the 98th percentile.
- The composite places Dominican Republic higher than its OECD category (4); its Geopolitical exposure pillar is at the 83rd percentile.
- The composite places Antigua and Barbuda lower than its OECD category (7); its Geopolitical exposure pillar is at the 17th percentile.
- The composite places Tajikistan lower than its OECD category (7); its Fiscal & external pillar is at the 9th percentile.
- The composite places Ghana lower than its OECD category (7); its Fiscal & external pillar is at the 29th percentile.
- The composite places Chad lower than its OECD category (7); its Fiscal & external pillar is at the 6th percentile.
- The composite places Madagascar lower than its OECD category (7); its Geopolitical exposure pillar is at the 1st percentile.

**Stability: drop one indicator.** Each indicator is removed in turn and the score recomputed: Spearman ρ with the baseline, and the number of countries that move more than 10 ranks.

| Dropped indicator | ρ with baseline | Countries moving > 10 ranks |
|---|---|---|
| conflict_fatalities | 0.919 | 94 |
| neighbor_fatalities | 0.956 | 87 |
| partner_concentration | 0.963 | 69 |
| unemployment | 0.972 | 59 |
| energy_imports | 0.973 | 45 |
| inflation | 0.977 | 49 |
| gdp_volatility | 0.977 | 55 |
| hdi | 0.978 | 50 |
| gdp_growth | 0.979 | 50 |
| trade_openness | 0.979 | 38 |
| primary_balance | 0.990 | 27 |
| interest_revenue | 0.991 | 23 |
| gov_debt | 0.991 | 20 |
| current_account | 0.992 | 22 |
| reserves_months | 0.993 | 28 |
| debt_service_exports | 0.995 | 12 |
| short_term_debt_reserves | 0.996 | 11 |
| external_debt_gni | 0.997 | 7 |
| sanctions_senders | 0.997 | 3 |
| wgi_political_stability | 0.998 | 0 |
| wgi_government_effectiveness | 0.999 | 0 |
| wgi_voice_accountability | 0.999 | 0 |
| wgi_regulatory_quality | 0.999 | 0 |
| wgi_control_of_corruption | 0.999 | 0 |
| wgi_rule_of_law | 1.000 | 0 |
| arms_embargo_senders | 1.000 | 0 |

Median drop-one ρ 0.992 (previous published run: 0.983); minimum 0.919 (previous: 0.927). With five Economic indicators instead of three, no single Economic indicator moves the ranking as much as before.

**Stability: 1,000 weight perturbations** (each pillar weight × U(0.8, 1.2), renormalized):
- median Spearman ρ 0.996 (minimum 0.986; previous published run: 0.996, minimum 0.983)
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
- **Sanctions are scored by severity points per sending authority** (UN 2; EU, US, UK 1), not by the scope of each regime, and US and UK arms embargoes aren't captured. Sanctions start dates aren't available in machine-readable form and are left empty.
- **Blocs:** 13 are shipped. BRICS, ASEAN, the Arab League and OPEC come from Wikipedia membership tables cross-checked with Wikidata (their official pages refused automated reading); OPEC+ and BRICS partner countries are not shown.
- **Reserve-currency status** is not captured by the Fiscal pillar (the US scores 99 on it); see METHODOLOGY §12.
- **The Stage 2.3 fallback rule cuts both ways.** Countries whose Geopolitical pillar rested on a high security score also lose it (Haiti, Afghanistan, Burundi, Guinea) and move toward safer ranks, just as small states with a near-zero security score move toward riskier ones.
- **Crimea on the base map.** The Natural Earth 110m country shapes draw Crimea inside Russia (de facto line); the disputed-area overlay marks it, but the underlying polygon was not changed in this pass.
- **Leaders** are whatever Wikidata says on the build date. They may lag events and are labelled as such.
- **UCDP conventions are followed** (e.g. events in the Palestinian territories are coded under Israel), and fatality counts are UCDP's "best" estimates.
- **The source-fidelity check** covers 5 countries × 9 API indicators. Derived conflict indicators are checked for internal consistency instead (sums and counts against the shipped relations and events).
- **Python version:** the local environment is Python 3.9, while CI uses 3.11. The code is written to run on both.

**Cross-check against CEPII BACI (Stage 3.1).** Top 3 partners by total goods trade, IMF IMTS vs BACI V202601 (HS22, licence Etalab 2.0; raw files in `data/raw/baci/`, never committed), both for 2024 (BACI's latest year): 190 countries compared; same three partners in 93 (72 in the same order); at least two of three shared in 168. Examples: US identical (Mexico, Canada, China); France IMTS Germany, Belgium, Italy vs BACI Germany, Italy, Spain; Germany IMTS Netherlands, US, Poland vs BACI US, China, Netherlands; China IMTS US, Korea, Hong Kong SAR vs BACI US, Hong Kong SAR, Japan. Hub economies (Belgium, the Netherlands, Hong Kong SAR) rank higher in IMTS, consistent with BACI reconciling reported flows toward origin and destination. Countries sharing at most one of three: AFG, BWA, COG, COM, CYP, DMA, ETH, GAB, GRD, KWT, LBR, LCA, MLT, OMN, PRK, RWA, SSD, SWZ, SYR, TON, TUV, VUT. The shipped data stays IMTS (the brief's primary source); full list in [`data/validation/baci_crosscheck.json`](data/validation/baci_crosscheck.json). Reproduce: `python -m pipeline.validation.baci_check`.

## Commodities (informational feature, 2026-12-20)

**Commodity metrics are informational only and excluded from the score on purpose**, to avoid double-counting: commodity dependence already shows up in the Fiscal & external pillar (current account, reserves) and in the Geopolitical exposure pillar (trade openness, top-partner concentration, energy imports).

| Check | How | Result |
|---|---|---|
| Score untouched | `test_scores_pillars_and_ranks_are_byte_identical_to_before`: overall, rank, coverage, pillars, raw pillars and sub-scores of all 193 countries compared as JSON with `data/validation/score_snapshot_pre_commodities.json` | Identical; `disruption.ts` and `contagion.ts` are byte-identical to main |
| Panel untouched | `commodities.test.ts`: the country panel for 8 countries × 6 tabs is byte-identical to a markup snapshot taken before the feature; with commodity data, identical once the new collapsed section is removed | Pass (48 renders) |
| Default view untouched | Headless Chrome: top bar and sidebar HTML compared before/after | Top bar identical; sidebar identical apart from the new collapsed "Commodities" card |
| Ranges | shares in 0–1, top-5 shares sum ≤ 1, HHI in 0–1, commodity share in 0–1, rents ≥ 0, production shares > 0 (missing = absent, never 0) | Pass |
| Provenance | every production, trade and profile block carries source, URL, licence and year | Pass |
| Determinism | two pipeline runs produce byte-identical files | Pass (a set-ordering difference in `net_status` was found and fixed) |

**Sanity checks (production rank 1–5, share of world output):**
- Crude oil 2024: United States 18.9%, Russia 11.6%, Saudi Arabia 11.2%, Canada 6.4%, Iran 5.2%: **Saudi Arabia, the US and Russia are the top three. Pass.**
- Cobalt 2025: **DR Congo first, 74.2%**, Indonesia 14.2%. Pass.
- Copper 2025: **Chile first, 23.0%**, DR Congo 13.9%, Peru 11.7%. Pass.
- Soybeans 2024: **Brazil first, 36.3%**, United States 29.9%, Argentina 12.1%. Pass.
- No mismatch found. Other leaders: coal China 51.8%; rare earths China 69.2%; lithium Australia 31.7%; wheat China 17.5%; maize United States 31.0%; natural gas United States 25.1%.

**Coverage:** export composition for 191 of 193 UN members (no BACI data for Liechtenstein and Monaco); 102 of 191 are commodity-dependent (> 60%); HHI labels: 81 diversified, 44 moderate, 66 concentrated; resource rents for 190 (latest year 2021 for 182). Itemized producers: oil 50, gas 49, coal 34, copper 14, lithium 9 (United States withheld, "W"), cobalt 12, rare earths 12, wheat 121, soybeans 101, maize 161. USGS itemizes only major producers, so its listed shares sum to 87–99.7% of the world total ("Other countries" are not split).

**Wording pass (2026-12-21, branch fix/commodity-labels; display only):** `web/src/commodityLabels.test.ts`: the relative position (lowest = 0, highest = 100, ties not counted as lower, missing values left out, no value = null, never 0); the 60% count from the data (102 of 191); the HHI wording and that the data labels match the thresholds; Brazil gets "Mostly commodities, but spread across several kinds.", Tuvalu gets the small-exporter ($80M in 2024) and ships notes (the 24% ships share unchanged), Germany gets none; 23 small exporters, 11 ships notes; no rendered country (193) shows "commodity-dependent" or "diversified". Headless Chrome at 1440, 1100 and 390 px (Brazil, Tuvalu, Germany): section opens, no horizontal overflow, no page errors. Before/after screenshots in `docs/screenshots/commodity-labels/`. Updated tests: `commodities.test.ts` now expects the relative position instead of the badge; `network.test.ts` compares the panel snapshot without the reworded Commodities section (tested on its own). 382 unit tests pass; `git diff --exit-code main -- pipeline data web/public/data` passes.

**Performance (headless Chrome, production build):** selecting a commodity to legend shown: 13 ms; `profiles.json` 15 ms (153 KB transferred, gzip), a commodity file 4 ms (3 KB). Frame rate on this machine: 29 fps without a commodity and 29 fps with cobalt selected (this session's headless GPU caps near 30; earlier sessions measured 60 on the same views), so the commodity recolor costs nothing measurable. No console errors; keyboard (Enter opens the tab, the select and producer rows are native controls) and 390 px mobile width checked, no horizontal scrolling.

## Networks (informational feature, 2026-12-20)

**Networks are informational only and never enter the risk score, the pillars or the weights.** **Edges are annual flows (trade value in a year) or recorded relationships (sanctions, memberships), not vessel or shipment movements.**

| Check | How | Result |
|---|---|---|
| Score untouched | `test_scores_pillars_and_ranks_are_byte_identical_to_before` (all 193 countries: overall, rank, coverage, pillars, raw pillars, sub-scores) | Identical; `disruption.ts` and `contagion.ts` are byte-identical to main |
| Views untouched with Networks off | `network.test.ts`: the country panel (8 countries × 6 tabs, with the Commodities section) is byte-identical to a snapshot taken before; headless Chrome: sidebar HTML identical, top bar identical apart from the new "Networks" toggle (off, `aria-pressed="false"`) | Pass |
| Edges | weights ≥ 0, no self-loops, endpoints in the node list, countries are UN members, hubs declared; shares in 0–1 | Pass (10 networks) |
| Provenance | every network has source, URL, licence and year; sanctions edges carry their own sources and year | Pass |
| Metric formulas | toy tests for weighted degree, HHI, NMI (1 for identical partitions, 0 for independent ones) and Louvain on two dense triangles joined by a weak tie | Pass |
| Reproducibility | pipeline reruns byte-identical; graph layout with a fixed seed gives identical positions | Pass |
| Arcs | the globe-arcs mode was removed (2026-12-20) and the original strict "no arcs anywhere" test restored | Pass |
| Graph-only view | tests: Networks off by default and the globe shown unless it is on; "Back to globe", Force / Map position and Reset layout present; edge cap = Top K (25–500) above the minimum strength, never more than shipped; the layout settles and stops within ~150 ticks; arrowheads only for sanctions | Pass |

**Sanity checks (2024 BACI):**
- Largest trade edges: MEX→USA $496B, CHN→USA $455B, CAN→USA $401B, USA→MEX $284B, USA→CAN $276B, CHN→JPN $162B. **US–China, US–Canada and US–Mexico are all in the top 5. Pass.**
- Largest crude-oil edges: CAN→USA $100B, RUS→CHN $63B, RUS→IND $53B, SAU→CHN $48B, MYS→CHN $38B, IRQ→CHN $37B. **Saudi Arabia → China is in the top 5 (4th). Pass.** Malaysia → China ranks 5th, consistent with re-export and blending trade through Malaysia; it is reported as published.
- EU members in the trade communities: **26 of 27** are in the same community (the European one, which also contains the UK, Switzerland, Norway, the Western Balkans, Russia, Türkiye and North Africa). **Ireland** is the exception: it falls in the Americas community with the United States, its largest export market. Reported, not adjusted.
- Louvain finds 3 trade communities: (1) Asia, Oceania, the Middle East, sub-Saharan Africa and South America around China; (2) Europe and its neighbourhood; (3) North America, Central America, the Caribbean and Ireland.

**Community recovery (NMI between the trade communities and bloc membership, member vs non-member):** EU **0.262**, NATO **0.294**, ASEAN **0.059**, BRICS **0.054**. Low, honestly: three large communities cannot reproduce a 27-member bloc (the European community is twice as large as the EU), and ASEAN and BRICS members sit inside the large China-centred community with many non-members. The EU and NATO overlap most because Europe forms its own community. NMI is the arithmetic-mean normalization, 0 = independent, 1 = identical.

**Hubs (betweenness, trade):** China 0.77, United States 0.42, Germany 0.32, then India 0.08: the three hubs that most shortest (strongest) trade paths run through.

**Performance (headless Chrome with GPU, production build, 1440 × 900):** baseline 60 fps with Networks off. Graph-only view (2026-12-20, the globe-arcs mode was removed): the graph replaces the globe 33 ms after the toggle; 61 fps during the ~2 s settle animation and 61 fps once settled, at K = 150 and at K = 500 (the simulation stops when alpha reaches its minimum, so there is no idle jitter). "Back to globe" restores the globe at the selected country with its panel loaded. Network files are 25–300 KB each, loaded only when Networks is switched on.

**Accessibility:** the toggle, picker, layout and strength switches are buttons with `aria-pressed`; sliders are native ranges with values; the ranked list rows are buttons that open the ego view (Enter), and Esc leaves the ego view, then Networks; at 390 px width the picker collapses into a menu and nothing scrolls horizontally (checked headless, no console errors).

## Maritime chokepoints (informational feature, 2026-12-20)

**Chokepoints are informational only and never enter the risk score, the pillars or the weights.** The scoring pipeline was not touched; the existing byte-identical score regression test still passes.

| Check | How | Result |
|---|---|---|
| Schema | `pipeline/tests/test_chokepoints.py`: 11 unique chokepoints; `informational_only`; every record has `as_of`, a source URL and a licence; coordinates valid; transits and capacity > 0; vessel counts ≥ 0 | Pass |
| No invented numbers | `world_share` is null with a note on every record; the unavailable items are listed in the file | Pass |
| Bordering and risk | every bordering country within 100 km with a UN-member flag; the risk value equals the mean of the bordering scored countries (±0.06 for rounding); Taiwan is flagged non-UN on the Taiwan Strait | Pass |
| Dependence | every record is flagged `estimated`; shares in (0, 1], sorted; chokepoints without an estimate give a reason | Pass |
| Front end | `chokepoints.test.ts`: marker size bounded and monotonic; vessel shares sum to 1; Qatar's top exposure is Hormuz; ids can't collide with ISO3 codes; tooltip says "not available" and "not scored"; the card shows "estimated" and the not-estimated reason; the layer is off by default and listed in Layers | Pass |
| Headless Chrome (1440 px) | layer on: 11 markers with a dark ring; Gibraltar hover tooltip and click panel; Qatar selected: white ring on Hormuz and Malacca, legend "Strait of Hormuz 91% · Strait of Malacca 39% (estimated)" | Pass, no console errors |

**Sanity checks:**
- Busiest by transits over the last 12 months: Taiwan Strait 84,837 and Malacca 82,080, then Gibraltar 48,258 and the Cape 32,148. By capacity, Malacca leads (3.0 bn dwt). Plausible.
- Hormuz dependence: Qatar 91%, Iraq 89%, Bahrain 88% of goods trade; the Gulf states have no sea route that avoids the strait. The estimate assumes all cross-side trade goes by sea, so it overstates dependence for any country that also ships by pipeline (METHODOLOGY §15).
- Bosporus: Ukraine 73% and Georgia 65%, as expected for Black Sea economies.
- **Flag:** the Danish Straits show 15,119 transits but only 0.04 bn dwt (about 2,600 dwt per vessel, mostly ferries), because PortWatch tracks the Øresund only; large ships use the Great Belt. The marker is undersized. Reported, not adjusted.
- **Flag:** Suez and Bab-el-Mandeb use the same route rule, so their dependence lists are identical. That is the model, not a coincidence in the data.

**Chokepoint colors and trade routes (2026-12-20).**

| Check | How | Result |
|---|---|---|
| Routes schema | `routes.test.ts`: the ten requested routes; unique ids; names and notes; every waypoint a finite lat/lng in range; no duplicate consecutive waypoints; labelled stylized with a date and source | Pass |
| Chokepoint references | every chokepoint a route lists exists in `chokepoints.json`, and the smoothed route passes within 150 km of it | Pass |
| No land crossings | every smoothed route (0.25° steps) tested against the Natural Earth 110m country shapes; allowed only within 75 km of a chokepoint and in two named passages the 110m shapes draw closed (Gulf of Suez, Dardanelles) | Pass, 0 hits (hand-fixed: Johor, Azuero peninsula, Algerian coast, Vilkitsky and Dmitry Laptev straits, Canadian archipelago, St Lawrence Island) |
| Smoothing | passes through every waypoint (< 1 km); no step longer than 400 km, so no antimeridian jump | Pass |
| Toggles | one merged layer "Maritime chokepoints & trade routes", off by default; old links with `chokepoints` or `routes` still turn it on; the Layers counter counts it once; routes drawn as waypoint paths, never arcs (the "no arcs" test still passes) | Pass |
| Tooltip | rows without data are hidden ("share of world flow" no longer shown); average risk of the bordering countries shown when available | Pass |
| Contrast (WCAG ratio) | cyan #22D3EE on the navy ocean 9.7:1; purple #B388FF on the ocean 6.6:1 and on its dark halo 7.0:1 (any purple is about 1:1 in luminance against mid-orange countries, which is why the line has a dark halo). Against mid-orange countries cyan is only 1.0:1 in luminance (opposite hues), so the cyan core always sits inside a white outline and the risk ring has a dark edge | Pass with that mitigation |
| Headless Chrome (1440 px) | routes visible and following the coasts; hovering Gibraltar highlights its routes; hovering a route shows its tooltip; clicking "Asia – Europe via Suez" dims the other routes and enlarges Taiwan Strait, Malacca, Bab-el-Mandeb, Suez and Gibraltar | Pass, no console errors |

**Route visibility (2026-12-20).** The globe library draws a numeric path width in screen pixels (its README says angular degrees), so the earlier 0.3–0.4 values were sub-pixel; routes are now 2.6 px (4 px highlighted) on a 5 px halo (7 px highlighted). The three strokes per route (invisible 14 px hit area, halo, line) sit at altitudes 0.010 / 0.015 / 0.021: at 0.001 apart they z-fought and solid routes looked dashed. Checked in headless Chrome at 1440 × 900 and 1024 × 768, world view and zoomed in (Egypt, Panama, Russia): solid lines continuous, Arctic routes dashed and equally visible, hovering 5 px beside a line shows its tooltip and highlights it, no console errors.

## Disruption ("what if") mode (2026-12-20)

**An exposure estimate, not a forecast; never part of the score.** The scoring pipeline is untouched and the byte-identical score regression test still passes.

| Check | How | Result |
|---|---|---|
| Exposure formula, hand-made | `disruption.test.ts`: total 100, groups Suez 40, Suez+Bab 30, Hormuz 10 → Suez closed 70%; Suez and Bab closed still 70% (no double count); Suez 50% → 35%; Suez 25% + Bab 100% → 40; Hormuz → 10%, all oil; classes sum to the value; reductions capped at 100% | Pass |
| Route assignment, hand-made | `test_disruption.py`: a five-country world; land neighbours and intra-EU pairs cross nothing; trade with unknown partners counts in the total only | Pass |
| Consistency with §15 | closing one chokepoint reproduces every published dependence share in `chokepoints.json` (to 3 decimals) | Pass |
| Bounds | for every country, exposure with all estimated chokepoints closed lies in 0–1; grouped trade ≤ total; classes sum to each group | Pass |
| Network removal, hand-made | path A–B–C–D–E: removing B isolates A, C loses 5 of 6, flows removed 2, value 15; cutting C–D splits the graph into 2 components (pair order irrelevant); flows both ways count in both degrees; sanction cuts expand the EU to members and never cut a target with itself | Pass |
| Full trade edges | 24,519 flows = the Networks `edges_total`; the largest equals the Networks top edge; cutting China–US removes exactly the two published China–US flows | Pass |
| Scenario URL | every preset round-trips; a custom scenario encodes to `cp.hormuz.100~cp.suez.50~node.RUS~node.bloc:EU~cut.CHN.USA~sanc.IRN` and back; malformed tokens are dropped, not thrown | Pass |
| Alternatives | Suez closed affects exactly the two Suez routes and offers the Cape (+4,000 to +12,000 km); every detour starts and ends at its original segment's ends and is longer; detour lines cross no land at 110m (same exemptions as the routes) | Pass |
| Headless Chrome (1440 × 900, 1280 × 800) | Red Sea link restores the scenario; Hormuz ranks Qatar 91% (LNG, oil), Iraq 89%, Bahrain 88%, UAE 87%, Kuwait 86%; Panama shows "not estimated" with the reason, the Suez alternative (+2,142 km, +3.4 days) and keeps the risk map; Russia sanctioned removes 58 flows (US$ 76.5B), Russia −14%, no country isolated, cut edges ghosted in the graph; "Remove from trade network" on the US writes `?scn=node.USA` (Mexico −65%, Canada −62%); CSV export captured (header with scenario, source and licence, 170 rows) | Pass, no console errors |

**Sanity notes.** Hormuz: the five Gulf-group states lead (86–91%), as expected; Saudi Arabia, Iran and Oman rank low because the curated Gulf group excludes countries with coasts outside the Gulf, so only their trade with Gulf-group states counts (a limitation, stated in METHODOLOGY §16). The Cape detour (Shanghai–Rotterdam +6,926 km) is close to commonly quoted figures (about +3,500 nautical miles); the Panama detour via Suez (+2,142 km) is a rough, likely low, figure from the stylized lines.

**Not verified:** the "Copy share link" button in a real browser with clipboard permission (headless Chrome has none); mobile widths below 1024 px; exposure for Panama and the Taiwan Strait (not estimated by design).

## Networks 3D view (2026-12-20)

| Check | How | Result |
|---|---|---|
| Height mapping | `net3d.test.ts`: score 0 → floor, 100 → top, linear (50 → half); unranked (null, NaN) → a fixed shelf below the floor; hubs → a shelf above the top; out-of-range scores clamped | Pass |
| Edge cap | at most 600 edges in 3D, strongest first; Disruption's removed edges always kept within the cap; under the cap the list is unchanged | Pass |
| Toggle and URL | defaults to 2D; local storage remembers the last choice; `?dim=3d` (and `height=off`) wins over storage and is written only while Networks is on; storage errors fall back to 2D | Pass |
| Fallback | no WebGL → stays in 2D with a notice; a failure of the 3D module is caught and falls back to 2D | Code path tested; not triggered in a real browser |
| Code splitting | the 3D view is its own chunk (13 KB, 5 KB gzipped); three.js is shared with the globe; the entry chunk stays 125 KB gzipped (bundle check in CI) | Pass |
| Headless Chrome (1440 × 900, 1024 × 768) | default, top and side views; labels decluttered; selecting Germany highlights its neighbours and opens the panel while the graph refits to the free area; Russia sanctioned shows the cut edges ghosted (red, dashed); height off; Back to globe | Pass, no console errors |

## Currencies panel (information only, 2026-12-20)

**Never part of the score.** `countries.json`, `meta.json`, the panel snapshots in `web/src/__snapshots__/`, `pipeline/transform/`, `pipeline/config.py`, `score.ts` and `measures.ts` are byte-identical to commit 798052b (before this feature). `test_fx_never_touches_the_score_or_the_country_file` checks that `pipeline/fx.py` imports nothing from the score code and writes only `fx/fx.json`; a web test checks that the score code never imports `fx.ts`.

**Pipeline: `pipeline/tests/test_fx.py`, 23 tests, all pass.**

| Check | How | Result |
|---|---|---|
| Cross rate | Fixture: 1 EUR = 1.25 USD = 150 JPY → 1 USD = 120 JPY and 0.8 EUR (hand-computed). In the shipped file, every `rate_usd` = `rate_eur` / EUR/USD (relative tolerance 1e-4) | Pass |
| Sign convention | Yen per dollar 100 → 125 gives −20% (the yen weakened); 100 → 80 gives +25% | Pass |
| Reference dates | Fixture with gaps: 1D = previous business day; 1M and 1Y = latest rate on or before the calendar offset; YTD = latest rate on or before 31 December of the previous year | Pass |
| Missing data | No history → 1M, YTD and 1Y are null, each with a reason; no rate on the latest date → all four null; zero, None and NaN inputs → null | Pass |
| Schema | Every currency has a code, rates > 0, `as_of`, `source`, four changes per base that are numbers or null; no `NaN` or `Infinity` in the file (`allow_nan=False` when writing) | Pass |
| Provider list | EUR, USD, JPY, GBP, CHF, CNY present; RUB and BGN absent (no longer published by the ECB) | Pass |
| ISO3 mapping | Only UN-member codes; a country maps to one currency; Mexico → MXN, the Philippines → PHP, South Korea → KRW, North Korea none; Zimbabwe left out; HKD has no country | Pass |
| Euro | Maps to EU members that use the euro (21); Germany, France, Italy, Spain, the Netherlands and Ireland in; Denmark, Sweden, Poland, Czechia, Hungary and Romania out; Andorra, Monaco, Montenegro and San Marino listed as other users | Pass |
| BIS mapping | The parser computes the value, month and 12-month change from a fixture; the unmapped codes in the shipped file are exactly the documented list {XM, HK, TW}; mapped + unmapped = 64 | Pass |
| COFER | Fixture: world series only, latest quarter, unallocated kept apart; an empty response raises (format change → stop); shipped shares sum to 100 ± 0.5 | Pass (sum 100.0) |
| Staleness | Rates > 7 days, REER > 3 months, COFER > 2 quarters, with the boundaries tested; the flags in the file match the rules at build time | Pass |

**Web: `web/src/fx.test.ts` (16 tests) and `web/src/rail.test.ts` (2 new), all pass.** Sorting by every column with nulls last in both directions; the base toggle (EUR quote = USD quote × EUR/USD, checked against every currency in the shipped file); ▲ / ▼ / • signs, so the table reads without color; null and NaN shown as "not available" with the reason; gain and loss colors taken from the neutral context ramp (no red/green); stale badges and the footer's stale count; the ECB line only for covered currencies (not for dollar users); REER and COFER helpers; fx.json fetched once and only when asked (a failed fetch is not cached); the card is a lazy chunk. Rail: seven panels with Currencies after Commodities; one panel at a time; `?panel=fx` read and written.

**Headless Chrome, 1440 × 860 and 1024 × 860 (`web/scripts/fx-browser-check.mjs`, Chrome DevTools protocol, no new dependency): 30 of 30 checks pass, no console errors.** It opens the panel (29 rows, header "ECB reference rates, end of day, as of 2026-12-18. Not live prices." with the ECB link, `?panel=fx`, one panel open), sorts by 1Y (largest first), switches to EUR (euro row gone, dollar row shown, JPY 172.87 per EUR, the same as the file), clicks JPY (the globe flies to Japan, `#/c/JPN` and its panel open, ECB line "1 USD = 161.50 JPY · 1y ▼ −3.55% (2026-12-18, end of day)"; at 1440 the REER card shows "Japan: REER 1-year change: −3.44% (2026-11)"), then opens Nigeria, which has no ECB rate (its currency line is unchanged). Screenshots: `docs/screenshots/fx-*.png`.

**Bugs the screenshots caught (fixed, now asserted by the browser check):**
1. The four change cells stacked inside one column. The table cells reused an existing class name (`.fx-ch`, the country panel's `display: inline-flex` change line). They were renamed, and the check now asserts that the cells sit side by side.
2. In the standard 372 px panel, the 1Y column and the sparkline sat behind a horizontal scroll. The Currencies panel alone is now 460 px (440 px at 1100 px and below), and the caption and legend chip move right of it. The check asserts no horizontal scroll and no overlap at both widths.

**Bundle:** the panel is its own chunk (3 KB gzipped); the entry stays at 132 KB gzipped (budget 200 KB), and `check:bundle` now requires the `CurrenciesCard` chunk.

**Not verified:** the `fx-refresh` workflow has not run on GitHub yet (it runs after the next push, or by hand from the Actions tab). The 15:30 UTC schedule assumes the ECB publishes at about 16:00 CET.

## Replays (information only, 2026-12-20)

**Nothing else changes.** `countries.json`, `meta.json`, the panel snapshots, `exposure.json`, `trade_edges.json`, `disruption.ts`, `disruption.test.ts` and `pipeline/disruption.py` are byte-identical to commit 696067e (before Replays). `test_score_and_disruption_files_byte_identical_to_before_replays` checks all nine; it skips in a shallow CI clone, where that commit is missing. `pipeline/replays.py` imports nothing from the score or Disruption code and writes only `replays/replays.json`.

**Pipeline: `pipeline/tests/test_replays.py`, 25 tests, all pass.**
- **Curated events:** every replay has an id, title, start, summary, source URLs with `as_of`, and a model assumption. Scenario strings follow the decoder's grammar exactly (no token dropped) and use known chokepoints; bad strings are rejected. The confirmed and corrected dates are pinned. A word list guards neutral wording.
- **Observed series:** dates are continuous over the window; the window starts 90 days before the event and ends at most 180 days after it (or at the latest PortWatch day if ongoing). The gap lists equal the null days. There are no NaN values. The gas series covers 36 months.
- **Figures:** on a fixture with a missing day, the baseline is (100 + 80 + 120) / 3 = 100, not 75, and the event average is (40 + 60) / 2 = 50, so the change is −50%. An ongoing event uses the latest 90 days. Every figure in the shipped file is recomputed from its series. Gas shares are within 0–100, Russia ≤ extra-EU ≤ total, and a share above 100 is dropped. The JSON-stat parser keeps missing cells missing.

**Web: `web/src/replays.test.ts`, 15 tests, all pass.**
- **Scenarios:** every replay scenario goes through the real `decodeScenario` and encodes back unchanged. Red Sea and Panama equal the existing presets; the gas replay has none. A manual change of the scenario ends the replay.
- **Caption, pill and URL:** checked for all four replays. Opening writes `?replay=` and `?scn=`; closing restores the previous scenario and keeps other parameters. Copy link is a clean `?replay=` link.
- **One mode at a time:** commodity, alliance and Color by clear a replay, and a replay clears them.
- **Gaps:** chart rows keep a missing day as null, the lines use `connectNulls={false}`, and a missing gas month stays empty.
- **Wording and loading:** figures carry their period and source. The model-vs-observed line contains no "right", "wrong" or "validates". The data is fetched lazily, once.
- **Existing tests updated:** three, for the pill's × ending a replay and for ReplaysCard being a lazy component allowed to import recharts.

**Headless Chrome, 1440 and 1024 px (`web/scripts/replays-browser-check.mjs`): 61 of 61 checks pass, no console errors.**
- **Per replay:** the caption matches the map (model estimate with the exposure legend and headline card; "no country estimate" for Panama; "observed data only" for gas). Also checked: the pill, the address (`?replay=` plus the matching `?scn=`), chart lines or bars with the shaded period and dashed baseline, the model-vs-observed figure equal to the file, and the maritime layer on.
- **List and navigation:** the list shows four cards. Back closes a replay and Forward reopens it. Closing restores the default map. A Color by choice ends a replay.
- **Copy link** reopens the same replay in a fresh page.
- **Screenshots:** `docs/screenshots/replays-*.png`.

**Bundle:** ReplaysCard is a lazy chunk (13 KB gzipped, sharing recharts with the charts chunk); the entry is 134 KB gzipped (budget 200 KB); `check:bundle` requires the chunk.

**Bug the browser check caught:** a `?replay=` link ended its own replay on load. The effect that ends a replay after a manual scenario change saw the old scenario in the same render. It now reacts only to an actual change of the scenario.

**Model vs. observed (side by side, not a check on each other).** The model column is the app's maritime exposure estimate from 2024 trade (value); the observed column counts ships.

| Replay | Model (existing What if scenario) | Observed (IMF PortWatch / Eurostat) |
|---|---|---|
| Ever Given, 23–29 Mar 2021 | Suez closed: most exposed Malta 33%, Israel 24%, Lebanon 24% of 2024 trade; 67 countries at 5% or more | Suez transits **−70%** vs. the 90 days before (54.6 → 16.4 a day); Bab-el-Mandeb −31%; Cape of Good Hope +11% |
| Red Sea, from 16 Dec 2023 (ongoing) | Suez and Bab-el-Mandeb closed: the same top three as Suez alone (Malta 33%, Israel 24%, Lebanon 24%), because Suez and Bab-el-Mandeb share one route in the model (§16) | Latest 90 days (to 2026-12-13): Bab-el-Mandeb **−65%** (77.1 → 27.2 a day), Suez −43%, Cape of Good Hope **+56%** |
| Panama drought, 3 Nov 2023 – 5 Aug 2024 | Panama reduced 50%: no country exposure estimate (§16), so the map keeps the risk colors | Panama transits **−23%** (30.6 → 23.6 a day). The baseline was already restricted, so this understates the full drop |
| EU gas imports from Russia, 2022 | No model estimate (no gas-only cut) | Russia's share of extra-EU natural gas imports in December: **24.5%** (2021), **8.5%** (2022), **9.4%** (2023); in September 21.7%, 7.1%, 9.4% |

## Persona presets (2026-12-20)

A preset (Trader, Macro, Geopolitics) is only a bundle of existing settings applied through the app's own state, so the address is written by the existing URL effects (no `?persona=` parameter). The presets sit in a **"View as" control at the bottom right**, always visible. A first version put them inside the Start here cards, but those hide whenever a rail panel is open, so a user with a panel open never saw them.
- **`web/src/personas.test.ts` (7 tests, all pass).** It checks three presets in order with short "who" lines. Every setting must exist: the measure in `buildMeasures(meta)`, the commodity file, the Networks key in `PICKER`, the layers in `LAYERS`, the panel in `PANEL_IDS`. Each preset must turn on exactly one mode and one coloring setting. `personaSearch` must give `?layers=maritime&com=crude_oil&panel=commodities`, `?measure=pillar_fiscal&panel=fx` and `?layers=conflict&net=sanctions`, and the round trip must give each preset back. `matchPersona` marks the preset on screen and nothing once a setting changes. A guard checks for neutral wording.
- **`web/src/starter.test.ts`.** The dock is always rendered (not gated by a panel, a country or the cards) and runs `runPersona`. It has three buttons titled Trader, Macro and Geopolitics, each with its line as `title` and `aria-describedby`, and the active one has `aria-pressed`. The Start here cards are back to their four cards.
- **Headless Chrome, 1440 and 1024 px (`web/scripts/personas-browser-check.mjs`): 131 of 131 checks pass, no console or page errors.**
  - **Placement:** the dock is at the bottom right and overlaps nothing (caption, legend chip, footer, rail, rail panel, country panel, cards, graph toolbar). It stays visible with the Map and layers panel open (the case from the user's screenshot) and works from there. With a country open, the panel ends above the dock.
  - **Each preset:** the address has the parameters of `personaSearch`, the right panel is open (Networks on the Sanctions tab), and there is one pill with the exact `mode.ts` pill and caption. The layers are as listed, there is no country, scenario or replay, and only its own button is marked.
  - **Links and switching:** each preset's link opens the same view in a fresh page. Switching Trader → Macro → Geopolitics → Trader straight from the dock leaves nothing behind.
  - **From a busy state** (the Hormuz scenario and France open) and from a replay (`?replay=red_sea`), clicking the dock directly gives the clean preset view.
  - **Screenshots:** `docs/screenshots/personas-*.png`.
- **Unchanged:** `git diff --stat df84ff4 -- web/src/score.ts web/src/disruption.ts pipeline/ web/public/data/ web/src/__snapshots__/` is empty, and the score, regression and Disruption tests pass.
- **Bugs the screenshots caught:** the highlighted button sat 4 px low (its class name `.hint` clashed with a global rule). At 1024 px the dock overlapped the legend chip when a wide panel moved the chip right; below 1100 px the dock now hides its "View as" text visually (screen readers still get it) and clears the chip.

## Contagion (information only, 2026-12-20)

Contagion is a stylized exposure model, not a forecast (METHODOLOGY §20). It never feeds the score. `countries.json`, `meta.json`, the panel snapshots, the Disruption files (`exposure.json`, `trade_edges.json`, `disruption.ts`, `disruption.test.ts`, `pipeline/disruption.py`), `score.ts`, `networks.py` and `networks/index.json` are byte-identical to commit acfb268 (before Contagion). `test_score_disruption_and_networks_files_byte_identical` checks all twelve.

**Unit tests (all pass)**
- **`pipeline/tests/test_contagion.py` (44 tests):**
  - **The W files:** every one of the 14 shipped W files has rows in (0, 1], no self-loops, no NaN, and sorted entries. No-data rows are absent and listed.
  - **Fixtures:** a 3-country case with a non-node partner (C's row sums to 0.7, because Hong Kong's flow stays in the total), the drop rule, and the index.
  - **A real row:** Egypt's wheat row against a direct BACI sum (skipped without the BACI zip, so not in CI).
  - **Unchanged files:** the 12 byte-identical files above.
- **`pipeline/tests/test_contagion_backtests.py` (6 tests):** four events, each ok or skipped with a reason; cited, in-range shocks; finite observed values; pre-event rows at most 1; the wheat severity equals the BACI tonnes it cites; the results list every event.
- **`web/src/contagion.test.ts` (13 tests):**
  - **Iteration against the direct solve:** the iteration equals a Gaussian-elimination solve on a fixture and on real Trade and wheat at α 0.1, 0.5 and 0.9. The tolerance is 1e-6 at α ≤ 0.5; at higher α it is the proven bound 1e-6 · q/(1 − q).
  - **Hand checks:** a hand calculation, and the spectral radius on a 2×2, a 3×3 and an oscillating case.
  - **Convergence:** the clamp, and that no shipped W needs it at α 0.9.
  - **Model properties:** rows at most 1, monotonicity, and that no-data rows keep only their own shock.
  - **Chokepoint seed:** round 0 equals `exposureOf` exactly (Malta first for Suez).
  - **Outputs:** channel shares sum to 1; spreader and fragility equal a brute-force run; transmitting edges; ranks, Spearman and top-10 overlap on hand examples.
- **`web/src/contagion.ui.test.ts` (12 tests):**
  - caption and pill; the networks it runs on; the fixed label;
  - colors (the context ramp, never the risk ramp; "no data" and "not reached" distinct);
  - one mode at a time; click and Shift-click; edges always drawn and origins ringed; Reset and the stepper bounds; the lazy chunk;
  - the `?ctg=` encode, decode and round trip.
- **`web/src/contagion.backtest.test.ts` (4 tests):** runs the backtests; without `WRITE_BACKTESTS=1` it fails if the committed results differ from a fresh run.

**Headless Chrome, 1440 and 1024 px (`web/scripts/contagion-browser-check.mjs`): 39 of 39 checks pass, no console errors.**
- **Wheat, Russia shock:** the panel lists 10 countries; the caption names the network, origin and alpha; the label is visible; there is one pill; `?ctg=` is written.
- **Stepper:** it steps back, stops at its bounds, shows nothing passed on at round 0, and Play runs and stops.
- **Trade + Suez 100%:** round 0 equals the What if headline (Malta 33%, Israel 24%, Lebanon 24%), and the four chokepoints with no estimate are disabled.
- **One mode at a time:** a scenario turns Contagion off, and the reverse.
- **3D:** the toggle is disabled with "Contagion is shown in 2D".
- **Layout:** no horizontal scroll; the stepper and origin chips sit inside the panel; the toolbar is clear of the panel and the caption.
- **Link:** a `?ctg=` link opens straight into the result.

**Bugs the browser check caught (fixed):**
1. The chokepoint picker was empty: chokepoint names loaded only with the maritime layer.
2. At 1024 px the graph collapsed: the graph frame measured the loading placeholder, which has class "panel".
3. A `?ctg=` link loaded with Contagion off: the "unsupported tab" rule ran before the network index had loaded.
4. The two-line caption ran into the graph toolbar.

**Backtests.** Each backtest uses its own matrix from before the event, built by the same code from BACI HS17 (2017–2024 in one classification), stored in `data/validation/` and not shipped. The model is run at α 0.5, import side. The table compares the model's most affected countries (origins excluded) with the countries that saw the largest observed falls. "First round only" ranks by direct dependence on the origins (or by the Disruption seed for Suez), to show what the later rounds add. **Small samples, annual data and many causes: these numbers describe agreement in ranks, not causation.**

| Event | Pre-event W | Shock (cited) | Observed disruption (source) | n | Spearman | Top-10 overlap | First round only |
|---|---|---|---|---|---|---|---|
| Russia and Ukraine wheat, 2022 | wheat 2021 | RUS 0.288, UKR 0.388 = fall in wheat exports 2022 vs 2021, BACI tonnes | fall in each importer's wheat imports, 2022 vs 2021, BACI tonnes (importers ≥ 10,000 t) | 150 | 0.12 | 3/10 | ρ 0.19, 3/10 |
| Russia gas to the EU, 2022 | natural gas 2021 | RUS 0.243 = fall in gas exports, BACI tonnes | fall in each EU member's gas imports, BACI tonnes | 26 | 0.19 | 5/10 | ρ 0.19, 6/10 |
| Ever Given, Suez, 23–29 Mar 2021 | Trade 2021; seed = Disruption exposure (2024 route shares) | Suez 100% | fall in each country's mean daily port trade volume vs the 90 days before (IMF PortWatch Daily_Ports_Data) | 151 | 0.06 | 1/10 | ρ −0.01, 1/10 |
| Abqaiq, Sep 2019 | crude oil 2019 | SAU 1 (with one origin the ranks do not depend on the severity) | fall in crude imported from Saudi Arabia, Sep–Nov vs Jun–Aug 2019 (UN Comtrade monthly, 15 reporters with all six months) | 15 | −0.41 | 6/10 | ρ −0.41, 6/10 |

**Reading these numbers honestly:**
- **Agreement is weak.** Rank correlations sit between −0.41 and 0.19, and the top-10 overlaps are small.
- **The later rounds add little.** For wheat and gas, direct dependence alone ranks as well or slightly better.
- **Ever Given:** a seven-day port window mostly measures day-to-day noise; the top observed falls are small island ports.
- **Abqaiq:** the negative sign with n = 15 is not meaningful. Monthly imports are not where a weeks-long output loss shows: Saudi exports were partly kept up from storage.
- **Gas:** LNG imports rose in many members in 2022, which moves the observed numbers for other reasons.
- **What the model is for:** showing how exposure travels along dependence links. It is not a predictor of observed outcomes, and the app says so next to every number.

**Sensitivity (wheat 2022 backtest; `data/validation/contagion_sensitivity.json`).** How much the ranking depends on the two judgment calls, compared with the default run (α 0.5, import side):

| Normalization | α 0.1 | α 0.3 | α 0.5 | α 0.7 | α 0.9 |
|---|---|---|---|---|---|
| import: Spearman vs default / top-10 overlap | 0.97 / 10 | 0.99 / 10 | 1.00 / 10 | 0.99 / 9 | 0.96 / 8 |
| export: Spearman vs default / top-10 overlap | 0.17 / 4 | 0.18 / 4 | 0.17 / 4 | 0.17 / 3 | 0.12 / 4 |

**On the import side, α barely changes who is most affected.** **The normalization matters a great deal.** The export side measures a different channel (who sells to the hit country), so it ranks different countries; the default is the import side because it reads as "share of my supply at stake". Against the observed falls, the export side does worse (Spearman about −0.1 to −0.14).

**Cascade mode (Step 7).** Tests in `contagion.test.ts`: a chain fixture equals the hand calculation (1, 0.5, 0.2, then stop); stress never exceeds 1; a zero shock gives zero; each country passes stress on at most once (real wheat); a two-country loop goes round once. Side by side, Russia full shock on wheat (2024): linear α 0.9 and cascade share 9 of their top 10 (Spearman 0.96; `data/validation/contagion_cascade_vs_linear.json`). No claim about which is right. Browser check with Cascade: 45 of 45.


## Numbers and layout fixes (2026-12-21)

| Check | How | Result |
|---|---|---|
| Official scores and ranks unchanged (A2, A3, B6) | `test_provisional.py`, `test_replays.py`, `test_contagion.py`: every score field of `countries.json` equal to the earlier commit; only `provisional`, `name` and `former_name` may differ | Pass |
| Thin-data countries get a provisional score, never an official rank | `test_provisional.py`, `web/src/thin.test.ts` | Pass (17 countries) |
| Ranking review rebuilds the published score exactly before testing options | `pipeline/validation/ranking_review.py` asserts equality with every official score and rank | Pass |
| Names = UN M49 English list for all 193 members, with source and date; no old page name left in any output | `test_names.py`, `web/src/names.test.ts` | Pass |
| No teal flash: risk-view fill never returns a trade or context color; the zoom rule is skipped during a flight | `web/src/tealFlash.test.ts`, and frames at 0–4 s for France, the US and Brazil | Pass |
| Headless browser at 1440, 1024 and 390 px: tour to Done, legend once (one key, one title), no teal in the fly-in caption, Naoero found by "Nauru", no clipped tile label, Alliances tab visible, close zooms out | Chrome DevTools script, screenshots in `docs/screenshots/numbers-layout-fixes/` | Pass at all three widths, no page errors |

**Still open:** A1 (Hormuz coast split) waits for IMF PortWatch, which keeps refusing with a rate-limit error; A4.3 waits for the owner's pick of options.

## Live demo (2026-12-21)

| Check | How | Result |
|---|---|---|
| Steps are valid data | `web/src/demo.test.ts`: 13 unique steps, short texts, no typed numbers (only 30, 2021, 3D), every measure, country, commodity, network, replay, chokepoint and panel exists, one coloring mode per step, "estimate, not a forecast" on the scenario, replay and contagion steps, no Hormuz | Pass |
| Welcome card only on a clean first visit | `shouldWelcome` unit cases (key set, any query, any hash, storage errors); browser: clean visit, Skip, reload, Start demo then reload, `?panel=fx`, `#/c/FRA`, `?scn=` | Pass |
| Each step shows its view, the box covers nothing it should not | `web/scripts/demo-browser-check.mjs`: pill, caption, open panel and country on all 13 steps; the outlined element on screen and clear of the box, the legend, the country panel and the rail panel | Pass at 1440, 1024, 390 px |
| Next and Back give the same state; fast clicking | Back through all steps compared with the way forward; 12 quick Next presses end on step 13's view | Pass |
| Restore | Busy view (France on its Economy tab, conflict layer, changed weights, Ranking panel), exit at steps 3 (Skip), 8 (Exit demo), 13 (Done) and with the browser Back button at step 4: same view, address, weights, local and session storage, history length | Pass at all widths |
| Stay on this view | At step 5: the view stays, one history entry, and the address opened in a new page shows the same view | Pass |
| Keys, focus, reduced motion | Arrows move steps (not inside a slider), Esc exits, focus stays in the box and returns to the Demo button; with reduced motion no rotation and no camera flight | Pass |
| No errors; score untouched | No console or page errors; `git diff --stat 94e22b1 -- web/src/score.ts web/src/disruption.ts pipeline/ data/` is empty | Pass |

Totals: 182 of 182 browser checks (61 + 61 + 60), 372 unit tests, 315 pytest. The five older browser checks were re-run with the new key: 352 of 352.

## Layout pass (2026-12-21, branch fix/layout-pass)

Each bug was reproduced in headless Chrome before its fix (before/after screenshots in `docs/screenshots/layout-pass/`). `web/scripts/layout-browser-check.mjs` at 1440x900, 1100x800, 1024x768 and 390x844:

| Check | Result |
|---|---|
| Ranking table: no horizontal scrolling, all 8 headers inside the panel, first row the official #1 | Pass at all four sizes |
| 3D Networks: all 6 axis labels clear of the toolbar, rail panel and canvas edge in the default camera (also checked after Reset camera) | Pass at 1440, 1100, 1024 |
| Phone: the Networks canvas is in the first screen and not covered by the panel; the toolbar does not cover the rail (2D and 3D) | Pass at 390 |
| Search placeholder fits its input | Pass at all four sizes |
| View as buttons never intersect the country panel (top and end of its scroll); panel tabs do not overlap | Pass at 1440, 1100, 1024 (also checked at 1100x768, 1100x700, 900x700) |
| No console or page errors | Pass |

Results: layout check 30 of 30. Re-run: demo 61/61 (1440), 61/61 (1024), 60/60 (390); legend 85/85; personas 131/131; fx 30/30; 375 unit tests. `git diff --exit-code main -- pipeline data web/public/data` passes (no data change); no score, weight, rank, placed rank or globe color changed.

## Ship pass (2026-12-22, branch chore/ship)

| Check | Result |
|---|---|
| Python tests (`pytest`) | 315 passed (110 live checks deselected) |
| Web tests (`npm test`) | 385 passed, 41 files |
| Production build, bundle budget | Pass; entry 143 KB gzipped |
| Clean clone, README steps (venv, `pip install -r requirements.txt`, `pytest`, `npm install`, `npm test`, `npm run build`) | Pass: 314 passed and 1 skipped (the contagion matrix test needs the gitignored BACI archive, as in CI), 385 web tests, build OK. The full data rebuild (`python -m pipeline.build`, about 45 minutes of API calls) was not re-run |
| Browser checks (`web/scripts/*-browser-check.mjs`) on the final build | demo 61/61 (1440), 61/61 (1100), 61/61 (1024), 60/60 (390); layout 30/30; legend 85/85; personas 131/131; fx 30/30; contagion 45/45; replays 61/61. Long headless runs sometimes stalled (an unanswered DevTools call) or timed a lazy panel out; those runs were repeated on a fresh Chrome and passed, the demo check now retries an unanswered call once, the fx check waits up to 20 s for the panel's ECB line, and the demo box on a phone keeps a late-loading panel in view until the visitor scrolls. The last change touches only the phone path, so the desktop demo runs before it stand |
| Routes: home, a country, Hormuz, a replay, Networks, Contagion at 1440, 1100 and 390 px, no console or page errors | 18 of 18 |
| Lighthouse 12 on the local production build (headless Chrome, software WebGL) | Desktop: performance 50, accessibility 100, best practices 100, SEO 100. Mobile: performance 15, accessibility 100, best practices 100, SEO 100. Performance is held down by the 3D globe in software rendering (total blocking time over 5 s); the first run found two accessibility issues in the demo buttons and titles (contrast, heading order), fixed |
| Data unchanged | `git diff --exit-code 0c9f636 -- pipeline data web/public/data` passes |

**Fact-check fixes:** README (bundle 124 → 143 KB; test counts 155+/64+ → 315/385; the default screen and alliance picker now in the left rail; Commodities wording; the thin-data countries now provisional and hatched, not grey; the footer dates), METHODOLOGY (thin-data countries on the overall map), VALIDATION summary (test counts, live checks 45 → 110, coverage rule 60% → 80% with 17 insufficient, stale values 63 → 1,203 of 8,459), How it works (193 covered with 176 ranked and 17 thin data; the alliance picker in the left rail; the legend's layer row).

## Ship blockers (2026-12-22, branch fix/ship-blockers)

**Fix 1: a chokepoint estimate that does not exist is never shown as 0% or "none".** Found by reading the globe: with Suez and Bab-el-Mandeb closed, Germany, France, Spain, Egypt and Saudi Arabia were grey ("none"); with Hormuz closed, Saudi Arabia showed 1.0% and Iran 1.5%.

| Check | How | Result |
|---|---|---|
| Coverage list | `test_coverage.py`: the shipped file equals what the pipeline step produces; for the two-list chokepoints every country is on a side or not estimated, never both; a country on a route side cannot be listed | Pass |
| Curated coasts | `test_coverage.py`: on the drawn map (Natural Earth 1:110m), the countries with a coast on both sides of Hormuz, the Bosphorus and the Danish Straits are exactly the curated ones | Pass |
| Status and numbers | `coverage.test.ts`: DEU, FRA, ESP, EGY, SAU not estimated for Suez; SAU, IRN, OMN and (since the second round) ARE for Hormuz; QAT, IRQ, BHR, KWT still 91.5, 88.7, 88.3 and 86.2%; every estimated country keeps exactly the `exposureOf` number | Pass |
| Never 0% or "none" | `coverage.test.ts`: tooltip, table, list, CSV and legend over nine scenarios; `chokepoints.test.ts`: the chokepoint panel and the country line (Türkiye's stored 3.1% at the Bosphorus is no longer shown) | Pass |
| Mixed scenario | Hormuz and Suez closed: Germany is not estimated, with its Hormuz part as "at least" | Pass |
| Contagion unchanged | `coverage.test.ts`: linear and cascade results for Suez, Hormuz and Malacca match hashes computed with the code on main | Identical; `disruption.ts` and `contagion.ts` are byte-identical to main |

*Known limits:* 122 of the 191 countries with trade data have no Suez estimate, because the route lists only cover the main users of that corridor. Under simulated color-blind vision the "not estimated" grey is close to one middle step of the exposure ramp; the hatch is the second cue. Countries too small for a hatch have the plain grey only.

**Fix 2: country search.** Before: "UK" opened Ukraine, "US" opened Australia, "Korea" opened one of the two Koreas, and "South Korea", "Turkey" or a typo did nothing without a message.

| Check | How | Result |
|---|---|---|
| Names people type | `names.test.ts`: a table of queries and the country each must open (short names, former names, abbreviations, accents, "&" and "and") | Pass |
| Several matches | "Guinea" and "Niger" open the country with exactly that name; "Korea" and (since the second round) "Congo" list both countries to choose from | Pass |
| No match | "zzzz" and one- or two-letter queries without an exact match say so; Taiwan, Kosovo and Palestine say they are not among the 193 UN member states covered | Pass |
| No collisions | No alias equals the name, code or alias of another country | Pass |

**Fixes 3 to 6: layout.** Each was reproduced in headless Chrome first, then added to `layout-browser-check.mjs`.

| Bug | Before | Check now |
|---|---|---|
| What if panel | A 200 px box holding 1,205 px of content; no row of "See all" visible at 1440x900 | Grows with its content, one scrollbar; 13 rows visible at 1440 px, 9 at 1100, 8 at 1024; flows with the page on a phone |
| Networks toolbar on a phone | A 175 px column over the graph | One 37 px row that scrolls sideways, in 2D and 3D; every button reachable |
| Caret under "Geopolitical exposure" | Wrapped to a second line with a wide font | One line for BRA and IRN with Verdana in place of a wide Linux font |
| Currencies at 1024 px | The table needed 402 px of 395 with a 15 px scrollbar | Fits at 1440, 1100 and 1024 px with a forced 15 px scrollbar |

Before and after, taken in headless Chrome on `main` and on this branch: [`docs/screenshots/ship-blockers/`](docs/screenshots/ship-blockers/) (Suez and Hormuz on the globe, the What if panel, Networks on a phone).

**Independent review of the whole diff** (a fresh read-only subagent, given only the brief and the diff). Two findings were reproduced in the browser before the fix.

| Found | Fixed |
|---|---|
| Opening a country during a scenario repainted it in its risk color (US and Canada: population density) under the "Trade exposed" legend; the same on main | The opened country keeps the scenario color and hatch |
| A hovered or selected not-estimated country rose above its hatch and looked plain grey | It stays flat below the hatch |
| The country chokepoint line said "no chokepoint dependence ≥ 5%" for 37 countries that have one, because `chokepoints.json` stores only the 15 most dependent countries per chokepoint | The line now says exactly that: among, or not among, the 15 most dependent |
| If `coverage.json` cannot load, panels said "Loading…" forever and the globe showed risk colors without a word | A message says no shares are shown and why |
| Contagion round 0 colored a partial direct hit like an estimate | It has the "direct hit not estimated" color; the model numbers are unchanged |
| The scenario headline vanished when no country could be ranked (Hormuz with Panama) | It says how many countries are not estimated |

*Left as is:* Monaco and Liechtenstein are in `coverage.json` (they are in neither route list), but the What if panel counts them as "no data", so the chokepoint panel lists 124 countries for Suez and the What if panel 122.

**Full run on the final build:** 460 front-end tests, 322 pipeline tests (110 live checks deselected), build and bundle check (146 KB gzipped), and 589 of 589 browser checks: demo 182 (61 + 61 + 60), personas 131, legend 85, replays 61, layout 55, contagion 45, currencies 30. `git diff main -- web/public/data` shows only the new `coverage.json`; scores, ranks and pillars are identical for all 193 countries.

### Second round (2026-12-22)

**Blank page when moving between the map and Compare, How it works or Sources.** *Cause:* `Dashboard` in `App.tsx` returned early for these pages above eleven hooks added with the live demo. React needs the same hooks on every render, so a change of view gave it fewer (error #300) or more (error #310) hooks and it removed the whole page. *Trigger:* on the map, press Compare to…, Sources or How it works; or open one of those addresses directly and go back to the map. *Fix:* the returns now stand below the last hook. *Tests:* `hookOrder.test.ts` fails if any hook stands below an early return (it listed the eleven before the fix); `views-browser-check.mjs` opens every page both ways, by link, Back button, footer and during the demo: 3 of 25 checks passed before the fix, 25 of 25 after.

**The UAE is not estimated for Hormuz.** Fujairah lies outside the strait. `test_coverage.py` now looks at coast edges on the drawn map and finds the UAE with the other three by itself (the earlier test looked at single points and missed that coast). `exposure.json` is unchanged and the UAE stays in the Gulf route group, so no other country's number moved (`coverage.test.ts` pins India at 13.36% and compares every estimated country with `exposureOf`). Contagion keeps its numbers and says that the UAE's may be overstated.

**Panama no longer turns every country "not estimated".** `coverage.test.ts`: for Hormuz, Suez, and both, adding Panama leaves the status, number, reason and rank of every country exactly as without it, and the line "Panama is not estimated. These figures leave it out." appears; Panama alone stays not estimated for every country, without a table. This replaces the earlier behaviour, and its test.

**One name matching for every country box.** "Cut trade" and Contagion "Add origin" used their own exact comparison, so "UK" did nothing and said nothing. They now share `matchCountries` with the search ("Cut trade" lists choices per box). `search-browser-check.mjs` types into all five boxes; typing "Niger" in "Add origin" no longer adds Niger on the way to "Nigeria".

**Hormuz in the README main image and demo step 5.** Suez has no estimate for 124 countries, Hormuz for 4. `demo.test.ts` used to require that the demo never shows Hormuz, because the coast question was open; it now requires Hormuz in the what-if step only, and that the Suez preset stays in the app. The replay and contagion steps keep Suez.

**Full run after the second round:** 469 front-end tests, 322 pipeline tests (110 live checks deselected), build and bundle check (147 KB gzipped), and 629 of 629 browser checks: demo 182, personas 131, legend 85, replays 61, layout 55, contagion 45, currencies 30, moving between pages 25, country boxes 15. Only the new `coverage.json` differs from `main` in `web/public/data`; `countries.json` is byte-identical.

### Globe start-up and the Panama caption (2026-12-22)

**With "reduce motion" on, the globe often never finished starting.** *Cause:* react-globe.gl can report ready before React has attached the globe's ref. `onReady` in `GlobeView.tsx` then returned without setting up, and the globe reports only once, so an opened country did not move the globe and its panel stayed on loading bars. *Fix:* set-up runs once when both have happened, in either order (`startGate.ts`), with no timers and no special case for reduced motion. *Tests:* `startGate.test.ts`, and seven new steps in `views-browser-check.mjs`. On the build before the fix, map → France with reduced motion failed and Egypt opened directly failed 2 of 5 times; with the fix all 32 checks pass.

**Panama alone no longer claims to show trade exposure.** Panama has no country estimate, so the map keeps the risk colors; the caption now says so (`mode.test.ts`).
