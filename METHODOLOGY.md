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
| Conflict & sanctions | see section 7 | UCDP, curated relations | higher = worse |

**What each pillar measures:**
- **Economic:** whether the country can pay its bills and absorb shocks. That means price stability, growth, how much the state owes, whether it earns or borrows foreign currency, and how many months of imports its reserves could cover.
- **Governance:** the World Bank's estimates of how stable, law-bound, clean and effective the state is.
- **Conflict & sanctions:** exposure to organized violence and external economic pressure.

For each indicator, the **latest value** is the most recent non-missing year from 2015 to 2025, and that year is stored and displayed. IMF WEO years after 2025 are projections, so they are excluded. The 2025 IMF value may be an IMF staff estimate.

Unemployment, population, GDP in US$, regime type and the Wikipedia summary are shown **for context only**. They are not scored.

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
- **Coverage** = the share of the scored indicators the country has.
- A country with **coverage below 60%** is drawn with an "insufficient data" style. It keeps its pillar values, but it gets no rank.
- **IMF fallback.** When the World Bank has *no* value in the window for inflation, growth or current account, the IMF WEO value for the same concept is used. It is labelled with the IMF as its source in the data and the UI, and counted in `meta.json → counts.fallback_values`. The fallback is *not* used to replace an old World Bank value with a newer IMF one. Old values are flagged as stale instead, so the choice of source stays simple and auditable.
- **Staleness.** A value whose year is more than 2 years before the run year is flagged `stale` and marked in the UI.

## 6. What is deliberately NOT in the score

**Government ideology (left/right), regime type and alliance membership never enter the risk score.** They are shown for context only. Putting them in the score would turn the tool into a political judgment instead of an analysis. "Democracies are safer" or "BRICS members are riskier" are claims to test, not assumptions to build in.

## 7. Conflict & sanctions pillar

The conflict pillar is filled in once its data modules exist. Until then, it is missing for every country, and the default weights become Economic 56% and Governance 44% (45/80 and 35/80) through the re-normalization in section 4.

## 8. Neutrality decisions

- **Scored universe = the 193 UN member states**, as listed on [un.org](https://www.un.org/en/about-us/member-states).
  - Kosovo, Taiwan, Palestine (a UN observer state), Western Sahara, Northern Cyprus and Somaliland are drawn grey with the note "not a UN member state; not scored." This applies even where some sources publish data for them. The same goes for dependencies (Greenland, Puerto Rico, New Caledonia, the Falklands, the French Southern Lands) and Antarctica.
  - This follows a single external, checkable convention: UN membership. It is not a judgment on any territory's status.
- Country names are the UN's official short names.
- Natural Earth draws de facto boundaries. Its shapes are used for display only, and its `ISO_A3 = -99` quirk is handled explicitly (France and Norway resolve via `ISO_A3_EH`; Kosovo, Northern Cyprus and Somaliland resolve via `ADM0_A3`).
- Conflict parties are named exactly as in UCDP. Sanctions are shown as facts (who imposed what, when, with a source link), never as justified or unjustified.
- Map color scales are sequential (one hue family for "more risk") and carry no party or national colors.

## 9. Limitations

- Percentiles are relative. If every country gets worse, the scores don't move. Percentiles also hide the size of the gaps between countries.
- Indicators are equally weighted inside a pillar, so 5 economic indicators each count 1/5.
- WGI scores are themselves estimates, with standard errors (not shown).
- The latest year differs across countries and sources, and stale values are flagged but still used.
- IMF values for the last year may be staff estimates.
- Small states and conflict-affected states have the most gaps, which is exactly where risk is often highest.
