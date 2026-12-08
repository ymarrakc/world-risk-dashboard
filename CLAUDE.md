# Master Prompt — Global Country Risk & Geopolitics Dashboard

> Paste this whole file into your coding agent at the start of the project (or save it in the repo as `CLAUDE.md` / `AGENTS.md` so the agent re-reads it every session). Fill in the `[BRACKETED]` fields first.

---

## 1. Who I am and what this is

I'm a Data Science student (finance minor) building an **individual final project for a class on building software with coding agents**. The grade depends on three things:

1. **Working software** that I actually want, built mainly with coding agents
2. **Validation**: evidence the software is correct (tests, data checks, a write-up)
3. **A demo**

It's submitted as a **public GitHub repo** by **Saturday, December 12, 2026** (last day of classes). The repo must contain the code, the validation, and the demo (an interactive web page or a video walkthrough, or a link to it). There is also a **live demo to the class during the week of Dec 7–11**, so a working, deployed build is needed *before* the final deadline.

**Grading criteria:** (1) **ambition** of what was built, (2) **comprehensiveness of validation**, (3) **clarity of the demo**. The course expects the techniques from class: testing, reviewing, and iterating on code.

**We have about 5 days.** A smaller finished product beats a bigger unfinished one. **Always protect the core features before adding extras.**

Career angle: I'm aiming for financial data science, quant analytics, and consulting. The project should read as a **country-risk / macro / geopolitical analysis tool**, the kind of thing used in sovereign debt, emerging-markets, and macro work. It should not read as a trivia globe.

## 2. The product in one paragraph

An interactive 3D globe. The user picks a measure (overall risk score, inflation, GDP growth, debt, political stability, sanctions exposure…) and every country is colored by it. Clicking a country opens a side panel with its macro snapshot, governance and government info, alliance memberships, active conflicts, sanctions, trade disputes, and a short Wikipedia summary for context. Map layers show conflict events as points and bilateral relationships (sanctions, embargoes, trade wars) as arcs between countries. A ranked table and adjustable risk weights turn the map into an analysis tool.

## 3. Hard constraints

- **No backend.** A Python pipeline fetches and processes the data and writes **static JSON** into the front end. The site is static and hosted on **GitHub Pages**.
- **Free data sources only.** Check each source's license and terms and record them in `DATA_SOURCES.md`. Some sources are non-commercial only, which is fine for a class project, but say so.
- **Every data point carries its source and an `as_of` date.** Nothing is shown without provenance.
- **Never quietly fill in missing data.** Show missing as missing, plus a data-coverage indicator.
- **Neutrality (see §8)** is a requirement, not a nice-to-have.
- **Ask me before** adding a dependency heavier than the stack below, changing the architecture, or starting P2 work.

## 4. Stack

| Layer | Choice |
|---|---|
| Pipeline | Python 3.11+, `requests`, `pandas`, `pytest` |
| Output | Static JSON in `web/public/data/` |
| Front end | React + Vite + TypeScript, `react-globe.gl` (three.js) |
| Charts | Lightweight (e.g. `recharts`) for trend lines in the panel |
| Country shapes | Natural Earth admin-0, 110m or 50m |
| Hosting | GitHub Pages |
| Refresh | Scheduled GitHub Action (weekly) that re-runs the pipeline and commits updated JSON |

**Join key:** ISO 3166-1 alpha-3 country codes. Natural Earth's `ISO_A3` field contains `-99` for some countries (e.g. France, Norway, Kosovo). Use `ISO_A3_EH` / `ADM0_A3` and handle these cases explicitly. Kosovo (`XKX`) and Taiwan need a deliberate decision, written down.

## 5. Repo layout

```
/pipeline
  fetch/            one module per source (worldbank.py, imf.py, wgi.py, ucdp.py, sanctions.py, trade.py, alliances.py, government.py, wikipedia.py)
  transform/        cleaning, joining on ISO3, percentiles, risk score
  build.py          runs everything, writes JSON
  tests/
/data
  raw/              cached raw pulls (gitignored if large)
  curated/          hand-maintained JSON/YAML (alliances, overrides), each with source + as_of
/web
  src/              React app
  public/data/      pipeline output
DATA_SOURCES.md     every source: URL, license, coverage, update frequency, caveats
METHODOLOGY.md      risk score math and reasoning, neutrality rules
VALIDATION.md       what was tested, results, known limitations
README.md
```

## 6. Modules and data sources

