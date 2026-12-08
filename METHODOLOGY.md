# Methodology

The overall risk score answers one question: **compared with the other 192 UN member states, how risky does this country look on these indicators?** Every step is in [`pipeline/transform/score.py`](pipeline/transform/score.py), and every constant is in [`pipeline/config.py`](pipeline/config.py). The app's "About the score" panel shows the same text.

## 1. Indicators and pillars

| Pillar | Indicator | Source (code) | Direction |
|---|---|---|---|
| Economic | Inflation, CPI annual % | World Bank `FP.CPI.TOTL.ZG` (IMF WEO `PCPIPCH` fallback) | distance from 2.5% |
| Economic | Real GDP growth, annual % | World Bank `NY.GDP.MKTP.KD.ZG` (IMF `NGDP_RPCH` fallback) | higher = better |
| Economic | General government gross debt, % of GDP | IMF WEO `GGXWDG_NGDP` | higher = worse |
| Economic | Current account balance, % of GDP | World Bank `BN.CAB.XOKA.GD.ZS` (IMF `BCA_NGDPD` fallback) | higher = better |
| Economic | Total reserves, months of imports | World Bank `FI.RES.TOTL.MO` | higher = better |
| Governance | Political Stability & Absence of Violence | WGI `GOV_WGI_PV.EST` | higher = better |
| Governance | Rule of Law | WGI `GOV_WGI_RL.EST` | higher = better |
| Governance | Control of Corruption | WGI `GOV_WGI_CC.EST` | higher = better |
| Governance | Government Effectiveness | WGI `GOV_WGI_GE.EST` | higher = better |
| Conflict & sanctions | Organized-violence fatalities, latest complete year | UCDP GED 26.1 (`best` estimate) | higher = worse |
| Conflict & sanctions | Sanctions regimes concerning the country: number of senders (UN, EU, US, UK) | EU Sanctions Map, OFAC, UK Government | higher = worse |
| Conflict & sanctions | Arms embargoes: number of senders (UN, EU) | EU Sanctions Map (arms measures) | higher = worse |

**What each pillar measures:**
- **Economic:** whether the country can pay its bills and absorb shocks. That means price stability, growth, how much the state owes, whether it earns or borrows foreign currency, and how many months of imports its reserves could cover.
- **Governance:** the World Bank's estimates of how stable, law-bound, clean and effective the state is.
- **Conflict & sanctions:** exposure to organized violence and external economic pressure.

For each indicator, the **latest value** is the most recent non-missing year from 2015 to 2025, and that year is stored and displayed. IMF WEO years after 2025 are projections, so they are excluded. The 2025 IMF value may be an IMF staff estimate.

Unemployment, population, GDP in US$, **active WTO trade disputes**, regime type, leaders, bloc memberships and the Wikipedia summary are shown **for context only**. They are not scored.

## 2. Normalization: percentile ranks (0–100)

**What it measures.** For one indicator, a country's percentile says what share of the other countries look *less* risky than it does. 0 means the least risky country on that indicator, and 100 means the most risky.

**Formula.** Ranks run from 1 (least risky) to n (most risky). Tied countries share the average of their ranks.

```
score = (rank − 1) / (n − 1) × 100        n = countries with a value for this indicator
```

The lowest value gets 0 and the highest gets 100. If only one country has a value, it gets 50.

**Why percentiles.** The raw indicators are in different units: %, % of GDP, months, and index points. They can't be averaged directly. A percentile puts all of them on the same 0–100 scale, read as "riskier than X% of countries."

**Why not z-scores.** A z-score is (x − mean) / sd. A few extreme values, such as hyperinflation or very high debt, inflate the standard deviation and push every other country toward 0. Ranks only use the *order* of the values, so one outlier can't distort the others. A unit test checks this: changing one value from 4 to 4000 doesn't change anyone's percentile.

**Cost.** Percentiles throw away how big the gaps are. 300% inflation and 30% inflation can end up a single rank apart. See Limitations.

## 3. Direction: higher = riskier

Every indicator is turned so that a larger number means more risk *before* ranking:

| Direction | Transformation | Why |
|---|---|---|
| higher = worse (debt) | `x` | more debt means more rollover and solvency risk |
| higher = better (growth, current account, reserves, all WGI) | `−x` | ranking `−x` equals `100 − percentile(x)` |
| inflation | `abs(x − 2.5)` | distance from a "healthy" rate. **Deflation is also a risk** (debt burdens rise in real terms, and it often signals a demand collapse), so −3% scores as risky as +8% |

2.5% sits in the middle of the 2–3% band that most inflation-targeting central banks aim for. It is a convention, not a law of nature.

## 4. Weighting and aggregation

