# World Risk Dashboard

![tests](https://github.com/ymarrakc/world-risk-dashboard/actions/workflows/tests.yml/badge.svg) ![deploy](https://github.com/ymarrakc/world-risk-dashboard/actions/workflows/deploy.yml/badge.svg)

### [Open the live site →](https://ymarrakc.github.io/world-risk-dashboard/)

The World Risk Dashboard is an interactive 3D globe that shows how risky each country is, and why. It brings together public data on economies, public finances, governance, conflict, sanctions and trade for all 193 UN member states, and turns it into one score that you can open up, question and re-weight. From there you can ask what happens when something breaks: close the Strait of Hormuz and see whose trade is exposed, follow a wheat shock out of Russia, or set a real event such as the Ever Given beside the estimate. It runs in the browser with nothing to install, and every number shows its source and year.

## How it works

The steps below follow the order you would use the site in. To see most of them live, press **Demo** in the top bar for a 13-step tour.

### 1. Start with the map

![The globe, with each country colored by its overall risk score](docs/screenshots/readme/01-map.png)

Each country is colored by its overall risk score, from 0 to 100. Darker means riskier. **Color by** switches the map to a single pillar or indicator, such as inflation, debt or political stability. The icons on the left open every other tool, and the cards beside them are quick places to start.

### 2. Open a country

![Egypt's panel, with its score, rank and four pillars](docs/screenshots/readme/02-country.png)

Click a country, or search for it, and the globe flies there. The panel shows its score and rank, then the four pillars behind the score. Egypt scores 63.2 and ranks 136th of 176, where rank 1 is the lowest risk. Its public finances weigh on it most: the Fiscal & external pillar is at 87. The tabs go down to each indicator, with its history, source and year.

### 3. See who it is tied to

![The world colored by its ties to Egypt](docs/screenshots/readme/03-ties.png)

Switch to **Relations** and zoom out. The map now shows the world from that country's side. The fill shows each partner's share of its goods trade, and the stripes mark shared alliances, sanctions and armed conflict.

### 4. Compare two countries

![Japan and Tunisia side by side](docs/screenshots/readme/04-compare.png)

**Compare to…** puts two countries next to each other. The page says how far apart they are and which pillars explain the gap, then lists the trade, sanctions and alliances between them. The maps are drawn at the same scale.

### 5. Ask "what if?"

![The Strait of Hormuz closed, with countries colored by the share of their trade exposed](docs/screenshots/readme/05-what-if.png)

Close a shipping chokepoint, cut trade between two countries, or cut a country off from those that sanction it. The map recolors by the share of each country's trade that is exposed. With Hormuz closed, that is 91% for Qatar, 89% for Iraq and 88% for Bahrain. Countries the model can't place on one side of the strait, such as Saudi Arabia, are hatched as "not estimated" instead of shown as zero.

### 6. Set it beside a real event

![The Ever Given replay, with the model's map and the ship traffic that was recorded](docs/screenshots/readme/06-replay.png)

**Replays** put four real disruptions next to the matching estimate: the Ever Given, the Red Sea attacks, the Panama Canal drought and the EU's loss of Russian gas. The map is the model. The chart is what was recorded. While the Ever Given blocked the Suez Canal in March 2021, daily transits there fell 70% against the 90 days before.

### 7. Look at the links

![The trade network, with countries as nodes and trade flows as lines](docs/screenshots/readme/07-networks.png)

**Networks** replaces the globe with a graph of trade, commodities, energy, sanctions or alliances. Larger nodes trade more, thicker lines are larger annual flows, and node color is still the risk score. You can switch from dollar values to dependence, which shows who relies on whom.

### 8. Follow a shock

![A wheat shock starting in Russia and spreading through the countries that depend on it](docs/screenshots/readme/08-contagion.png)

**Contagion** goes past the first hit. Each affected country passes part of its loss on to the countries that depend on it, round by round. Here the shock is Russian wheat, and Armenia, Kazakhstan and Azerbaijan are affected most. This is a simple model of exposure, not a prediction. Tested against four past events, it agreed only weakly with what happened, and the site says so.

### 9. Pick a commodity

![Crude oil producers, with the map colored by share of world production](docs/screenshots/readme/09-commodities.png)

Choose one of ten commodities, from crude oil and natural gas to lithium and wheat. The map shows who produces it, and the panel lists the top producers, exporters and importers. For crude oil in 2024, the United States produced 19% of the world's output and China bought 24% of its imports by value.

### 10. Check the currencies

![Exchange rates for about 30 currencies](docs/screenshots/readme/10-currencies.png)

About 30 currencies are listed against the dollar or the euro, with their change over a day, a month, the year to date and a full year. These are the European Central Bank's end-of-day reference rates, updated on weekdays. They are not live prices.

### 11. Rank them, your way

![The ranking table, starting with the lowest-risk country](docs/screenshots/readme/11-ranking.png)

The ranking lists every country with its score, its four pillars and how much of its data is available. Countries with too little data are marked "Thin data" and get no official rank. If you think governance should count for more than growth, open **Pillar weights** and move the sliders. The map and the ranking update as you go.

Every view has its own address, so you can copy the link and send exactly what you see. The [feature reference](docs/features.md) covers everything else, including conflict events, sea routes, US state data and 3D networks.

## How the score is built

The score has four pillars, worth 25% each unless you change them:

| Pillar | What goes into it |
|---|---|
| **Economic** | Growth, inflation, unemployment, human development, how much growth swings from year to year |
| **Fiscal & external** | Government debt, primary balance, interest costs, current account, reserves, and external debt where it is reported |
| **Governance** | The six World Bank governance indicators |
| **Geopolitical exposure** | Conflict at home and next door, sanctions and arms embargoes, dependence on imported energy, trade and a single export partner |

1. **Each indicator becomes a percentile.** Percent, months and index points can't be averaged directly, so each country is placed from 0 to 100 against the others, with higher always meaning riskier. Percentiles use only the order, so one case of hyperinflation can't distort the scale.
2. **Indicators are averaged into pillars, and each pillar is ranked again.** This gives the pillars the same spread, so a 25% weight really counts for 25%.
3. **War can't be averaged away.** The security half of the geopolitical pillar takes the worst of conflict, neighbouring conflict and sanctions, not their mean.
4. **Missing data stays missing.** A country needs at least three pillars and 80% of its indicators to be ranked. 176 countries qualify and 17 don't.

Alliances, type of government, commodities, currencies, networks and scenarios are there for context and never change the score. [METHODOLOGY.md](METHODOLOGY.md) has the full reasoning.

## How it was checked

- **Tests:** 322 pipeline tests and 473 front-end tests run on every push. Browser checks cover the site from desktop to phone width.
- **Source data:** for five countries, 45 of 45 values matched a fresh download from the World Bank and IMF exactly.
- **Outside benchmark:** across 125 countries, the score has a rank correlation of 0.53 with the OECD's country risk classification. That is moderate agreement, as expected, because the OECD measures something narrower: export-credit risk.

Results, disagreements and known gaps are in [VALIDATION.md](VALIDATION.md).

## What it can't tell you

- **Scores are relative.** They compare countries with each other, so if the whole world gets riskier, the scores don't move.
- **Most data is annual** and a year or more behind. Values more than two years old are flagged as stale.
- **Scenarios are estimates, not forecasts.** They use 2024 trade shares and leave out prices, rerouting and stockpiles.
- **Trade lines are yearly totals,** not ship movements.
- **Some things are measured roughly.** Sanctions are scored by severity and by who imposes them, not by the scope of each regime. The fiscal pillar gives no credit for issuing a reserve currency. Natural resource income data ends in 2021.

## Data sources

All data is free and public. The main sources are the World Bank, IMF, UNDP, UCDP (conflict), CEPII BACI and UN Comtrade (trade), the EU, US and UK sanctions lists, IMF PortWatch (shipping), Our World in Data (energy) and the ECB (currencies). [DATA_SOURCES.md](DATA_SOURCES.md) lists every source with its license and date, and so does the site's [Sources page](https://ymarrakc.github.io/world-risk-dashboard/#/sources).

## Run it yourself

A Python pipeline downloads and processes the data and writes JSON files. A React and TypeScript site reads those files, so there is no server. The processed data is in the repo, so you can start the site right away:

```bash
cd web
npm install
npm run dev          # http://localhost:5173
npm test             # front-end tests
npm run build        # production build
```

To rebuild the data or run the pipeline tests:

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest                    # offline tests
pytest -m live            # compare shipped values with the live sources
python -m pipeline.build  # rebuild the core data (about 45 minutes the first time)
```

One source is a 7-Zip file, so rebuilding on Linux needs `bsdtar` (`libarchive-tools`) or `7z`. Commodities, networks, scenarios and currencies have their own build commands, listed in the [feature reference](docs/features.md).

| Folder | What's in it |
|---|---|
| `pipeline/` | Data downloads, processing, the score and its tests |
| `data/curated/` | Small hand-checked files, each with a source |
| `web/src/` | The site |
| `web/public/data/` | The processed data the site reads |
| `docs/` | Feature reference, screenshots and validation results |

## About

This was my final project for CSCI-B 490 (Agentic Programming) at Indiana University, Fall 2026. I built it mostly with Claude Code, working from the brief in [CLAUDE.md](CLAUDE.md). [AGENT_LOG.md](AGENT_LOG.md) records the decisions the agent made and the mistakes it corrected.