At the start of the project, **check that each source works and that you can access it** (API keys, sign-up, whether the endpoint is still live). Report problems to me and use the fallback listed, rather than inventing data.

### 6.1 Macro / economic (P0)
- **World Bank API** (no key): GDP growth, inflation (CPI), current account (% GDP), total reserves (months of imports), unemployment. Also population and GDP for context.
- **IMF DataMapper API**: general government gross debt (% GDP), and IMF forecasts where useful. Prefer this to World Bank for debt, which has poor coverage.
- Pull about 10 years of history for trend lines. The latest value is the most recent non-null year; store that year.

### 6.2 Governance & stability (P0)
- **Worldwide Governance Indicators** (via the World Bank API or the WGI site): Political Stability & Absence of Violence, Rule of Law, Control of Corruption, Government Effectiveness.
- **Regime type**: V-Dem "Regimes of the World" (closed autocracy / electoral autocracy / electoral democracy / liberal democracy).

### 6.3 Geopolitical conflict (P0 for wars, P1 for the rest)
Treat "conflict" as a spectrum of hostility, each type with its own data:

| Type | What it covers | Source | Fallback |
|---|---|---|---|
| **Armed conflict / war** | Interstate war, civil war, insurgency; intensity by battle deaths | **UCDP** (Georeferenced Event Dataset + conflict-level data; API may require a free token). Optional: ACLED (needs registration, check terms) | Latest UCDP yearly download |
| **Sanctions** | Who sanctions whom, type (trade, financial, arms, travel, sectoral) | **Global Sanctions Data Base (GSDB)** for country-pair sanctions (may need an access request); **OpenSanctions** for current listed programs and entities (non-commercial license) | Curated JSON of major active sanctions regimes (US/OFAC, EU, UK, UN) with source links |
| **Embargoes** | Arms embargoes and full trade embargoes | **SIPRI Arms Embargoes Database** (no API, so a curated JSON built from it) and UN Security Council sanctions lists | Curated JSON |
| **Trade wars / tariff disputes** | Tariff escalations, export controls, retaliatory measures between pairs of countries | **Global Trade Alert** (check access); **WTO dispute settlement** cases | Curated JSON of major active disputes, each with source + as_of |

**Data model: bilateral relations**
```json
{
  "from": "USA", "to": "IRN",
  "type": "sanction" | "embargo" | "trade_dispute" | "armed_conflict",
  "subtype": "financial" | "arms" | "tariff" | "export_control" | "interstate_war" | ...,
  "status": "active" | "eased" | "ended",
  "start": "YYYY-MM-DD", "end": null,
  "source": "url", "as_of": "YYYY-MM-DD"
}
```
Multilateral regimes (EU, UN) are a sender bloc. Store them as `from: "EU"` and expand to members only when drawing.

**On the globe:** clicking a country draws **arcs** to its counterparties, colored by type (sanction, embargo, trade dispute, armed conflict), with direction shown (imposed vs. received). A layer toggle shows UCDP conflict events as points sized by fatalities.

### 6.4 Alliances & blocs (P1)
Membership of major organizations, e.g.: **EU, NATO, BRICS, G7, G20, ASEAN, African Union, Arab League, GCC, OPEC / OPEC+, SCO, CSTO, Mercosur, USMCA, CPTPP, RCEP, AUKUS, Quad, Five Eyes, Commonwealth.**

- **Primary source: Wikidata** (SPARQL on "member of", P463, with start/end qualifiers), so membership comes from a query instead of being typed by hand.
- **Check against each organization's official member list** and store the result in `data/curated/alliances.json` with `source` and `as_of` per organization.
- **Membership changes** (e.g. BRICS expansion, NATO accessions). **Do not rely on your training data for current member lists.** Verify against current official sources and flag anything ambiguous (partner vs. full member, invited vs. joined) as a separate status rather than guessing.
- Distinguish types: **military alliance** (NATO, CSTO), **economic / trade bloc** (EU, Mercosur, RCEP…), **political / diplomatic forum** (G7, G20, BRICS, SCO), **commodity cartel** (OPEC).
- UI: a bloc picker that highlights all members on the globe; chips in the country panel; optional "shared memberships" when comparing two countries.

### 6.5 Government: current state (P1)
For each country:
- **Head of state and head of government** (Wikidata P35 / P6, with start dates)
- **Regime type** (from §6.2)
- **Ruling party / coalition** and **ideological orientation of the executive** on: `left`, `center-left`, `center`, `center-right`, `right`, plus `not_applicable` for non-partisan, military, absolute-monarchy, or one-party systems where a left/right label is misleading
- **Last and next national election dates** where available

