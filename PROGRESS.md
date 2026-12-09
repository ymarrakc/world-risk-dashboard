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
