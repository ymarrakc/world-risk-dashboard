# Progress: final iteration (resume here)

Rules: see the pasted brief in the session; keep-as-is except listed items. Tick each phase after tests + commit.

- [x] Phase 1: score (Economic = inflation, growth, unemployment; dependency = openness, partner concentration, energy imports; conflict test Spain ≈ 0, Ukraine ≈ 100)
- [x] Phase 2: ranks (1 = least risky everywhere; new rank sentence; table flip toggle)
- [x] Phase 3 (blocs: EAEU added; BRICS/ASEAN/Arab League/OPEC & pacts unverifiable → documented; main exports blocked by Comtrade quota): overview / sources / blocs & pacts / relations without WTO / disputed areas
- [x] Phase 4: focus mode (tighter zoom, grey others, double-click / Esc / button to exit)
- [x] Phase 5 (power plants via WRI GPPD; GEM fields/mines and USGS minerals skipped): energy section + energy sites layer + critical minerals
- [x] Phase 6 (OECD CRC benchmark instead of agency ratings): validation (ratings benchmark, stability tests)

## Fix + alliances pass
- [x] 1. Alliance sources (BRICS, ASEAN, Arab League, OPEC via Wikipedia × Wikidata; OPEC+ skipped)
- [x] 2. Alliance dropdown + highlight + legend
- [x] 3. Main exports (Comtrade cache/retry, batched; 146 countries; WITS empty; hidden if none)
- [x] 4. Coverage ≥ 80% to rank/color
- [x] 5. Currency label (metropolitan only)
- [x] 6. Docs (reserve currency limitation; OECD CRC scope)


## Four-stage pass (resume here; brief pasted in the session)
Rules: change only what is listed; tests before every commit; tick each substage. Cut order if short: Stage 4 optional → Stage 4 → Stage 3 → Stage 2.5.

- [x] 1.1 Disputed areas always visible (dotted hatching, legend row, focus dimming)
- [x] 1.2 Alliance dropdown in the top bar; one state at a time
- [x] 1.3 Overview: header line, 3×3 grid, languages + one-line currency, collapsible previews, short export labels
- [x] 1.4 Relations stripes (hostile "/", cooperative "\\", dynamic legend, one-line tooltip, tint for small countries)
- [x] 1.5 Small fixes (rotate pause, "membership unclear", US–Japan treaty added)
- [x] Checkpoint 1 (1024/1440 layout, no JS errors, 60 fps with stripes, README screenshots)
- [x] 2.1 Economic pillar: HDI (or export concentration) + GDP growth volatility
- [x] 2.2 External debt indicators (count when present; income-group bias check)
- [x] 2.3 Geopolitical fallback: dependency needs 2 of 3, else pillar unavailable
- [x] 2.4 Re-run validation; new unit tests
- [x] 2.5 Docs refresh
- [x] Checkpoint 2 (Ukraine, Spain, Canada, US, Samoa/Barbados spot-checked; live Color by checked after deploy)
- [x] 3.1 IMF IMTS partners (2025, 190 UN members; mirror flagged) — BACI cross-check done (93/190 same top-3 set, 168 share ≥ 2)
- [x] 3.2 Relations fill by trade share (teal ramp) + legend row + tooltip
- [x] 3.3 Geopolitics tab: Top 5 trading partners; Allies and treaty partners (rows fly the globe)
- [x] 3.4 Tests (shares 0–100, provenance, valid ISO3, list = map) + Sources page + DATA_SOURCES
- [x] Checkpoint 3 (France–China, Germany–US, Samoa checked headless; 61 fps)
- [x] 4.1 Entry ("Compare to…" in the panel header), #/compare/AAA/BBB, ⇄ swap, Back to globe, same country rejected
- [x] 4.2 Plain page, compact weights bar (shared state), Reset, default/custom label
- [x] 4.3 Two columns: true-scale equal-area maps (regions, capital + 3 cities, scale bar, area, size sentence, main landmass + note, outline fallback, True scale / Fit to frame, >40× inset), aligned rows
- [x] 4.4 Between them strip
- [x] 4.5 (optional) "▲/▼ vs default" deltas — done; tiny flat world map — skipped
- [x] 4.6 Tests (swap, direct URL, same-country rejected, missing data, scores = main view; 1024/1440 checked headless)
- [x] 4.7 Map tests (shared scale, Japan/Tunisia ratio 2.37 vs 2.31, regions vs outline, no overflow, toggle; 61 fps)

