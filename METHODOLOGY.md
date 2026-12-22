# Methodology

The overall risk score answers one question: **compared with the other 192 UN member states, how risky does this country look on these indicators?** Every step is in [`pipeline/transform/score.py`](pipeline/transform/score.py), and every constant is in [`pipeline/config.py`](pipeline/config.py). The app's "About the score" panel shows the same text.

## 1. Indicators and pillars

Four pillars, and **every indicator belongs to exactly one pillar**, so nothing is counted twice (a test enforces this).

| Pillar | Indicator | Source (code) | Direction |
|---|---|---|---|
| A. Economic | Real GDP growth, annual % | World Bank `NY.GDP.MKTP.KD.ZG` (IMF `NGDP_RPCH` fallback) | higher = better |
| A. Economic | Inflation, CPI annual % | World Bank `FP.CPI.TOTL.ZG` (IMF `PCPIPCH` fallback) | distance from 2.5% |
| A. Economic | Unemployment, % of labor force (ILO modeled) | World Bank `SL.UEM.TOTL.ZS` | higher = worse |
| A. Economic | Human Development Index, 0–1 (published, latest year) | UNDP Human Development Report 2026, composite-indices time series (CC BY 3.0 IGO) | higher = better |
| A. Economic | GDP growth volatility: sample standard deviation of annual real growth, 2016–2025 (≥ 8 years) | derived from the GDP growth series above | higher = worse |
| B. Fiscal & external | General government gross debt, % of GDP | IMF WEO `GGXWDG_NGDP` | higher = worse |
| B. Fiscal & external | Primary balance, % of GDP | IMF WEO `GGXONLB_NGDP` | higher = better |
| B. Fiscal & external | Interest payments, % of revenue | World Bank `GC.XPN.INTP.RV.ZS` | higher = worse |
| B. Fiscal & external | Current account balance, % of GDP | World Bank `BN.CAB.XOKA.GD.ZS` (IMF `BCA_NGDPD` fallback) | higher = better |
| B. Fiscal & external | Total reserves, months of imports | World Bank `FI.RES.TOTL.MO` | higher = better |
| B. Fiscal & external (optional) | External debt stocks, % of GNI | World Bank IDS `DT.DOD.DECT.GN.ZS` | higher = worse |
| B. Fiscal & external (optional) | Short-term external debt, % of reserves | World Bank IDS `DT.DOD.DSTC.IR.ZS` | higher = worse |
| B. Fiscal & external (optional) | External debt service, % of exports | World Bank IDS `DT.TDS.DECT.EX.ZS` | higher = worse |
| C. Governance | The six WGI estimates: Voice & Accountability, Political Stability, Government Effectiveness, Regulatory Quality, Rule of Law, Control of Corruption | WGI `GOV_WGI_{VA,PV,GE,RQ,RL,CC}.EST` | higher = better |
| D. Geopolitical: security | Organized-violence fatalities, latest UCDP year | UCDP GED 26.1 | absolute, log scale |
| D. Geopolitical: security | Fatalities in land neighbours | UCDP GED × Natural Earth 1:50m borders | absolute, log scale, capped at 50 |
| D. Geopolitical: security | Sanctions received, severity points (UN 2; EU, US, UK 1 each; max 5) | EU Sanctions Map, OFAC, UK | absolute |
| D. Geopolitical: security | Arms embargoes, severity points (UN 2, EU 1; max 3) | EU Sanctions Map | absolute |
| D. Geopolitical: dependency | Energy imports, net % of energy use | World Bank `EG.IMP.CONS.ZS` | higher = worse |
| D. Geopolitical: dependency | Trade openness, exports + imports % of GDP | World Bank `NE.TRD.GNFS.ZS` | higher = more exposed |
| D. Geopolitical: dependency | Top export partner, % of goods exports | UN Comtrade public API | higher = worse |

**What each pillar measures:**
- **Economic:** the cyclical position (price stability, growth, joblessness), how steady growth has been (volatility), and the human-development base the economy recovers from (HDI). GDP per capita is context only: the score measures vulnerability, not wealth.
  - *HDI* is UNDP's published value, never recomputed: the geometric mean of health, education and (log) income indices. The geometric mean stops one strong dimension from fully offsetting a weak one. Higher HDI = lower risk, so it is flipped.
  - *Volatility* is the sample standard deviation (n − 1) of annual real GDP growth over the last 10 complete years, 2020 included, with at least 8 of the 10 years present. It measures the typical size of a year's departure from the 10-year average: an economy whose growth swings widely is harder to tax, plan and borrow against.
- **Fiscal & external solvency:** whether the state and the country can pay their bills. That covers the stock of public debt, whether the budget adds to it before interest, how much revenue interest absorbs, foreign-currency earnings, and reserve cover. Debt and reserves moved here from the old Economic pillar.
- **Governance:** the World Bank's six estimates of how accountable, stable, effective, well-regulated, law-bound and clean the state is.
- **Geopolitical exposure:** violence at home or next door, external restrictive measures, and dependence on outside supplies and buyers.

**Optional fiscal indicators (Stage 2.2):** external debt (% of GNI), short-term external debt (% of reserves) and external debt service (% of exports), all from World Bank International Debt Statistics.
- IDS covers only low- and middle-income countries. So these indicators **count in the Fiscal mean when present**, but never toward the pillar's 3-of-5 minimum and never toward coverage: a high-income country is not penalised for not reporting them.
- Checked by income group (VALIDATION.md): high-income countries' mean Fiscal percentile moves by −0.1, so they are not made to look safer. Low-income countries' mean falls by 13 points because their external-debt ratios rank low among reporters; this is reported, not adjusted. `EXTERNAL_DEBT_SCORED = False` in `pipeline/config.py` returns them to context.

For each indicator, the **latest value** is the most recent non-missing year from 2015 to 2025, and that year is shown.

Population, GDP, density, life expectancy, urban share, area, **WTO disputes**, regime type, leaders and bloc memberships are **context only**.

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

## 4. From indicators to the overall score