- **Pillar score** = the plain mean of the indicator scores the country *has* in that pillar. Missing indicators are skipped, never counted as 0. Treating them as 0 would mean "missing = safest."
- **Overall score** = the weighted mean of the pillar scores. Default weights are **Economic 45%, Governance 35%, Conflict & sanctions 20%**.
- If a pillar is completely missing for a country, its weight is spread over the pillars it does have:

```
overall = Σ_p  w_p · pillar_p  /  Σ_p w_p        (sum over pillars with a value)
```

**Why the weights are visible and adjustable.** The weights are a judgment call. Someone focused on sovereign-debt risk might put 70% on Economic, while someone focused on political risk might put 70% on Governance. The app has a slider for each weight. Moving one recomputes every overall score and the ranking live, in the browser, with the same formula. A test pins the formula so the browser and the pipeline can't drift apart.

**Rank** 1 is the highest overall risk. Countries with insufficient data aren't ranked.

## 5. Missing data and coverage

- Nothing is interpolated, carried forward, or estimated by us. **Missing stays missing**, and the UI shows it as "no data."
- **Coverage** = the share of the 9 data-limited scored indicators (5 economic + 4 governance) the country has. The conflict indicators are complete by construction and excluded from coverage (section 7).
- A country with **coverage below 60%** is drawn with an "insufficient data" style. It keeps its pillar values, but it gets no rank.
- **IMF fallback.** When the World Bank has *no* value in the window for inflation, growth or current account, the IMF WEO value for the same concept is used. It is labelled with the IMF as its source in the data and the UI, and counted in `meta.json → counts.fallback_values`. The fallback is *not* used to replace an old World Bank value with a newer IMF one. Old values are flagged as stale instead, so the choice of source stays simple and auditable.
- **Staleness.** A value whose year is more than 2 years before the run year is flagged `stale` and marked in the UI.

## 6. What is deliberately NOT in the score

**Government ideology (left/right), regime type and alliance membership never enter the risk score.** They are shown for context only. Putting them in the score would turn the tool into a political judgment instead of an analysis. "Democracies are safer" or "BRICS members are riskier" are claims to test, not assumptions to build in.

## 7. Conflict & sanctions pillar

**What it measures:** exposure to organized violence and to external restrictive measures.

| Indicator | How it is computed | Why this form |
|---|---|---|
| Fatalities | Sum of UCDP GED `best` estimates for events in the country in the latest complete year (2025), across all three UCDP violence types (state-based, non-state, one-sided) | Battle-related deaths are the standard intensity measure. CLAUDE.md asks for log scaling: a percentile rank is unchanged by any increasing transformation, so log scaling is implicit. The raw number is shown, and the ranking is the same either way |
| Sanctions senders | Number of distinct senders (UN Security Council, EU, United States, United Kingdom) with at least one active sanctions regime concerning the country | Counting **senders**, not programs, avoids rewarding bureaucratic fragmentation. The US has two Russia programs, but that is still one sender |
| Arms-embargo senders | Number of senders (UN, EU) whose regime includes arms measures | Arms embargoes are the most severe common measure and are recorded consistently by the EU Sanctions Map |

**Zeros are real zeros.** UCDP covers every country. Each sanctions source lists every regime of its own sender. So a country absent from these lists has an observed value of 0, not missing data. These indicators are marked `always_available`.

**Coverage counts only data-limited indicators.** Coverage is measured over the 9 macro and governance indicators, which can actually be missing. Counting the always-available conflict indicators would lift every country above the 60% threshold. Before this rule, North Korea (no economic data at all) ranked 9th, and Monaco ranked as the least risky country on a single economic indicator.

**Ties at zero.** Many countries share 0 on these indicators. Average ranks give them all the same middle-low percentile (about 35–45) instead of 0. This only shifts the pillar's level; it never reorders countries.

**Trade disputes are not scored, on purpose.** Active WTO disputes since 2018 are shown on the map, as arcs and in the panel. A first version scored them. That made Germany's conflict pillar roughly equal to Israel's, because the US, the EU, China and India dominate WTO litigation. Dispute counts measure how litigious large trading economies are, not sovereign risk. Disputes are counted for both parties, and EU-level disputes are counted for every EU member, because the EU is the WTO party for its members.

**Sanctions scope rule.** A relation means "sanctions regime of SENDER concerning COUNTRY", using the sender's own country assignment. A mechanical text rule excludes regimes whose own title shows the country is the injured party, or that are not measures on the country. Examples:
- EU regimes on Ukraine's territorial integrity and on the illegal annexation of Crimea
- "misappropriation of state funds" regimes for Ukraine and Tunisia
- the EU blocking statute, which the EU map files under the United States
- legacy "claims" regimes
- regimes against persons involved in the 2005 Beirut bombing