## Compare page redesign (resume here; brief pasted in the session)
- [x] 1 Top bar (Back to globe, centred A ⇄ B, compact weights on the right)
- [x] 2 Hero cards (accent top border and score, rank sentence, difference line; "Not ranked" skips it)
- [x] 3 Drivers line (two pillars with the largest weighted contribution to the gap)
- [x] 4 Between them: Trade (IMF IMTS both ways + partner rank), Sanctions and conflict, Alliances and treaties (Relations stripe colors)
- [x] 5 One shared map canvas (equal-area, one scale, common baseline, accent-tinted regions, capital + 2 cities, scale bar, "N× larger by area", toggle, >40× inset, islands/exclaves kept, disputed areas dotted)
- [x] 6 Compact weights line ("Weights: default/custom" + Reset; expands the sliders)
- [x] 7 Rows (value | label | value; five groups; mirrored pillar bars; better value bold + accent underline)
- [x] 8 Drill-downs per pillar (collapsed; geopolitical split into security and dependency)
- [x] 9 Responsive (≤ 1024px: stacked hero, cards and maps; no horizontal scroll)
- [x] 10 Tests (routing, hero, difference/drivers, Not available, better marker, weights collapse, drill-downs, shared map scale)

## Commodities feature (branch `commodities`)
- [x] Part 1 data pipeline (`pipeline/commodities.py` → `web/public/data/commodities/`), tests, score snapshot
- [x] Part 2 UI (Commodities card, globe recolor + legend + Back to risk score, top lists, country-panel section)
- [x] Part 3 tests and validation (ranges, provenance, panel snapshot, byte-identical scores, sanity checks, load time / FPS)
- [x] Docs (METHODOLOGY §13, VALIDATION, DATA_SOURCES, README, Sources page)

## Networks feature (branch `networks`)
- [x] Pipeline (`pipeline/networks.py` → `web/public/data/networks/`: registry + 10 networks, metrics, checks) and tests
- [x] UI (toggle, picker, Globe arcs | Graph, strength modes, filters, legends, ego view, ranked metrics, Network metrics section)
- [x] Validation (edges, provenance, sanity checks, NMI, regression, unchanged views, performance, accessibility)
- [x] Docs (METHODOLOGY §14, VALIDATION, DATA_SOURCES, README, Sources page)

## Chokepoints (2026-12-20, branch `chokepoints`)
- [x] Data pipeline (`pipeline/chokepoints.py`, PortWatch + BACI estimates)
- [x] Layers toggle, markers, tooltip, side panel, exposure ring
- [x] Tests (schema, helpers, card, toggle)
- [x] Docs (METHODOLOGY §15, VALIDATION, DATA_SOURCES, Sources page, README, AGENT_LOG)
- [x] Chokepoints: cyan markers + risk ring, Trade routes layer, routes tests, docs
- [x] Maritime layers merged into one toggle; routes thicker with halo and hit area
- [x] Disruption (what if): pipeline, exposure + network removal, presets, URL, CSV, alternatives, ghosted graph, docs
- [x] Polish pass: speed, URL state, clarity, accessibility, tour, freshness, README, repo hygiene
- [x] Networks 3D view (2D/3D switch, height = risk, camera views, ghosting, fallback, tests)
- [x] US states: pipeline, state data coloring, state panel, commodity link, tests, docs
- [x] Calm UI pass: rail, top bar, short panel, legend chip, fewer labels, styling, responsive

## Currencies panel (2026-12-20)
- [x] Step 0: sources checked (Frankfurter v2 with `providers=ECB`, BIS WS_EER, IMF COFER), reported before building
- [x] Step 1: pipeline (`pipeline/fx.py` → `web/public/data/fx/fx.json`; run from `build.py` and on its own)
- [x] Step 2: pipeline tests (`pipeline/tests/test_fx.py`, 23 tests; score snapshot unchanged)
- [x] Step 3: Currencies rail panel, country-panel ECB line, `?panel=fx`, How it works and Sources entries
- [x] Step 4: `fx-refresh` workflow (weekdays, FX data only, then starts the deploy). Not yet run on GitHub
- [x] Step 5: web unit and rail tests; headless browser check at 1440 and 1024 px (30 of 30), screenshots; bundle budget
- [x] Step 6: docs (DATA_SOURCES, METHODOLOGY §18, VALIDATION, README, AGENT_LOG, PROGRESS)