1. **Indicator scores.** For pillars A–C and the dependency components, each indicator becomes a percentile among countries, with higher = riskier (sections 2–3).
2. **Pillar raw scores (A–C)** = the mean of the indicator scores the country has.
   - A pillar needs **at least half of its core indicators**: 3 of 5 for Economic, 3 of 5 for Fiscal (the three optional external-debt indicators don't count toward this), 3 of 6 for Governance. With fewer, the pillar is missing rather than resting on one or two numbers.
   - Missing indicators are skipped, never counted as 0. A 0 would mean "missing = safest."
3. **Geopolitical raw score** = ½ security + ½ dependency (section 7). If dependency is missing, the pillar is **unavailable** (Stage 2.3). It is never security + 0, and no longer security alone: that made small states with missing trade data look safe (about 5).
4. **Pillar percentiles (before weighting).** Each pillar's raw score becomes a percentile among the countries that have that pillar.
   - *Why:* averaging several percentiles pulls a pillar toward the middle. A country that is 90th on one indicator and 10th on another averages to 50. The more indicators a pillar has, the stronger this compression.
   - Weighting raw pillar means would therefore give a 6-indicator pillar less real spread, and so less real influence on the ranking, than a 4-indicator pillar at the same weight.
   - After the percentile step every pillar spans 0–100 evenly, so **a 25% slider means 25%**.
   - *Test:* with one pillar at 100% ("Solo"), every country's overall score equals that pillar's percentile.
5. **Overall** = the weighted mean of the pillar percentiles the country has:

```
overall = Σ_k w_k · P_k  /  Σ_k w_k        (sum over the pillars the country has)
```

   - **A country needs at least 3 of the 4 pillars and at least 80% coverage** (section 5); otherwise it is "insufficient data": not ranked, grey on the pillar and indicator maps, with its values and a "limited coverage" note still shown in the panel (on the overall map, a country with at least 2 pillars shows its provisional score, hatched: see "Thin data" in section 5). 17 of the 193 countries are insufficient in the 2026-12-08 build, so 176 are ranked.
   - Default weights are **equal, 25% each**. No pillar is privileged without a reason, and the sliders, each with a "Solo" button, let users apply their own view.
   - A test pins the formula, so the browser and the pipeline can't drift apart.
6. **Rank** 1 is the **lowest** risk and N the riskiest, everywhere: overall, pillars, every indicator (the best end of each indicator is #1).

**Vulnerability, not wealth.** The score asks how exposed a country's finances, institutions and position are, not how rich it is. The United States, for example, scores in the risky half of the Fiscal pillar: its public debt and interest costs are high. Yet as issuer of the main reserve currency it borrows in its own currency, a buffer these indicators do not capture. GDP per capita is not scored at all.

## 5. Missing data and coverage

- Nothing is interpolated, carried forward, or estimated by us. **Missing stays missing**, and the UI shows it as "no data."
- **Coverage** = the share of the data-limited scored indicators the country has. There are 26 scored indicators; the four security components are complete by construction and the three optional external-debt indicators are reported by some income groups only, so both are left out, and coverage counts the remaining **19**. (Earlier text said "18 of 22": the counts were out of date.)
- **Coverage is an exclusion rule:** below **80%** a country is "insufficient data" (alongside the 3-of-4-pillars minimum). A missing dependency sub-score lowers coverage, so the badge reflects it.
- **IMF fallback.** When the World Bank has *no* value in the window for inflation, growth or current account, the IMF WEO value is used and labelled as IMF. The fallback never replaces an old World Bank value with a newer IMF one.
- **Staleness.** A value more than 2 years older than the run year is flagged `stale` and marked in the UI.
- **Thin data: a provisional score (2026-12-21).** A country below the rule above gets **no official score or rank**. If it has at least 2 pillars, it gets a *provisional* score instead, computed the same way from the pillars it has (weighted mean of pillar percentiles, weights renormalized, and live with the sliders). One difference applies to thin-data countries only: when the dependency sub-score is missing but the security sub-score exists, the Geopolitical pillar uses the security sub-score alone, and the app says so. Its percentile is *placed* against the official pillar distribution without joining it: placed(v) = (official values below v + half of those equal to v) ÷ n × 100. The thin-data countries were already in the percentile pools of the pillars they have, and nothing new is added, so **no official score or rank changes** (tested byte for byte).
  - *Why:* a risk tool that leaves out its worst cases (North Korea, Syria, Somalia, Eritrea) looks broken. Showing them with a clear flag is more honest than hiding them.
  - *How it is shown:* in the ranking with a "Thin data" badge (a tooltip lists what is missing and the coverage). The rank number is *placed* against the official ranks, 1 + the number of ranked countries with a lower score, and shown as "≈N" so it is never read as an official rank. A "Hide thin-data countries" toggle (off by default) removes them. On the overall-score map they get their provisional color under a dark hatch.
  - Countries with fewer than 2 pillars, even with the fallback, are listed under "Not enough data to rank". With today's data there are none, because Monaco and North Korea reach 2 pillars with the security-only fallback.
  - The header reads "176 countries ranked, 17 with thin data".

## 6. What is deliberately NOT in the score

**Government ideology (left/right), regime type and alliance membership never enter the risk score.** They are shown for context only. Putting them in the score would turn the tool into a political judgment instead of an analysis. "Democracies are safer" or "BRICS members are riskier" are claims to test, not assumptions to build in. Persona presets only change the starting view. They never change the score, the weights or the data.

## 7. Geopolitical exposure pillar

**What it measures:** violence at home or next door, external restrictive measures, and dependence on the outside world. It has two sub-scores, which are averaged 50/50.

### Security & sanctions sub-score = the HIGHEST of four components

| Component | Scale (0–100, absolute) | Why this form |
|---|---|---|
| Own conflict fatalities | 100 · log10(1 + deaths) / log10(1 + worst case). The worst case is the country with the most deaths in the latest UCDP year. 0 deaths = 0 | The log keeps a 100-death conflict visible next to a 90,000-death war. An absolute scale maps "no conflict" to exactly 0, where a percentile would give a tie midpoint of about 40 |
| Conflict in land neighbours | Same log scale on the sum of neighbours' deaths, **capped at 50**. 0 if no neighbour has recorded violence | Wars spill over (refugees, trade, cross-border attacks), but a war next door is not the same as a war at home. The cap keeps it from ever equalling one |
| Sanctions received | Severity points: UN Security Council 2; EU, United States, United Kingdom 1 each. Maximum 5 → 100 | Points per sending authority, not per program, so bureaucratic fragmentation isn't rewarded. A UN regime scores 2 because it binds every UN member |
| Arms embargoes | UN 2, EU 1. Maximum 3 → 100 | The same logic for arms measures |

**Why the highest, not the average.** A country at war, with no sanctions and peaceful neighbours, would average to about 25 and look moderately safe. The maximum makes the worst exposure count in full, so **a war can't be averaged away**. Ukraine's security sub-score is ≥ 90, a tested property. A peaceful island with no sanctions scores 0, which is also tested.

**Land neighbours** come from Natural Earth 1:50m polygons: countries that share boundary vertices. Sea borders don't count (France–UK are not neighbours; France–Brazil are, through French Guiana). Island states have no land neighbours.

### Trade & external dependency sub-score = the AVERAGE of three percentiles

These are trade openness (exports + imports, % of GDP), energy imports (% of energy use) and the top export partner's share of goods exports (UN Comtrade). Each is a percentile among countries, with higher = more dependent.
- **Why the average:** these are partial, substitutable vulnerabilities. Several moderate dependencies add up, and one extreme one is real but not decisive, unlike a war. So they are averaged.
- The sub-score needs **at least 2 of the 3** components; otherwise it is missing. Food imports and UNCTAD export concentration were used in an earlier version and are now context only.
- If dependency is missing, the **pillar is unavailable** (Stage 2.3) and the country needs its three other pillars to be ranked. Missing is never treated as zero, and security alone is no longer used. 29 countries have no Geopolitical pillar in the 2026-12-08 build.

**Trade disputes are not scored, on purpose.** Active WTO disputes since 2018 are shown in the relations view and the Geopolitics tab. A first version scored them. That made Germany's conflict pillar roughly equal to Israel's, because the US, the EU, China and India dominate WTO litigation. Dispute counts measure how litigious large trading economies are, not sovereign risk. Disputes are counted for both parties, and EU-level disputes are counted for every EU member, because the EU is the WTO party for its members.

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
- **Country names** are the UN M49 English names (UN Statistics Division), for all 193 members, with no hand edits. Where a country has changed its name, the UN's current name is used and the former one is shown beside it and accepted in search (Naoero, formerly Nauru, 2026). The ISO3 code stays the one the data sources use (NRU).
- Searching for Taiwan, Kosovo or Palestine answers "… is not among the 193 UN member states covered here." The message states the coverage of the app (UN member states), nothing about status. Search aliases (Burma, Turkey, Swaziland …) only help to find a country; the app always displays the UN name or its short form.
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
  - 13 blocs are shipped: EU, NATO, AU, G7, G20, GCC, SCO, CSTO and EAEU from official member pages (G20 via the G20 Research Group), and BRICS, ASEAN, the Arab League and OPEC from the Wikipedia membership tables cross-checked with Wikidata P463 (the Wikipedia table wins; differences are listed in DATA_SOURCES.md). Non-full statuses (observer, partner, "membership unclear") are shown as such.
  - OPEC+ is not shipped: Wikidata lists no members, so it can't be cross-checked. Bilateral pacts are shown only where the treaty text was read from a primary source.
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
- **Rank.** "2025 · Rank #r of N · X% of countries do worse" (or "… do better") is computed from the indicator's risk score.
  - Rank 1 = lowest risk, the same convention as the ranking table. Ties share a rank and are stated ("tied with N others").
  - pct_better = round(100·(r−1)/(N−1)) and pct_worse = round(100·(N−r)/(N−1)). The sentence says how many do worse while fewer than half do better, and how many do better otherwise.
  - Without ties, pct_better equals the risk percentile used inside the score (shown only in the ⓘ tooltip).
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

- Selecting a country and zooming out (or pressing "World view") **stripes** the countries tied to it; the fill underneath stays neutral and the normal globe is untouched.
  - **"/" stripes, hostile ties:** orange = sanctions or arms embargo (EU Sanctions Map incl. UN, OFAC, UK; the tooltip says which), red = interstate armed conflict (UCDP state-based conflicts in its latest year with governments on both sides, named as UCDP names them). Armed conflict outranks sanctions.
  - **"\\" stripes, cooperative ties:** one fixed color per alliance the focused country belongs to (NATO, EU, BRICS, SCO, ASEAN, AU, Arab League), for countries that are **full members** of the same bloc; any other shared bloc gets one pale stripe; G7 and G20 are not striped. A defence-treaty partner with no shared bloc gets a neutral blue stripe. Several shared alliances alternate colors, at most three (the rest are in the tooltip).
  - Small countries get a solid tint of their stripe color. The legend lists only the focused country's alliances plus the hostile rows present (at most five, collapsed by default). The tooltip is one line, e.g. "Germany · NATO, EU" or "China · EU sanctions measures (4)".
  - Colors are Okabe-Ito based and validated for color-vision deficiency on every set that can appear in one country's view (see AGENT_LOG.md).
- **Fill (Stage 3.2):** each country's share of the focused country's goods trade (exports + imports) in the latest IMF IMTS year (2025), in one sequential teal ramp of seven bins (< 0.1%, 0.1–0.5, 0.5–1, 1–2, 2–5, 5–10, ≥ 10%); no data = grey. The tooltip adds the shares, e.g. "China · 4.0% of France's exports (#9), 6.6% of imports (#4) · EU sanctions measures".
  - Shares are of the World total the IMF publishes for the focused country. The reporter's own figure is used first; where it is missing, the partner's mirror figure is used and flagged "mirror"; a mirror figure larger than the reporter's own World total cannot be a share of it and is dropped (6 flows), never capped. Partner sums need not equal 100% (unallocated trade, confidentiality).
  - **Hub re-exports:** the Netherlands (Rotterdam), Belgium (Antwerp), Singapore, Hong Kong SAR and the UAE record large re-exports, so a partner's share can reflect goods merely passing through it; the shares are reported as published, not adjusted for origin.
- WTO trade disputes are routine between allies too, so they never mark the map; they are listed on the Geopolitics tab. UN Security Council regimes are listed in a note, since no single country can be striped for them.
- The view only describes the cited records. It makes no judgment, and there are no arcs or connecting lines.

## 11. Does the score hold up? (summary; details in VALIDATION.md)

- **External benchmark:** Spearman ρ = 0.53 with the OECD Country Risk Classification (125 countries; 0.49 before Stage 2; Governance alone 0.69). The CRC measures transfer and convertibility risk for export credits, not sovereign default.
- **Weights:** 1,000 random ±20% weight changes keep the ranking almost unchanged (median ρ 0.996; 95% of the top 20 and 95% of the bottom 20 stay).
- **Single indicators:** dropping any one indicator keeps ρ ≥ 0.92. Conflict deaths matter most.

## 12. Limitations

- **Reserve-currency status is not captured.** The Fiscal & external pillar reads debt, deficits, interest costs, the current account and reserves at face value. It does not credit a country for issuing a reserve currency, which lets it borrow in its own currency at low cost and makes reserves far less relevant. The United States therefore scores **99** on that pillar (2026-12-08 build), even though its debt-servicing risk is not comparable to that of an emerging market with the same ratios.
- Percentiles are relative. If every country gets worse, the scores don't move. Percentiles also hide the size of the gaps between countries.
- Indicators are equally weighted inside a pillar, so the 5 economic indicators each count 1/5.
- GDP growth volatility treats every swing alike: a commodity-price cycle and a one-off shock such as 2020 both raise it. HDI is published with a lag and is partly an income measure (its income index uses log GNI per capita).
- WGI scores are themselves estimates with standard errors. The panel shows each one as ± its published standard error, but the score uses the point estimate.
- The latest year differs across countries and sources, and stale values are flagged but still used.
- IMF values for the last year may be staff estimates.
- Small states and conflict-affected states have the most gaps, which is exactly where risk is often highest.
- Sanctions are scored by **severity points per sending authority** (UN 2; EU, US, UK 1 each), not by the scope of each regime: a narrow listing regime and comprehensive sectoral sanctions from the same sender score the same. US and UK arms embargoes are not captured.
- UCDP's latest complete year is 2025. Events in 2026 (UCDP candidate data) are not used for the score.
- Bloc membership for BRICS, ASEAN, the Arab League and OPEC comes from Wikipedia tables cross-checked with Wikidata, because their official pages refused automated reading; OPEC+ and BRICS partner countries are not shown.

## 13. Commodities (informational, never scored)

**Commodity metrics are informational only and excluded from the score on purpose**, to avoid double-counting: commodity dependence already shows up in the Fiscal & external pillar (current account, reserves) and in the Geopolitical exposure pillar (trade openness, top-partner concentration, energy imports). The score, the four pillars, the default weights and the rankings are unchanged; a test compares them byte for byte with a snapshot taken before this feature.

- **Export composition:** merchandise exports by HS chapter (2-digit) from CEPII BACI (2024), each chapter put in one broad class: Energy (HS 27), Metals and minerals (25, 26, 71, 74–81), Agriculture (01–24, 41, 44, 45, 47, 50–53), Other (97–99), Manufactures (everything else, including iron and steel, 72–73, and fertilizers, 31). This is an HS-chapter approximation of UNCTAD's commodity groups (SITC 0+1+2+3+4+68+667+971), so some chapters mix raw and processed goods.
- **Commodity share of exports:** energy + metals and minerals + agriculture, as a share of merchandise exports. The panel leads with the country's **relative position**: "higher than X% of countries", where X is the share of the *other* countries with data whose value is strictly lower (ties do not count as lower; missing values are left out). **Why:** the median share is about 69%, so a fixed cutoff puts most countries on one side; a percentile still separates them. **UNCTAD's 60% cutoff** for commodity dependence is kept only as a reference line in the info popup, with the number of countries above it counted from the data (102 of 191 in 2024); no country carries a "commodity-dependent" label any more. UNCTAD's own published count is not quoted: its reports could not be opened from this environment (HTTP 403), so it is left out rather than cited second-hand.
- **Export concentration (HHI):** `HHI = Σ s_i²` over every HS chapter, with s_i the chapter's share of merchandise exports (0–1). **Why squares:** squaring makes one dominant product count far more than many small ones. A country exporting one product scores 1; ten equal products give 0.1; a hundred give 0.01. So HHI measures reliance on a few product groups, **not safety**: a country can export many product groups that are all commodities. Wording (same cut-offs as antitrust market-concentration practice): < 0.15 "spread across many product groups", 0.15–0.25 "moderately concentrated", > 0.25 "concentrated in few product groups". When the commodity share is above 60% and HHI is below 0.15, the panel adds "Mostly commodities, but spread across several kinds." (19 countries, e.g. Brazil, Argentina, New Zealand). This is the plain HHI, not UNCTAD's normalized index, and it is computed at chapter level, so it understates concentration within a chapter (e.g. crude oil vs refined products are both HS 27).
- **Small exporters:** when total merchandise exports are under **US$250M**, the panel adds "Small exporter ($80M in 2024): a few shipments can change these shares." with the country's own value and year. **The US$250M cutoff is a judgment call**, not a published convention: it covers 23 countries, mostly small island states, whose shares can swing on a few shipments.
- **Ships (HS 89):** when ships are in the top five export groups with 10% or more, the panel notes that trade in ships can reflect vessel sales or registration rather than local production (11 countries). The number itself is shown unchanged.
- **Resource rents:** World Bank WDI total, oil, gas, coal, mineral and forest rents (% of GDP), latest value plus the 2005–2025 history. The series ends in 2021, so values are stale-flagged.
- **Production by commodity:** share of world output = the country's production / the source's world total; rank 1 = the largest producer. Crude oil, natural gas and coal from Our World in Data (Energy Institute; TWh, 2024); copper, lithium, cobalt and rare earths from USGS Mineral Commodity Summaries 2026 (mine production, 2025 estimates; "W" = withheld and "—" = none reported are both shown as no data); wheat, soybeans and maize from FAOSTAT (tonnes, 2024).
- **Exporters, importers, net status:** BACI 2024 trade value for the commodity's HS 6-digit codes (listed in each file); net exporter when exports exceed imports. Value-based, so copper ores and refined cathodes are added by value, not metal content.
- **Ranks in the country panel:** rank 1 = the least exposed (lowest commodity share, lowest HHI, lowest rents), consistent with "rank 1 = least risky" elsewhere.

## 14. Networks (informational, never scored)

**Networks are informational only and never enter the risk score, the pillars or the weights.** **Edges are annual flows (trade value in a year) or recorded relationships (sanctions, memberships), not vessel or shipment movements.** The composite score, pillars, weights and rankings are unchanged; a regression test compares them byte for byte with the pre-change snapshot.

**One engine, many networks.** A network is a node set, an edge list, a weight, a direction and a meaning, declared in a small config (`web/public/data/networks/index.json`: id, label, directed, weight, unit, edge-color rule, source, year, licence). One renderer draws any of them; adding a network is adding data.

| Network | Nodes | Edge (direction) | Weight | Source, year |
|---|---|---|---|---|
| Trade | UN member states | exporter → importer | goods export value, US$ | CEPII BACI V202601, 2024 |
| Commodity (crude oil, natural gas, coal, wheat, soybeans, maize) | UN member states | exporter → importer | export value of the commodity's HS 6-digit codes | BACI, 2024 |
| Energy | UN member states | exporter → importer, one edge per fuel | export value of oil, gas or coal | BACI, 2024 |
| Sanctions | senders (EU, UN Security Council, US, UK) and targets | sender → target | the sender's severity points: UN 2; EU, US, UK 1 | EU Sanctions Map, OFAC, UK government, 2026 |
| Alliances | bloc hubs and member countries | hub — member (undirected; never member-to-member cliques) | 1 (uniform) | bloc member lists, 2026 |

**Commodity mapping (HS 2022, 6-digit):** crude oil 270900; natural gas 271111 (LNG), 271121 (gaseous); coal 270111, 270112, 270119, 270120; wheat 100111, 100119, 100191, 100199; soybeans 120110, 120190; maize 100510, 100590. **Skipped (mapping not clean):** copper (ores 2603 and refined 7402/7403 are different stages of the same metal, so adding them double-counts); lithium (spodumene concentrate sits in 253090 with unrelated minerals); cobalt (mostly traded inside copper and nickel intermediates); rare earths (concentrates under mixed codes; 2846 also covers yttrium and scandium).

Taiwan, Hong Kong SAR and other non-UN economies are not nodes (the map's universe is UN members), so flows through them are not drawn and do not enter the metrics; the "dependence" shares still use each country's total exports and imports to all partners.

**Edge strength.** *Absolute* (default) = the flow value. *Dependence* = the flow as a share of the exporter's total exports **and** as a share of the importer's total imports; both are in the tooltip and the width uses the larger of the two. It is asymmetric by design: the same flow can be 40% of a small exporter's sales and 1% of a large importer's purchases. Width is **log-scaled**: each ×10 in value adds 2 px ($1B = 0.5 px, $10B = 2.5 px, $100B = 4.5 px, max 6 px; dependence 1% → 100% likewise; sanctions 1 point = 2 px, 2 points = 3.5 px), so the $1B / $10B / $100B legend is stable across networks and a few giant flows don't swamp the rest. **Color encodes the relationship type, never strength:** fuel colors for energy, the commodity's class for commodity networks, red dashed for sanctions, neutral grey for trade and alliances. **View:** a full-size 2D force-directed graph (d3-force, fixed seed 42, a ~2 s settle animation that then stops) replaces the globe while Networks is on; "Map position" pins nodes at country centroids instead. Drag pins a node; Reset layout unpins all. Arrowheads only where the data has a direction worth drawing (sanctions: sender → target); trade, commodity and energy edges are weighted flows whose direction is in the tooltip, with opposite flows bending to opposite sides. The earlier globe-arcs mode was removed (2026-12-20).

**Nodes.** Color = the overall risk score with the map's scale (unranked countries grey, hubs white); size = weighted degree over the edges shown. Louvain community outlines are on by default. Labels: the top 15 nodes plus hovered, highlighted and neighbouring nodes.

**Declutter.** Only the strongest K edges are drawn (default 150, slider 25–500) above an optional minimum strength, with "showing K of N edges" always visible; the pipeline ships the 3,000 strongest edges per network and computes every metric on all of them. Clicking a node highlights it with its edges and neighbours, dims everything else and opens its country panel; clicking empty space clears it (Esc too; a second Esc returns to the globe). Hovering a node shows its name, risk score and top partners.

**Metrics (computed in the pipeline on the full network):**
- **Weighted degree (in, out, total)** = the sum of a node's edge weights. *What it measures:* the total volume passing through a country (imports in, exports out). *Why this form:* a plain sum keeps the unit (US$ or points), so it reads as "how much".
- **Partner concentration (HHI)** = Σ (partner share)², with shares of the node's total edge weight (both directions), 0–1. *Why squares:* one dominant partner counts far more than many small ones (one partner = 1; ten equal partners = 0.1), so it measures exposure to a single counterparty. The same reasoning as the export-concentration HHI in §13.
- **Betweenness centrality** = the share of all shortest paths between other pairs that pass through a node (normalized, networkx), on a graph where **distance = 1 / weight**, so strong ties are "short". *What it measures:* which countries sit between others as hubs or brokers. *Why 1 / weight:* betweenness follows the shortest route; inverting the weight makes the route through big flows the short one.
- **Communities (trade, commodity and energy networks)**: Louvain modularity optimisation on the undirected projection (weights summed both ways), resolution 1, fixed seed 42. **Modularity** measures how much denser the links inside groups are than expected by chance for nodes with the same total weight (`Q = 1/2m · Σ [A_ij − k_i k_j / 2m] δ(c_i, c_j)`). *Why it suits blocs:* a trade bloc is exactly a group that trades more with itself than its members' overall size would predict; modularity rewards that and nothing else. Shown as an optional node outline.

## 15. Maritime chokepoints (informational, never scored)

**Chokepoints never enter the risk score, the pillars or the weights.** The layer (Layers → Maritime chokepoints & trade routes, one checkbox, off by default) shows eleven chokepoints from IMF PortWatch: the Strait of Hormuz, Suez Canal, Panama Canal, Bab-el-Mandeb, Strait of Malacca, Bosporus, Strait of Gibraltar, Danish Straits (PortWatch's "Oresund Strait"), Cape of Good Hope, Taiwan Strait and Lombok Strait.

**Traffic (reported, IMF PortWatch).** Transits and capacity (deadweight tonnes) over the 365 days to the latest PortWatch date, split by vessel type (tanker, container, dry bulk, general cargo, Ro-Ro), plus PortWatch's 2019–2024 average yearly transits. These are AIS-based estimates by the IMF, not customs statistics. **Marker size** = capacity over the last 12 months, on a square-root scale (radius ∝ √capacity) so area, not radius, tracks tonnage. **Marker color** is a fixed bright cyan (#22D3EE) with a thin white outline, chosen to stand out against the navy ocean and the yellow-to-red country scale; color does not encode risk. *Not available:* a share of world flow (no open source; the EIA page refused automated access) and a cargo split into oil, LNG and grain (PortWatch reports vessel types, not cargo, so a tanker can carry crude, products or chemicals).

**Bordering countries (derived).** Countries whose Natural Earth 110m shape lies within 100 km of the chokepoint point, plus small states from the project's point list. 100 km is a judgement call: 200 km pulled in Israel (Suez), Ethiopia (Bab-el-Mandeb) and Portugal (Gibraltar), which do not border the passage. Non-UN shapes (Taiwan) are listed but marked "not scored".

**Chokepoint risk (information only).** The mean overall risk score of the bordering UN member states, with each country's UCDP conflict fatalities, sanction points and interstate conflicts shown beside it, not folded in. *Why a plain mean:* the chokepoint is exposed to every shore state, and the app already scores those states; adding the conflict and sanction counts as separate numbers keeps the figure transparent and avoids double-counting them, since they already enter the overall score through the Geopolitical exposure pillar. *Limitation:* it describes the shore states, not the passage itself (piracy, weather, canal capacity or naval incidents are not measured). It is drawn as a thin outer ring around each marker in the map's risk scale (with a dark edge so it never merges into a same-colored country), and shown as a number in the tooltip and panel.

**Dependence (estimated, not reported).** No open dataset says which country's trade passes which chokepoint, so the app estimates it with a route model:

  share(country, chokepoint) = trade with partners on the other side of the chokepoint ÷ the country's total goods trade

Trade is exports plus imports in CEPII BACI 2024. "Sides" are curated groups in `data/curated/chokepoint_routes.json` (for example, the Gulf states inside Hormuz versus everyone else; Europe and the Mediterranean versus East and South Asia for Suez). Land neighbours and intra-EU pairs are excluded, since that trade mostly moves by land. *Why this form:* the numerator is the trade that has to cross the chokepoint if it goes by sea, and dividing by total trade makes a small and a large country comparable. *Limitations:* it assumes sea transport for every cross-side flow, the shortest route, and no transshipment, so it overstates dependence for countries that also ship by pipeline or air. Suez and Bab-el-Mandeb share one route, so their estimates are identical. **Not estimated:** Panama, Cape of Good Hope, Taiwan Strait and Lombok, because the alternative routes there are too close in cost for a side-based rule (the reasons are in the curated file and in the app). The UI labels every dependence figure "estimated".

**Countries without an estimate (`web/public/data/disruption/coverage.json`, built by `python -m pipeline.coverage`).** Even for the seven estimated chokepoints, the rule cannot place every country:
- *Two explicit lists (Suez, Bab-el-Mandeb, Malacca, Gibraltar):* a country in neither list is not estimated (124, 124, 151 and 135 countries).
- *One list against everyone else (Hormuz, Bosphorus, Danish Straits):* the countries with coasts on both sides of the chokepoint, or at the strait itself, are not estimated: Saudi Arabia, Iran, Oman and the United Arab Emirates for Hormuz; Türkiye and Russia for the Bosphorus; Germany, Sweden, Denmark and Russia for the Danish Straits. The list is curated (`data/curated/chokepoint_both_coasts.json`), and a test checks it against the coastlines the app draws (Natural Earth 1:110m).

*Why no number:* the rule cannot tell which coast such a country's trade uses. Counting all of it, or none of it, would be wrong, not just imprecise. Before this, the app showed the part the rule happened to count (Saudi Arabia 1.0% for Hormuz: only its trade with the five Gulf-group states) or 0%. **Not estimated is never shown as 0 or "none"**: the chokepoint panel lists these countries with the reason, and the line for a selected country names the chokepoints it has no estimate for. *The United Arab Emirates* has a coast outside Hormuz (Fujairah, on the Gulf of Oman), so it gets no number of its own. It stays in the Gulf route group, so the numbers of its partners do not change; they count all their trade with the UAE as passing Hormuz, which is somewhat too high.

**Exposure view.** With the layer on and a country selected, the chokepoints where its estimated share is at least 5% (up to three) get a white ring, and the legend lists them with their shares and an "estimated" badge.

**Trade routes (stylized, informational).** The same layer draws ten main shipping routes as purple lines (#B388FF, about 2.6 px, on a 5 px dark halo so they read over the navy ocean and over orange and red countries alike; brighter and thicker on hover or highlight, with a 14 px invisible hit area for hovering): Asia–Europe via Suez, Asia–Europe via the Cape of Good Hope, Trans-Pacific, Asia–US east coast via Panama, Transatlantic, Persian Gulf–Asia and Persian Gulf–Europe via Hormuz, the Black Sea grain route via the Bosporus, the Northern Sea Route and the Northwest Passage. **They are hand-drawn approximations, not vessel tracks or traffic volumes, and not from a published dataset.** Each is a waypoint list along well-known sea lanes (`web/public/data/routes.json`) with the chokepoints it passes. For display the waypoints are smoothed with a centripetal Catmull-Rom spline. *Why that spline:* it passes through every waypoint, so a lane drawn through a strait stays in the strait, and unlike the uniform form it never loops or overshoots at sharp turns, which would put the line on land. The Arctic routes are dashed and labelled seasonal, ice-dependent and still minor in volume; the Northwest Passage follows the deep-water northern variant (Parry Channel, M'Clure Strait), because the southern channels are closed at this map scale. Hovering a chokepoint highlights the routes through it; clicking a route highlights its chokepoints.

## 16. Disruption ("what if") mode: an exposure estimate, not a forecast

**Never part of the risk score or its weights.** The user breaks something (closes or reduces chokepoints, removes countries or blocs from the trade network, cuts a pair, or cuts a country off from the countries that sanction it) and the app shows who is exposed. It answers "how much of this country's trade is touched?", not "what will happen to prices, output or supply".

**Data.** Every bilateral goods flow between UN members in 2024 (CEPII BACI V202601, from UN Comtrade, Etalab 2.0), split by HS code into oil (2709, 2710), LNG (271111), grain (chapter 10 and 1201), manufactures (chapters 84–96, a proxy for containerised goods) and other. Values, not tonnage. Built by `python -m pipeline.disruption` into `web/public/data/disruption/`.

**Chokepoint exposure.** Each country pair's trade is assigned to the chokepoints it would cross by sea, using the curated side rules of §15 (land neighbours and intra-EU pairs cross nothing). The pipeline stores each country's trade grouped by the *set* of chokepoints crossed. For a scenario that reduces chokepoint c by r_c (25%, 50% or 100%):

  exposure(X) = Σ over groups g [ trade_g × max_{c ∈ g} r_c ] ÷ total trade of X

*Why this form:* the numerator is the trade that has to pass the disrupted chokepoints, scaled by how much passage is lost; dividing by total trade (exports + imports with all partners) makes small and large countries comparable. *Why the max:* Gulf–Europe trade crosses Hormuz, Bab-el-Mandeb and Suez; adding the three reductions would count the same cargo up to three times. Closing one chokepoint reproduces the published dependence shares of §15 exactly (tested). **Not estimated:** Panama, the Cape of Good Hope, the Taiwan Strait and Lombok (the side rules can't assign them honestly; reasons in §15). Their presets still show the affected routes and the alternatives, and the map keeps the risk colors instead of painting "no exposure".

**Status per country.** For each scenario a country is *estimated*, *not estimated* (at least one disrupted chokepoint has estimates, but none for this country, §15) or *no data* (Monaco and Liechtenstein have no trade data of their own). *Why "any" and not "all":* with Hormuz and Suez both closed, Germany's Hormuz part is known and its Suez part is not, so the known part alone would look like its total. The app shows it as "at least X% through the Strait of Hormuz" and does not rank it. Only estimated countries are ranked; the others are hatched grey on the globe, listed under the table with the reason, and exported with an empty share. A chokepoint without estimates for any country (Panama, the Cape of Good Hope, the Taiwan Strait, Lombok) is left out when it is disrupted together with an estimated one: statuses, numbers and ranking come from the others, and the headline, the table, the tooltip and the CSV say "Panama is not estimated. These figures leave it out." *Why:* its gap is the same for every country, so it says nothing about one country against another, and hatching the whole map would hide the estimates that exist. Alone, it stays "not estimated" and the map keeps the risk colors. The exposure formula and its numbers are unchanged.

**What the other estimates miss.** Estimates for the other countries leave out their trade with the countries that have no estimate: India's Hormuz figure excludes its trade with Saudi Arabia and Iran.

**Alternatives.** Stylized detours drawn in green (dashed) only during a scenario: around the Cape for Suez and Bab-el-Mandeb, via Suez for Panama, via Lombok and Makassar for Malacca, east of Taiwan for the Taiwan Strait. Added distance = the length of the detour line minus the length of the original line between the same two points, both measured on the drawn (smoothed) lines; added days assume 14 knots (about 622 km a day). Shanghai–Rotterdam measures 19,577 km via Suez and 26,503 km via the Cape (+6,926 km, about +11 days), in line with commonly quoted figures of roughly 10,500 and 14,000 nautical miles. Hormuz, the Bosporus and Gibraltar have no drawn sea alternative (stated in the app).

**Network removal.** On all 24,519 flows: removing a node deletes its flows (a bloc expands to its full members); a cut deletes both directions between two countries; "sanctioned" cuts the target's trade with every country that sanctions it in the app's sanctions data (EU expanded to members). For each remaining country, loss = the deleted flows that touched it, and loss share = loss ÷ its trade before. Isolated = had trade before, none after. Connected components are counted on the remaining flows (edges undirected). In the Networks graph the removed nodes and edges are drawn ghosted (faint, dashed red), and the removed edges are always drawn even below the Top K cut.

**Limits (shown in the app's "How this works").** Static 2024 trade shares; no price effects; no rerouting by third parties; no stockpiles, substitution or inventories; values, not volumes; the route assignment is approximate (shortest sea route, curated country groups, so some countries have no estimate and the others miss their trade with them, see above).

**URL.** The scenario is stored in `?scn=` (for example `?scn=cp.hormuz.100~cut.CHN.USA~sanc.RUS`), so a link reproduces it; malformed tokens are dropped.

**Networks in 3D (view only, 2026-12-20).** A 2D / 3D switch in the graph toolbar redraws the same network with the same encoding (color = overall risk, size = weighted degree, cubes = blocs and organizations, spheres = countries, edge width = flow, the same Top K, Min. strength and Louvain options). In 3D the force layout spreads nodes on the horizontal plane, and **height = the overall risk score**: score 0–100 maps linearly to the floor–top of the axis, so low-risk countries sit lower. Unranked countries have no score, so they sit on their own shelf just below the floor rather than at an invented height; blocs and organizations have no score and sit on a shelf above the top. Height can be switched off for a pure 3D force layout. No new score or measure: the height is the existing overall score, shown again.

## 17. US states (information only, never scored)

Open the United States and pick **State data** in the region legend to color the 50 states and DC by population, GDP, per capita personal income, unemployment rate, oil and gas extraction value added, or farm cash receipts; click a state for its panel. Values are as published (Census, BEA, BLS, USDA ERS; sources in DATA_SOURCES.md). **One common period per measure:** the map colors, ranks and US shares use the latest period that the measure is published for; a state whose latest value is older shows that value with its year but gets no rank or color. Colors: seven bins at the 50 states' quantiles (DC is colored but doesn't set the breaks). Ranks are among the 50 states (1 = largest); DC is shown but not ranked. Shares of the US are a state's value over the sum of the 50 states and DC. Oil and gas is value added in dollars, not barrels, and crops are cash receipts in dollars, not tonnes: volume data (EIA, NASS) need an API key. Nothing here enters the country risk score, its pillars or weights.

## 18. Currencies (information only, never scored)

The Currencies panel (left rail, coin icon) shows end-of-day exchange rates for the currencies the ECB publishes, two context cards (BIS real effective exchange rates, IMF world reserve shares) and one extra line in the country panel. **None of it enters the risk score, its pillars, the weights, the ranks or any Color by measure.** The existing "Currency change vs USD (5-year)" measure (World Bank annual averages) is unchanged; the two are different data and are never mixed.

**What a rate is.** Every rate is a quote of *units of the currency per 1 unit of the base* (e.g. USD/JPY = 161.50 means 161.50 yen per US dollar). These are ECB **reference rates**, published once a working day at about 16:00 CET: not live, not real-time, not tradable. The provider and the rate date are shown with every number.

**Cross rates.** The ECB publishes every rate against the euro, so a dollar rate is derived: **USD/XXX = EUR/XXX divided by EUR/USD**. In plain words: if one euro buys 172.87 yen and 1.0704 dollars, one dollar buys 172.87 / 1.0704 = 161.50 yen. The EUR base in the panel uses the ECB quotes as published. In the app, the EUR quote equals the USD quote times EUR/USD (USD per euro); a test checks that the two stored quotes agree.

**Changes (defined once, in `pipeline/fx.py`):**

    change (%) = (q(then) / q(now) − 1) × 100        q = units of the currency per 1 unit of the base

*What it measures:* how much one unit of the currency gained or lost in value against the base. *Sign:* **positive = the currency gained** (one unit of the base buys fewer units of it); negative = it lost value. Quoting units per base and dividing *then by now* gives this sign directly: if the yen goes from 100 to 125 per dollar, the change is 100/125 − 1 = −20%, the yen's loss of value in dollar terms. (The naive "now / then − 1" would give +25% and read as a gain.)

| Change | Reference rate (*then*) |
|---|---|
| 1D | the previous ECB business day |
| 1M | the latest rate on or before the same day one calendar month earlier |
| YTD | the latest rate on or before 31 December of the previous year |
| 1Y | the latest rate on or before the same day one calendar year earlier |

Changes are computed for both bases (USD and EUR). A change whose reference rate does not exist is **null, shown as "not available" with the reason** (e.g. "no ECB rate on or before 2025-12-18"); it is never filled. The base currency has no row of its own. The sparkline is the last rate of each ISO week over the last 52 weeks, ending on the latest rate.

**Which countries use which currency.** From the app's own country facts (Wikidata P38 labels, `facts.currency`) through a small label → ISO 4217 table in `pipeline/fx.py`. The euro maps to its users that are EU members (the 21 euro-area members, from `alliances.json`); Andorra, Monaco, Montenegro and San Marino use the euro without being members and are listed separately. Zimbabwe lists seven currencies and is left out. The Hong Kong dollar has no UN-member country, so its row does not open a country. Clicking a row opens the issuing country (the euro: Germany, at a wider Europe view).

**Real effective exchange rate (BIS).** A REER is the currency's value against a basket of its trading partners' currencies, weighted by trade and adjusted for price differences (2020 = 100). The card shows the latest month and the 12-month change, (value / value 12 months earlier − 1) × 100. A rising REER means the currency became more expensive relative to its trading partners. BIS codes that have no country in the app are listed and tested exactly: XM (euro area aggregate), HK (Hong Kong SAR) and TW (Taiwan); see §8 for Taiwan.

**World reserve shares (IMF COFER).** Shares of the world's *allocated* official foreign exchange reserves by currency, latest quarter. The panel shows USD, EUR, JPY, GBP, CNY and "Others" (AUD, CAD, CHF and other currencies added together). Unallocated reserves are reported by the IMF separately and kept separate. This is context for the limitation in §12 (reserve-currency status is not captured by the Fiscal & external pillar); it does not change that pillar or any score.

**Staleness (flagged, never hidden).** Rates older than **7 days**, REER older than **3 months**, COFER older than **2 quarters** are marked "stale" in the panel and counted in the footer ("N of 3 currency datasets stale") once the file has loaded. The pipeline stores the same flags at build time.

## 19. Replays: observed data, not a forecast

A replay puts a real past disruption next to the app's what-if estimate (§16). It has two halves. **What the model says** is the existing Disruption scenario that matches the event: the same exposure math, map and table, with no new model. **What actually happened** is observed data from a named source, drawn as a dated chart. The events, their dates and their one-sentence summaries come from the cited sources in `data/curated/replays.json`; none is written from memory. Replays never enter the risk score, the pillars, the weights, the ranks or the Disruption math.

**The only new numbers** are four descriptive figures, defined once in `pipeline/replays.py`:

| Figure | Definition | What it measures, and why this form |
|---|---|---|
| Baseline | mean daily transits over the 90 days before the event start, **missing days excluded** | Normal traffic just before the event. A 90-day mean smooths out day-to-day swings (weekdays, convoys, weather) without reaching back into a different season or year. Missing days are left out, not counted as zero, because a day with no data is not a day with no ships. |
| Event average | mean daily transits from the start to the end date; **for an ongoing event, the latest 90 days of data** (labelled "ongoing: latest 90 days") | Traffic during the disruption. An ongoing event has no end, so the most recent 90 days describe its current state, with the same length as the baseline. |
| Change | (event average − baseline) ÷ baseline × 100, in % | How much traffic differed from just before, scaled so that a busy and a quiet chokepoint are comparable. **It describes the traffic seen, not its cause**: other things change at the same time (season, rates, other events). |
| Russia's share of EU gas imports | imports from Russia ÷ extra-EU imports × 100, EU27, **the same month of 2021, 2022 and 2023** | How much of the gas the EU brought in from outside the EU was recorded as coming from Russia. Comparing the same month across years removes the seasonal swing in gas demand. Extra-EU imports = imports from all partners minus imports from the other EU members, because Eurostat's EU27 "TOTAL" partner also counts gas moved between members. |

Each figure is shown with its period and source, e.g. "Suez transits −70% vs. the 90 days before (source: IMF PortWatch)".

**Data.** IMF PortWatch `Daily_Chokepoints_Data` gives daily transits (`n_total`) and capacity (deadweight tonnes) per chokepoint, from 90 days before the start to 180 days after the end (or to the latest PortWatch day for an ongoing event). Eurostat `nrg_ti_gasm` gives monthly natural gas imports (SIEC G3000, which includes LNG) in million m³, January 2021 to December 2023. A day or month with no published value stays a gap in the chart.

**Reading the gas data.** The partner is the country each member reports the gas as coming from. Large volumes are recorded from Ukraine (38 bcm in 2021) and Belarus (33 bcm). The dataset does not say where that gas was produced, so the chart shows it separately and does not add it to Russia. As a result, Russia's share in this dataset (23.8% in Q4 2021) is lower than the 33% that Eurostat reports from its trade statistics for the same quarter (Comext, a different dataset and measure). Both are shown with their sources and are not reconciled. Member-level data record the arrival country (Italy's imports come from Austria, Tunisia and Albania), so a per-member "Russia share" map would mislead and was not built.

**Limits.**
- Observed traffic has many causes. A replay shows what happened beside the model, not because of the event alone.
- The model is static 2024 trade, and the events happened in 2021–2023 under other trade patterns.
- The model measures trade exposed (value), and the chart counts ships, so the two are different quantities. They are shown side by side, **not as a validation of each other**, and the app does not judge which is right.
- The Panama Canal has no country exposure estimate (§16), so its map keeps the risk colors.
- The Panama baseline is already restricted: transits were cut from July 2023, before PortWatch's 3 November start date, so the change understates the full drop.
- The gas replay has no model estimate, because the Disruption model has no gas-only cut.

## 20. Contagion: a stylized exposure model, not a forecast

Contagion is a sub-mode of the Networks view (2D). It asks: if this country, or this chokepoint, is hit, who is hit next, through which links, and how much? The What if model (§16) measures the first round only: the share of each country's trade that touches the broken link. Contagion adds the later rounds. A country that is hit passes part of the hit on to the countries that depend on it. **It never changes the Disruption math, files or tests, and it never enters the risk score, the pillars, the weights or the ranks.** It has no prices, no stocks, no rerouting and no substitution, and the app says so wherever a contagion number appears.

**Exposure matrix W (import side, the default).**

    W[i][j] = imports of country i from country j / total imports of country i from all partners   (same network, 2024)

*What it measures:* the share of what country i buys in this network that comes from j. If j can't supply, this is the share of i's supply that is at stake. *Why this form:* dividing by i's own total makes a small and a large importer comparable. The total includes partners that are not nodes (Hong Kong SAR, Taiwan, territories), so each row sums to at most 1 without any rescaling. Values are in US$ (BACI), matching the Networks view, for Trade and the six commodity networks; energy (it mixes fuels), sanctions and alliances (not dependence) are left out. A country with no flows has an all-zero row and is shown as "no data in this network", never as zero impact. Entries below 1e-6 are dropped, and weights are rounded down to 6 decimals so a row never sums above 1.

**Export side (sensitivity sweep only).** W_exp[i][j] = exports of i to j / total exports of i. *What it measures:* the share of i's sales that go to j, a demand-side channel (if j stops buying, i loses that share). It is shipped but not offered in the panel.

**Shock s.** s[i] in [0, 1]. A *country shock* gives each origin its severity (default 1) and every other country 0. A *chokepoint shock* (Trade only) sets s[i] to the Disruption exposure share of country i for the chosen chokepoint and reduction, **called from the What if code, not re-implemented**. For every country with an estimate, round 0 of a chokepoint contagion is exactly what the What if map shows (tested). Panama, the Cape of Good Hope, the Taiwan Strait and Lombok have no estimate (§16) and are disabled. **Countries whose direct hit is not estimated** (§15) keep the model's numbers exactly as they are, but the panel marks them "direct hit not estimated", shows "n/e" instead of a direct value, and gives them their own node color in round 0 and whenever the model has nothing for them yet. Their impact, and what they pass on to others, is understated, because the model starts them from a partial hit or none. The UAE at Hormuz is the exception: the model starts it from all its sea trade, so its impact may be overstated, and the panel says so.

**Linear model.**

    x = s + α W x,   iterated  x(0) = s,  x(t+1) = s + α W x(t),   until max |x(t+1) − x(t)| < 1e-6 (at most 300 rounds)

*What it measures:* x[i] is the total hit to country i. It is i's own shock, plus α times the hit of each supplier weighted by how much i depends on it, plus what reaches those suppliers in turn. *Why this form:* it is the simplest model in which a hit travels along dependence links and weakens at each step. α (0.1 to 0.9, default 0.5) is the share of a hit passed on per step. It is a judgment call, so it is a visible slider, like the pillar weights. Each extra round is multiplied by α again, so far-away links count less. The result is an **impact index, not a percent of GDP or of trade**. It can exceed the shock size, because hits add up along several paths.

**Convergence.** The series converges when α · ρ(W) < 1, where ρ(W) is the spectral radius (the size of W's largest eigenvalue). It is computed by power iteration (500 steps, tolerance 1e-9), with the exact bound ρ(W) ≤ max row sum ≤ 1. If the iteration doesn't settle, the bound is used, because a safe value must not underestimate ρ. If α · ρ ≥ 1, α is lowered to 0.99/ρ and the panel shows a warning. With the import side, ρ is at most 1 for every shipped network (Trade: 0.969), so no clamp is needed for α ≤ 0.9 (tested). The round cap is 300, because at α 0.9 on Trade (α · ρ ≈ 0.87) reaching a change below 1e-6 takes up to about 100 rounds. The tests check the iteration against a direct solve of (I − αW)x = s by Gaussian elimination.

**Channels.** The passed-on part of country i is split by supplier: c[i][j] = α W[i][j] x[j], shown as shares. The panel turns the largest into a sentence, e.g. "100% of the passed-on impact comes through wheat imports from Russia".

**Spreader and fragility** (both depend on α and the network, and are shown with them). With M = (I − αW)⁻¹:
- **Spreader(j) = column sum of M − 1.** *What it measures:* the total passed-on impact across all countries if j alone gets a full shock. *Why this form:* column j of M is exactly the linear model's answer to that shock, so no extra model is needed.
- **Fragility(i) = row sum of M − 1.** *What it measures:* the passed-on impact reaching i if every country gets the same full shock. *Why this form:* row i of M adds up everything that can reach i through the network.
- **A caution on fragility:** with the import side, most rows sum to almost 1, so fragility is close to α/(1 − α) for most countries (1.00 at α 0.5). It mainly separates countries that buy part of their supply from non-node economies.

**Cascade mode (DebtRank-style).** Stress h[i] in [0, 1]; round 0: h = s, and the shocked countries are active. In each round, the active countries pass on their new stress dh once: h[i] ← min(1, h[i] + Σ over active j of W[i][j] · dh[j]). Then they become inactive for good. A country that is stressed for the first time becomes active in the next round. It stops when no country is active. *What it measures:* how stress spreads if each country passes its hit on only once. *Why this form:* in the linear model a hit can cycle (A → B → A), which overstates loops; the once-only rule removes that, and min(1, ·) keeps stress a share. α does not apply. Spreader and fragility are linear-only. On a Russia wheat shock (2024), Cascade and Linear at α 0.9 share 9 of their top 10 (Spearman 0.96).

**Display.** Node color is the impact index on the app's sequential context ramp (purple to teal), never the risk ramp. The bins are fixed (< 0.01, 0.01, 0.02, 0.05, 0.1, 0.2, ≥ 0.5), so a color means the same across runs. "Not reached" and "no data in this network" have their own colors, and origins get a white ring. Edges passing on at least 1% of the round's largest flow are highlighted and always drawn, even below the Top K cut (like the What if ghosted edges); flows below the shipped 3,000-edge cap can't be drawn. A `?ctg=` link (e.g. `?ctg=net.commodity_wheat~o.RUS.1~a.0.5`) reopens a run.

**Limits.**
- Static 2024 shares.
- Values, not volumes.
- No prices, stocks, rerouting or substitution.
- α and the normalization are judgment calls. The sensitivity sweep shows that α barely changes the ranking on the import side, while the export side ranks very differently (VALIDATION).
- Non-UN economies are not nodes, so flows through Hong Kong SAR or Taiwan are not followed.
- Impact is an index, not a percent of GDP or trade.
- The backtests agree with observed disruptions only weakly (rank correlations from −0.41 to 0.19; VALIDATION). The model shows how exposure travels along dependence links; it is not a predictor of outcomes.