The OFAC program "Ukraine-/Russia-related" is excluded for the same reason, since Russia is covered by two other OFAC programs. Every excluded regime is listed with its reason in `relations.json → excluded`. Thematic regimes (terrorism, cyber, human rights, Magnitsky…) have no single country and are not drawn.

**Known gaps:**
- US and UK arms embargoes are not captured (OFAC and GOV.UK don't publish measure types in a machine-readable list).
- Sanctions start dates are left empty rather than guessed. The legal acts are linked instead.

## 8. Neutrality decisions

- **Scored universe = the 193 UN member states**, as listed on [un.org](https://www.un.org/en/about-us/member-states).
  - Kosovo, Taiwan, Palestine (a UN observer state), Western Sahara, Northern Cyprus and Somaliland are drawn grey with the note "not a UN member state; not scored." This applies even where some sources publish data for them. The same goes for dependencies (Greenland, Puerto Rico, New Caledonia, the Falklands, the French Southern Lands) and Antarctica.
  - This follows a single external, checkable convention: UN membership. It is not a judgment on any territory's status.
- Country names are the UN's official short names.
- Natural Earth draws de facto boundaries. Its shapes are used for display only, and its `ISO_A3 = -99` quirk is handled explicitly (France and Norway resolve via `ISO_A3_EH`; Kosovo, Northern Cyprus and Somaliland resolve via `ADM0_A3`).
- **Western Sahara and Morocco are separate polygons.** Western Sahara is on the UN list of non-self-governing territories, so it is drawn as its own unscored shape with that note in its tooltip.
  - Natural Earth's current 110m Morocco polygon also covers Western Sahara, so the two shapes overlapped. Morocco is now clipped at the 27°40′N boundary.
  - In the regional (admin-1) view, Natural Earth lists Moroccan regions inside Western Sahara. "Oued el Dahab" is dropped. "Laâyoune-Boujdour-Sakia El Hamra" and "Guelmim-Es-Semara" cross the line and are clipped to their parts north of 27°40′N.
  - Cities south of the line are never labelled as Moroccan.
  - Tests check that no Moroccan vertex lies south of 27°40′N.
- **Regional view (focus):**
  - Clicking a country shows its first-level regions from Natural Earth admin-1, which reflects de facto administration. Natural Earth codes South Sudan's regions as `SDS`, which is mapped to `SSD`.
  - The three largest cities come from Natural Earth's `pop_max` urban-area estimate. That is an approximate figure, not a census count.
  - **Population density by region is shown only for the United States (Census Bureau, 2020 Census) and Canada (Statistics Canada, Census 2021).** No other country has an official table of the same standing that matches these regions, so the others show only the World Bank country-level density. Nothing is estimated or interpolated.
- Conflict parties are named exactly as in UCDP's `conflict_name`, for example "Russia - Ukraine" and "Israel: Palestine". **UCDP assigns events in the Palestinian territories to Israel**; we follow its convention and the event points show their actual locations.
- Sanctions are shown as facts (who imposed what, with a source link), never as justified or unjustified. The panel heading reads "Concerning {country}", not "against".
- **Blocs:**
  - Membership comes from each organization's own member page, cross-checked with Wikidata. A bloc is shipped only if the two can be reconciled against an official list or an official count.
  - BRICS, ASEAN, OPEC and the SCO are not shown. Their official pages could not be fetched (HTTP 403, JavaScript-only, or the site was down), and Wikidata alone was shown to be wrong: it lists Angola in OPEC and Australia in ASEAN, and it omits Iran and Belarus from the SCO.
  - The African Union's official list includes the Sahrawi Arab Democratic Republic, so it is shown as the AU publishes it.
- Leaders come from Wikidata (head of state P35, head of government P6). They are labelled "per Wikidata, as of DATE" and never corrected from our own knowledge. Left/right ideology was cut (CLAUDE.md §11).
- **Map colors** carry no party or national colors:
  - **Risk measures** (the scores and every scored indicator) use a 7-step yellow → orange → red → dark-red ramp, darker = more risk. For "higher is better" indicators (growth, reserves, WGI, current account) the ramp is reversed, so the color always means risk. Inflation is colored by its distance from 2.5%, so deflation also shows as risk.
  - **Context measures** (population, GDP, unemployment, trade disputes) use a blue → teal ramp, so the map visibly says "not a risk measure".
  - **Colorblind check (automated, `web/src/colors.test.ts`):**
    - Lightness is strictly monotonic.
    - Every adjacent pair of steps is ≥ 8 ΔE apart (OKLab ×100) for the risk ramp and ≥ 7 for the context ramp, under normal vision and simulated protanopia, deuteranopia and tritanopia (Machado et al. 2009).
    - The safest color has contrast above 12:1 against the dark globe.
    - Conflict columns are magenta, ≥ 8 ΔE from every risk step under every vision type.

## 9. Reading a number in the country panel (context, not scoring)

Nothing in this section changes the score. It only helps the reader interpret each value.

- **Scale label.** Every value shows its unit and direction, e.g. "% of GDP · higher = more risk". WGI values read "−2.5 (worst) to +2.5 (best) · world average 0". The WGI estimates are standardized each year to a world mean of 0 and a standard deviation of about 1, so 0 really is the average. Each WGI value also shows **± its published standard error** (`GOV_WGI_*.SE`, same year). Differences smaller than about two standard errors are not statistically meaningful.
- **Position bar.**
  - It shows the country, the **world median** (over UN members with a value) and the **peer median**. Peers are the 27 EU members for an EU member, and otherwise the country's **World Bank region**. A peer median is shown only when at least 3 peers report a value; for example, North America has only two UN members.
  - WGI bars span the full −2.5 to +2.5 scale. Sanction and embargo counts span 0–4 and 0–2. Other indicators span the middle 90% of countries (5th to 95th percentile), and a value beyond that is pinned to the edge with an arrow.
- **Rank.** "Rank #X of N · better than Y% of countries" is computed from the indicator's risk score.
  - Rank 1 = highest risk, the same convention as the ranking table. Ties share a rank.
  - Y = (X − 1) / (N − 1), the share of the other countries that are riskier.
  - Without ties, Y = 100 − the risk percentile. That percentile is the inverted 0–100 form used inside the score, and it is shown only in the ⓘ tooltip.
- **Trend charts.**
  - They cover **2005 to the latest year**. Missing years are drawn as gaps and never interpolated. The peer median line is the median for each year over the peers that reported that year.
  - **The scored value must be from 2015 or later** (`LATEST_START`), exactly as before the history was extended. A 2008 value is never scored. A rebuild was checked to give identical scores, ranks and values for all 193 countries.
- **Benchmarks** are dashed reference lines that give a sense of scale. They are conventions, not targets of this tool, and they play no part in the score:

| Indicator | Line | Source |
|---|---|---|
| Inflation | 2% | Inflation targets of the [ECB](https://www.ecb.europa.eu/mopo/strategy/html/index.en.html) and the [US Federal Reserve](https://www.federalreserve.gov/faqs/economy_14400.htm). The score's own reference is 2.5% (§3), a midpoint that allows for emerging-market targets. |
| Government debt | 60% of GDP | Maastricht reference value, Treaty Protocol 12 ([ECB convergence criteria](https://www.ecb.europa.eu/ecb/orga/escb/html/convergence-criteria.en.html)) |
| Reserves | 3 months of imports | Traditional rule of thumb ([IMF Survey, 2011](https://www.imf.org/en/news/articles/2015/09/28/04/53/sopol040711b)). The IMF itself notes it is a starting point, not a standard. |
| Current account | −4% and +6% of GDP | EU Macroeconomic Imbalance Procedure scoreboard thresholds ([European Commission](https://economy-finance.ec.europa.eu/economic-and-fiscal-governance/macroeconomic-imbalance-procedure/scoreboard_en)); they apply to a 3-year average |
| WGI (all four) | 0 | World average, by construction of the WGI |

## 10. Relations view (context, not scoring)

- Selecting a country and zooming out (or pressing "World view") colors every other country by its tie to the selected one. The ties are:
  - interstate armed conflict: UCDP state-based conflicts in its latest year with governments on both sides, named as UCDP names them
  - sanctions: EU Sanctions Map (EU + UN), OFAC and UK lists
  - UN and EU arms embargoes
  - WTO disputes since 2018
- When a country has several ties, the most severe one sets its color, in this order: armed conflict > sanctions > embargo > trade dispute. The legend counts every tie and names the countries behind it, with the source and as-of date.
- Direction: full color = imposed or brought **by** the selected country; darker shade = **on** it. EU measures apply to every EU member, and the legend groups them as "European Union (27)". UN Security Council regimes are listed in a note, since no single country can be colored for them.
- The view only describes the cited records. It makes no judgment.

## 11. Limitations

- Percentiles are relative. If every country gets worse, the scores don't move. Percentiles also hide the size of the gaps between countries.
- Indicators are equally weighted inside a pillar, so 5 economic indicators each count 1/5.
- WGI scores are themselves estimates with standard errors. The panel shows each one as ± its published standard error, but the score uses the point estimate.
- The latest year differs across countries and sources, and stale values are flagged but still used.
- IMF values for the last year may be staff estimates.
- Small states and conflict-affected states have the most gaps, which is exactly where risk is often highest.
- Sanctions are counted by sender, not by severity. A narrow listing regime and comprehensive sectoral sanctions both count as 1.
- UCDP's latest complete year is 2025. Events in 2026 (UCDP candidate data) are not used for the score.
- Bloc coverage is partial: 6 of the 10 planned blocs could be verified against official lists.