## Replays (2026-12-20)
- [x] Step 0: sources checked (PortWatch daily back to 2019, Cape of Good Hope = chokepoint7; Eurostat nrg_ti_gasm, million m³, EU27), event dates sourced and corrected
- [x] Step 1: curated events (`data/curated/replays.json`) and `pipeline/replays.py` → `web/public/data/replays/replays.json`
- [x] Step 2: descriptive figures defined once (baseline, event average, change, Russia's share); METHODOLOGY §19
- [x] Step 3: Scenarios | Replays switch, replay cards and detail, chart, model vs observed, `?replay=` with Back/Forward, Copy link, one mode at a time; Tour, How it works, Sources. Gas member map cut (member data record the arrival country)
- [x] Step 4: pipeline tests (25), web tests (15), browser check at 1440 and 1024 px (61 of 61), screenshots, bundle budget
- [x] Step 5: docs (DATA_SOURCES, METHODOLOGY §19, VALIDATION with the model-vs-observed table, README, AGENT_LOG, PROGRESS)

## Persona presets (2026-12-20)
- [x] Step 0: synced main (df84ff4), every setting checked, the three addresses opened by hand (one pill each, no console errors)
- [x] Step 1: `web/src/personas.ts` (PERSONAS, personaState, personaSearch) and tests
- [x] Step 2: `runPersona` in App (clears the current view, sets the preset through the existing setters; the URL effects write the address)
- [x] Step 3: "Start as" row in the Start here cards (who line, title, aria description); How it works. Tour unchanged (no Start here step)
- [x] Step 4: tests, headless browser check at 1440 and 1024 px (93 of 93), screenshots, bundle budget, score untouched
- [x] Step 5: docs (README, VALIDATION, METHODOLOGY §6 sentence, AGENT_LOG, PROGRESS)
- [x] Fix: the presets moved to an always-visible "View as" control at the bottom right (the Start here cards hide when a panel is open); browser check 131 of 131

## Contagion (2026-12-20)
- [x] Step 0: repo and data checked (BACI 2022–2024, denominators, networks, Disruption reuse, graph hooks, colors, backtest sources)
- [x] Step 1: exposure matrices W (import and export side) for Trade and six commodities; tests
- [x] Step 2: linear model in `web/src/contagion.ts` (iteration, convergence, direct solve, channels, spreader, fragility); tests
- [x] Step 3: Networks toolbar toggle, lazy ContagionPanel, impact colors, one mode at a time; Tour, How it works, Sources
- [x] Step 4: `?ctg=` share link with Back/Forward
- [x] Step 5: browser check at 1440 and 1024 px (45 of 45 with Cascade), screenshots
- [x] Step 6: backtests (wheat 2022, gas 2022, Ever Given, Abqaiq) on pre-event BACI HS17, sensitivity sweep, "How this was checked"
- [x] Step 7: Cascade mode (DebtRank-style)
- [x] Step 8: docs (METHODOLOGY §20, DATA_SOURCES, VALIDATION, README, AGENT_LOG, PROGRESS)


## Numbers and layout fixes (2026-12-21)
- [x] Step 0: plan and decisions (Suez/Malacca gap inside A1, Part B while A4 is decided, Monaco provisional)
- [x] A2: provisional scores for thin-data countries (official scores and ranks unchanged)
- [x] A3: one-line pillar explanation
- [x] A4.1–A4.2: ranking review report and options (`docs/ranking-review.md`); **waiting for the owner's pick before A4.3**
- [x] B1–B2: closing zooms out; an open country sits clear of the panel
- [x] B3: tour Done button in Next's place
- [x] B4: legend shown once; tour box never covers it
- [x] B5: no teal flash on fly-in
- [x] B6: UN M49 names (Naoero kept, "formerly Nauru"), tile labels wrap, tabs wrap on a phone
- [x] Final browser check at 1440, 1024 and 390 px, screenshots
- [ ] A1: Hormuz coast split; blocked, IMF PortWatch keeps returning a rate-limit error (code 429)
- [ ] A4.3: after the owner's OK

## Live demo (2026-12-21)
- [x] Step 0: sync, the 7 findings checked, the 13 addresses checked, plan
- [x] Step 1: steps as data (`web/src/demo.ts`), seen key `wrd:demo:v1`, `shouldWelcome`
- [x] Step 2: one apply function for steps and restore; address, history and storage frozen during the demo
- [x] Step 3: welcome card, Demo button, demo box, keyboard and focus, placement; old tour removed
- [x] Step 4: unit tests, browser check at 1440/1024/390 px (182 of 182), older checks moved to the new key
- [x] Step 5: docs (How it works, README with a screenshot, VALIDATION, AGENT_LOG, PROGRESS)
- [ ] Skipped (cut list, first item): loading the next step's file early
