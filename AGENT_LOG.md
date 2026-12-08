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

## Decisions made autonomously (logged instead of asked)

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Scored universe = 193 UN members from un.org, not Wikidata | Wikidata "member of UN" returns historical states and misses Denmark (membership is on "Kingdom of Denmark"); un.org is the authority |
| 2026-12-08 | UN members too small for Natural Earth 110m (28, e.g. Singapore, Malta, Pacific islands) are drawn as clickable points at NE 50m label coordinates | Every scored country must be reachable on the map; 50m polygons are too heavy for the globe |
| 2026-12-08 | Kosovo is keyed as `XKX` (World Bank code); NE `KOS` and IMF `KOS`/`UVK` are aliased to it | One join key per entity |
| 2026-12-08 | IMF fallback fills only *absent* World Bank values, never replaces stale ones | Simple, auditable source choice; staleness is flagged instead |
| 2026-12-08 | Source-fidelity test is marked `live` and skipped in CI by default (`pytest -m live`) | Network-dependent; sources update between runs, which would make CI flaky |
