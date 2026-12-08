# World Risk Dashboard

An interactive 3D globe for **country risk and geopolitics**. It combines macro data, governance, organized violence, sanctions, trade disputes and alliances into a transparent, adjustable risk score. Every number shows its source and as-of date.

> Final project for CSCI-B 490 (Agentic Programming), Indiana University, Fall 2026.

**Live site:** https://ymarrakc.github.io/world-risk-dashboard/ · **How it works:** [/#/how](https://ymarrakc.github.io/world-risk-dashboard/#/how)

![tests](https://github.com/ymarrakc/world-risk-dashboard/actions/workflows/tests.yml/badge.svg) ![deploy](https://github.com/ymarrakc/world-risk-dashboard/actions/workflows/deploy.yml/badge.svg)

![Globe colored by overall risk, with ranking and weight sliders](docs/screenshots/01-globe.png)

## What it does

- **Globe:** colors all 193 UN member states by any measure. Options are the overall risk score, the three pillars, any of the 12 scored indicators (inflation, debt, WGI political stability, UCDP fatalities, sanctions…) or context series. The globe supports drag, zoom and auto-rotate. Hovering lifts a country and shows a tooltip with the value, year and source. Clicking a country flies the camera to it, and colors tween smoothly when the measure or weights change.
- **Country panel:**
  - **Overview:** score, rank, coverage, pillar bars, 5 key facts; more facts and migration in collapsed sections.
  - **Economy** and **Governance:** 10-year trend lines, stale and IMF-fallback badges, V-Dem regime type, and leaders per Wikidata.
  - **Conflict:** UCDP fatalities and conflicts, named as UCDP names them.
  - **Geopolitics:** sanctions, arms embargoes and WTO disputes, each with a source link.
  - **Alliances:** bloc chips.
- **Layers:**
  - Relation arcs to the selected country's counterparties: orange for sanctions, violet for arms embargoes, aqua for trade disputes. UN sanctions show as a ring.
  - UCDP conflict events, aggregated to 1° cells and sized by fatalities.
  - A bloc picker that highlights EU, NATO, AU, G7, G20 or GCC members.
- **Analysis tools:**
  - A sortable, searchable ranking table linked to the globe.
  - Pillar weight sliders that re-score and re-rank all countries live, in the browser, with the same formula as the pipeline.
- **Transparency:** an "About the score" modal, a [How it works](https://ymarrakc.github.io/world-risk-dashboard/#/how) page, a data-as-of footer, and links to every source.

| Country panel (Argentina, Economy) | Sanctions and dispute arcs (Russia, Geopolitics) |
|---|---|
| ![](docs/screenshots/02-country-economy.png) | ![](docs/screenshots/03-geopolitics-arcs.png) |

| NATO highlighted + UCDP conflict events (Ukraine, Conflict) | How it works |
|---|---|
| ![](docs/screenshots/04-bloc-conflict-layer.png) | ![](docs/screenshots/05-how-it-works.png) |

**Demo deep links:**
- [Russia, Geopolitics](https://ymarrakc.github.io/world-risk-dashboard/#/c/RUS/geopolitics)
- [NATO + conflict layer](https://ymarrakc.github.io/world-risk-dashboard/?bloc=NATO&layers=conflict&measure=pillar_conflict)
- [Inflation map](https://ymarrakc.github.io/world-risk-dashboard/?measure=inflation)
- [Argentina, Economy](https://ymarrakc.github.io/world-risk-dashboard/#/c/ARG/economy)

## How the risk score works

1. **Orient** every indicator so that higher = riskier. Inflation is scored as its distance from 2.5%, because deflation is a risk too.
2. **Percentile-rank** each indicator across UN members, from 0 to 100. Ranks are robust to outliers such as hyperinflation or war deaths, unlike z-scores.
3. **Average the indicators into pillars:** Economic (5 indicators), Governance (4 WGI estimates), Conflict & sanctions (UCDP fatalities, sanctioning senders, arms-embargo senders). Missing values are skipped, never treated as 0.
4. **Combine the pillars** with a weighted mean: 45 / 35 / 20 by default, adjustable with the sliders.
5. Countries with **less than 60% coverage** of the data-limited indicators are shown as "insufficient data" and not ranked.

Regime type, leaders, alliances and trade disputes are **context only** and never enter the score. Full reasoning: [METHODOLOGY.md](METHODOLOGY.md).

## Validation

152 pipeline tests and 16 front-end tests, run in CI on every push. Highlights:
- **Exact source fidelity:** 45/45 values match fresh source API calls.
- **Join integrity:** 193/193 countries have geometry. The Natural Earth `-99` codes are caught, and every unscored polygon is on a reviewed list.
- **Score math:** properties such as direction flips, symmetric inflation, weight reordering and skipping NaN values.
- **Browser = pipeline:** the TypeScript scoring matches Python for all 193 countries.
- **Data checks:** provenance on every value, staleness flags, relation-schema checks, bloc counts against official lists, and conflict cells summing to the country totals.

The 12 real bugs these checks caught are listed in [VALIDATION.md](VALIDATION.md).

## Data sources

All sources are free and fetched by the pipeline. Nothing is hand-typed.
- **Macro and governance:** World Bank WDI and WGI, IMF WEO (via SDMX).
- **Context:** V-Dem regime types (via OWID), Wikidata (leaders, capital, languages, currency), UN DESA migrant stock.
- **Conflict:** UCDP GED 26.1.
- **Sanctions and embargoes:** EU Sanctions Map (EU and UN regimes), US OFAC, UK government.
- **Trade disputes:** WTO dispute settlement data.
- **Blocs:** each organization's official member page.
- **Map:** Natural Earth.

Licenses, endpoints, coverage and the sources that were blocked (with the fallback used for each) are in [DATA_SOURCES.md](DATA_SOURCES.md).

## Running it locally

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m pipeline.build          # fetch + process everything -> web/public/data/ (about 5 min first run; cached after)
pytest                            # offline validation suite
pytest -m live                    # source-fidelity checks against the live APIs
python -m pipeline.fetch.un_members   # (optional) refresh the UN member list from un.org

cd web
npm install
npm run dev                       # http://localhost:5173
npm test                          # front-end tests
npm run build && npm run preview  # production build at http://localhost:4173/world-risk-dashboard/
```

## Repository layout

```
pipeline/fetch/       one module per source (worldbank, wgi, imf, regime, facts, migration, naturalearth,
                      un_members, ucdp, sanctions, trade, alliances, government)
pipeline/transform/   indicators (latest value, fallback, staleness), score, conflict
pipeline/build.py     runs everything and writes the JSON
pipeline/tests/       pytest suite (fixtures are trimmed real API responses)
data/curated/         UN member list (generated from un.org) and the alliance overrides template
web/src/              React + TypeScript app (react-globe.gl, recharts)
web/public/data/      pipeline output shipped with the site
```

## How coding agents were used

The project was built mostly by Claude Code working from [CLAUDE.md](CLAUDE.md). It covered the source checks, the pipeline, the tests, the front end and the docs. Every decision the agent made autonomously is logged with its reasoning in [AGENT_LOG.md](AGENT_LOG.md), along with the places where it had to correct itself. Examples: reversing a coverage rule that let North Korea rank 9th with no economic data, and pulling trade disputes out of the score after they made Germany look as conflict-exposed as Israel.

## Limitations

- Scores are relative, so a world-wide deterioration doesn't move them. Data vintages also differ by country; 63 stale values are flagged.
- Sanctions are counted by sender, not by severity. US and UK arms embargoes aren't captured.
- BRICS, ASEAN, OPEC and the SCO are not shown, because their official member lists could not be fetched and Wikidata was wrong for them. They can be added through `data/curated/alliances_overrides.json`.
- Leaders are as listed on Wikidata on the build date. Left/right ideology was not built.

See [VALIDATION.md](VALIDATION.md#known-limitations) for the full list.