Sources for ideology, in order of preference:
1. **V-Party (V-Dem)**: party-level left-right scores, broad global coverage
2. **ParlGov**: parties and cabinets, strong for Europe / OECD
3. **Database of Political Institutions (DPI)**: executive party orientation variable
4. **Manifesto Project**: OECD coverage

Rules:
- Ideology is **always attributed to a named dataset** and shown with that dataset's year. These datasets lag, so **governments that changed since the dataset's last update must be flagged** as "orientation data predates current government." Don't fill the gap from model knowledge.
- Provide `data/curated/government_overrides.json` for manual corrections. Every override needs a source URL and date.
- Show ideology as a label plus the dataset's numeric score, not as a value judgment.

### 6.6 Context (P0, small)
- **Wikipedia REST page-summary API**: a 2–3 sentence summary and a link per country. Don't write country descriptions ourselves.

## 7. Composite risk score (P0): methodology

Explain every step in `METHODOLOGY.md` *and* in an "About the score" modal in the app: what each step measures and why it takes that form.

1. **Choose indicators**, grouped into pillars:
   - **Economic**: inflation, GDP growth, government debt/GDP, current account/GDP, reserves (months of imports)
   - **Governance**: WGI Political Stability, Rule of Law, Control of Corruption, Government Effectiveness
   - **Conflict & sanctions** (P1 once data exists): conflict intensity (UCDP fatalities, log-scaled), number and severity of sanctions *received*, active embargoes, active trade disputes
2. **Normalize with percentile ranks across countries (0–100).** *Why:* the indicators are in different units (percent, months, index points), so they can't be averaged directly. A percentile puts everything on one scale ("riskier than X% of countries"). Percentiles beat z-scores here because a few extreme cases (hyperinflation, war fatalities) would squash every other country toward the middle under a z-score. A percentile only uses the order, so outliers can't distort it. *Cost:* you lose information about how big the gaps are; note this as a limitation.
3. **Point every indicator the same way: higher = riskier.** For indicators where higher is better (reserves, GDP growth, all WGI scores), use `100 − percentile`. For inflation, use distance from a healthy band (e.g. |inflation − 2.5%|), because deflation is also a risk. Document this choice.
4. **Pillar score = mean of the available indicator scores in that pillar.** **Overall score = weighted mean of pillar scores.** Default weights e.g. Economic 45%, Governance 35%, Conflict & sanctions 20%. *Why weights are visible:* they're a judgment call, so the user can change them with **sliders**, and the map and ranking update live.
5. **Missing data:** compute from the indicators available, and store and show **coverage %**. Countries below a threshold (e.g. <60% of indicators) get a hatched / "insufficient data" style rather than a misleading score.
6. **What is NOT in the score:** **government ideology (left/right) and alliance membership never enter the risk score.** They're shown for context only. Putting them in the score would make the tool a political judgment instead of an analysis.

## 8. Neutrality rules (requirement)

- All political, ideological, conflict, and sanctions labels come from **named external datasets**, with source and date shown in the UI. The app never asserts its own political judgments.
- Disputed territories and partially recognized states: follow the chosen dataset's convention, show a note, and document the decision in `METHODOLOGY.md`.
- Conflict parties are named as in UCDP/ACLED. No editorial descriptions.
- Color scales for ideology use neutral, non-party colors (not red/blue in a way that maps onto any one country's party colors), with a legend.
- Sanctions are shown as facts (who imposed what, when, and the source), never as "justified" or "unjustified".

## 9. UI requirements

**P0**
- Globe colored by the selected measure, with a legend and a measure picker
- Hover tooltip: country name, selected measure value, year
- Click → side panel with tabs: **Overview** (risk score + pillar breakdown + Wikipedia summary) · **Economy** (indicators with 10-yr trend lines) · **Governance** · **Conflict**
- Ranked table of countries by score, sortable and searchable, linked to the globe
- Risk weight sliders
- "Data as of" footer and a link to `DATA_SOURCES.md`

**P1**
- **Geopolitics tab**: sanctions imposed/received, embargoes, trade disputes, and active conflicts, each with source links; arcs on the globe
- **Alliances tab** + bloc picker that highlights members
- **Government tab**: leaders, regime type, executive orientation with source and dataset year, election dates
- Conflict events point layer

**P2 (only if P0 + P1 are done and validated)**
- Compare two countries side by side
- Time slider for history
- Export the current view / table as CSV or PNG

## 10. Validation (graded, so build it in from day one)

Automated `pytest` suite plus `VALIDATION.md`:

- **Source fidelity:** for 5 spot-check countries, compare pipeline output against values fetched directly from the source API (exact match for raw values).
- **Join integrity:** every country polygon on the map matches a data record, and vice versa. List all mismatches. The test must catch the Natural Earth `-99` cases.
- **Score math:** percentiles are within [0, 100]; direction flips are correct (raising a country's reserves lowers its score, all else equal); weights sum to 1; changing weights changes the ranking as expected; pillar means ignore missing values correctly.
- **Staleness:** flag any series whose latest value is more than 2 years old; flag government-orientation records older than the current government.
- **Relations data:** every bilateral record has valid ISO3 (or bloc) codes, a valid type/status, a source URL, and an `as_of` date.
- **Alliances:** member counts match each organization's official list as of the `as_of` date.
- **Front end:** a smoke test that the app builds and loads every JSON file without errors.
- CI: tests run on every push through GitHub Actions; badge in the README.

## 11. Milestones (5-day schedule)

**Rule: P0 must be deployed and demo-able by end of Wednesday.** Everything after that is extra. If behind schedule, cut P1 items before P0 polish. P2 is out of scope for this deadline.

**Scope cuts for the deadline:**
- Sanctions, embargoes and trade disputes: build **only the curated-JSON fallback** (about 15–25 major active regimes and disputes, each with source + as_of). Don't integrate GSDB / Global Trade Alert / OpenSanctions in this timeframe.
- Alliances: curated JSON for about 10 blocs (EU, NATO, BRICS, G7, G20, ASEAN, African Union, OPEC, SCO, GCC), checked against official member lists. Wikidata automation is optional.
- Government: leaders + regime type only. **Left/right orientation is the first thing to cut** if time runs short, because doing it properly needs careful sourcing and staleness handling (§6.5).
- Scheduled refresh Action: optional. A one-time pipeline run with dated data is fine.

| Day | Milestone | Done when |
|---|---|---|
| Mon Dec 7 (tonight) | Repo setup, CLAUDE.md, check every source is reachable, plan | Source report reviewed by me |
| Tue Dec 8 | Pipeline: macro + governance + ISO3 join; risk score + tests; METHODOLOGY.md | Tests pass, JSON written |
| Wed Dec 9 | Globe + measure picker + legend + country panel + ranked table + weight sliders; deploy to GitHub Pages | **P0 complete and live** |
| Thu Dec 10 | Conflict layer (UCDP) + alliances module + curated sanctions/trade-dispute arcs | Demo-ready build |
| Fri Dec 11 | VALIDATION.md, README with screenshots, demo page ("How it works" + methodology) or video walkthrough | All three graded parts in the repo |
| Sat Dec 12 | Buffer, final review, submit repo link | Submitted |

If the class demo happens before Wednesday, demo whatever is deployed plus the test suite, and present the rest as the roadmap.

## 12. How I want you (the agent) to work

- Start by **writing a short plan and checking that every data source is reachable**. Report back before building.
- Work in small, testable steps. **Commit after each working step** with clear messages.
- Write tests alongside code, not at the end.
- When a source is down, paywalled, or changed: **stop and tell me**, propose the fallback, and don't fabricate or hand-type data without a cited source.
- **Don't trust your own training data for anything that changes** (alliance members, heads of government, active sanctions, ruling parties). Fetch it or verify it, and record `as_of`.
- Keep `README.md` current: what it is, screenshot/GIF, how to run the pipeline, how to run the app, data sources, methodology summary, limitations.
- When explaining math or methodology to me, explain **what each formula measures and why it takes that form**, not just the steps.

## 13. Demo script (target: about 5 minutes)

1. The problem: country risk is scattered across dozens of datasets.
2. The globe colored by overall risk → switch to inflation → switch to political stability.
3. Click a high-risk country → walk through the pillars, then the Geopolitics tab with sanctions arcs.
4. Highlight a bloc (e.g. NATO vs. BRICS) to show alliances.
5. Move the weight sliders → the ranking changes live, showing the score is transparent and adjustable.
6. Validation: the tests, the join-mismatch catch, staleness flags.
7. How coding agents were used: what they did well, where I had to correct them.
