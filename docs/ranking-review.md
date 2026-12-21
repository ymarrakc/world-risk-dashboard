# Ranking review (A4): report and options

Written 2026-12-21 by `python -m pipeline.validation.ranking_review` (numbers from `data/validation/ranking_review.json`). **Nothing here changes the shipped score.** Rank 1 = least risky, 176 = riskiest. The script rebuilds the official score with the pipeline's own `compute()` and checks that it reproduces every official score and rank exactly, then applies each option.

## A4.1 The cases

For each case: rank, overall score, the four pillar percentiles (0–100, higher = riskier), the Geopolitical sub-scores, and the three indicators that push it most toward risk and toward safety (indicator score 0–100, value, year).

| Case | Rank | Overall | Econ | Fiscal | Gov | Geo (sec / dep) | Push toward risk | Push toward safety |
|---|---|---|---|---|---|---|---|---|
| Russian Federation | 91 | 51.1 | 45 | 12 | 86 | 61 (74 / 12) | Rule of Law -1.27 (2025) → 89; Regulatory Quality -1.2 (2025) → 88; Primary balance (% of GDP) -3.65 (2025) → 87 | Total reserves (months of imports) 16.78 (2024) → 1; Trade openness (exports + imports, % of GDP) 33.71 (2025) → 6; General government gross debt (% of GDP) 16.59 (2025) → 6 |
| France | 101 | 53.8 | 67 | 82 | 16 | 50 (28 / 50) | General government gross debt (% of GDP) 115.53 (2025) → 94; Real GDP growth (annual %) 0.84 (2025) → 84; Primary balance (% of GDP) -2.99 (2025) → 81 | Organized-violence fatalities (UCDP, latest year) 0.0 (2025) → 0; Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0; Arms embargoes (severity points: UN 2, EU 1) 0.0 (2026) → 0 |
| Morocco | 121 | 59.7 | 73 | 49 | 58 | 59 (18 / 65) | Energy imports, net (% of energy use) 93.89 (2024) → 95; Unemployment (% of labor force, ILO modeled) 9.0 (2025) → 77; Political Stability & Absence of Violence -0.54 (2025) → 74 | Conflict in land neighbours (UCDP fatalities, latest year) 0.0 (2025) → 0; Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0; Arms embargoes (severity points: UN 2, EU 1) 0.0 (2026) → 0 |
| Brazil | 134 | 62.9 | 66 | 66 | 57 | 62 (56 / 30) | Interest payments (% of revenue) 30.09 (2024) → 97; External debt service (% of exports) 38.56 (2025) → 95; General government gross debt (% of GDP) 93.33 (2025) → 84 | Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0; Arms embargoes (severity points: UN 2, EU 1) 0.0 (2026) → 0; Trade openness (exports + imports, % of GDP) 35.29 (2025) → 8 |
| Tajikistan | 37 | 35.7 | 12 | 9 | 85 | 37 (25 / 43) | Voice & Accountability -1.75 (2025) → 95; Control of Corruption -1.25 (2025) → 88; Rule of Law -1.22 (2025) → 87 | Organized-violence fatalities (UCDP, latest year) 0.0 (2025) → 0; Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0; Arms embargoes (severity points: UN 2, EU 1) 0.0 (2026) → 0 |
| China (the People's Republic of) | 32 | 33.4 | 20 | 31 | 54 | 29 (41 / 23) | Primary balance (% of GDP) -6.91 (2025) → 95; Voice & Accountability -1.72 (2025) → 93; General government gross debt (% of GDP) 98.61 (2025) → 87 | Organized-violence fatalities (UCDP, latest year) 0.0 (2025) → 0; External debt stocks (% of GNI) 11.75 (2025) → 5; Total reserves (months of imports) 11.94 (2025) → 7 |
| United States of America | 38 | 36.6 | 5 | 99 | 24 | 18 (39 / 15) | General government gross debt (% of GDP) 124.38 (2025) → 94; Interest payments (% of revenue) 20.29 (2024) → 89; Primary balance (% of GDP) -3.88 (2025) → 87 | Organized-violence fatalities (UCDP, latest year) 0.0 (2025) → 0; Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0; Arms embargoes (severity points: UN 2, EU 1) 0.0 (2026) → 0 |
| Samoa | 10 | 19.0 | 39 | 5 | 23 | 9 (0 / 49) | GDP growth volatility (std. dev. of real growth, 10 years) 5.76 (2025) → 82; Human Development Index (UNDP, 0–1) 0.73 (2025) → 60; Top export partner (% of exports) 28.55 (2024) → 56 | Organized-violence fatalities (UCDP, latest year) 0.0 (2025) → 0; Conflict in land neighbours (UCDP fatalities, latest year) 0.0 (2025) → 0; Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0 |
| Tonga | 18 | 27.1 | 31 | 7 | 35 | 35 (0 / 68) | Top export partner (% of exports) 57.9 (2023) → 89; Inflation (CPI, annual %) 5.59 (2025) → 75; Current account balance (% of GDP) -4.41 (2025) → 72 | Organized-violence fatalities (UCDP, latest year) 0.0 (2025) → 0; Conflict in land neighbours (UCDP fatalities, latest year) 0.0 (2025) → 0; Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0 |
| Comoros | 22 | 29.6 | 18 | 14 | 82 | 4 (0 / 42) | Government Effectiveness -1.14 (2025) → 89; Regulatory Quality -1.14 (2025) → 88; Rule of Law -0.96 (2025) → 77 | Organized-violence fatalities (UCDP, latest year) 0.0 (2025) → 0; Conflict in land neighbours (UCDP fatalities, latest year) 0.0 (2025) → 0; Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0 |
| Netherlands (Kingdom of the) | 17 | 23.7 | 16 | 30 | 7 | 41 (0 / 73) | Energy imports, net (% of energy use) 88.38 (2024) → 92; Total reserves (months of imports) 1.01 (2025) → 92; Trade openness (exports + imports, % of GDP) 150.12 (2025) → 89 | Organized-violence fatalities (UCDP, latest year) 0.0 (2025) → 0; Conflict in land neighbours (UCDP fatalities, latest year) 0.0 (2025) → 0; Sanctions received (severity points: UN 2, EU/US/UK 1 each) 0.0 (2026) → 0 |
| Haiti | 141 | 65.7 | 96 | 6 | 94 | None (100 / None) | Arms embargoes (severity points: UN 2, EU 1) 3.0 (2026) → 100; Government Effectiveness -2.04 (2025) → 99; Real GDP growth (annual %) -2.71 (2025) → 98 | Conflict in land neighbours (UCDP fatalities, latest year) 0.0 (2025) → 0; External debt stocks (% of GNI) 2.58 (2025) → 0; Trade openness (exports + imports, % of GDP) 15.89 (2025) → 1 |
| Afghanistan | 149 | 67.6 | 98 | 7 | 97 | None (80 / None) | Voice & Accountability -2.18 (2025) → 99; Government Effectiveness -1.97 (2025) → 99; Rule of Law -1.85 (2025) → 97 | Total reserves (months of imports) 16.63 (2020) → 1; Interest payments (% of revenue) 0.11 (2017) → 1; General government gross debt (% of GDP) 7.63 (2025) → 2 |

**What the numbers say (checked against your findings):**

- **United States (#38).** Fiscal is 99. Debt is 124.4% of GDP (score 94), interest is 20.3% of revenue (89) and reserves are 2.8 months of imports (73). Economic (5) and Geopolitical (18) are low. The reserve-currency buffer is not captured (already a stated limitation, §12).
- **Netherlands (#17) and France (#101).** The Netherlands has reserves of 1.0 months (score 92), trade openness of 150% (89) and energy imports of 88% (92). **Correction:** France's reserves are 3.4 months (score 65), not 1.0. Euro members' reserves are pooled in the Eurosystem, so months of imports measures something different for them.
- **Russia (#91).** Geopolitical is 61 because security (74) is averaged 50/50 with dependency (12). A closed economy at war lands mid-table. Fiscal is 12 (debt 16.6%, reserves 16.8 months). Its interest value is from 2020.
- **Haiti (#141) and Afghanistan (#149).** Debt of 12.3% (score 5) and 7.6% (2) count as safe. Afghanistan's interest value is from 2017, and its current account, reserves and debt-service values are from 2020. **Also found:** both have *no Geopolitical pillar*, because dependency data is missing, so Haiti's security sub-score of 100 does not count at all.
- **Samoa (#10), Tonga (#18) and Comoros (#22).** Low debt, no recorded conflict (security 0) and good WGI political stability.
- **Values more than 5 years old** among these cases: Russian Federation: interest_revenue (2020); Afghanistan: interest_revenue (2017), current_account (2020), reserves_months (2020), short_term_debt_reserves (2020), debt_service_exports (2020).

## A4.2 Options

Each option is one rule for all countries, from a named source or a documented convention. The lists used:
- **Reserve-currency issuers:** the currencies IMF COFER names (USD, EUR, JPY, GBP, CNY, AUD, CAD, CHF) → AUS, CAN, CHE, CHN, GBR, JPN, USA plus the euro area.
- **Currency unions:** euro area (21 members, the app's ECB data), WAEMU (BEN, BFA, CIV, GNB, MLI, NER, SEN, TGO), CEMAC (CAF, CMR, COG, GAB, GNQ, TCD) and ECCU (ATG, DMA, GRD, KNA, LCA, VCT). The member lists come from the app's currency data (Wikidata). The source for not scoring reserves here is the IMF's reserve adequacy (ARA) framework, which assesses emerging and low-income economies and treats union members' reserves as pooled at the union central bank. *Not yet quoted from the IMF page:* the IMF site refused automated reading in this session, so I will quote it when building the option.
- **FCV:** the World Bank FY2027 Public FCV list (effective 1 July 2026, 24 economies), stored in `data/curated/fcv_list_fy27.json` with its URL.

### Before → after rank of every case

| Option | Russian Federation | France | Morocco | Brazil | Tajikistan | China (the People's Republic of) | United States of America | Samoa | Tonga | Comoros | Netherlands (Kingdom of the) | Haiti | Afghanistan | median move | newly thin data |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| O1 Reserves not scored for issuers and union members | 91→91 | 101→95 | 121→122 | 134→135 | 37→39 | 32→40 | 38→42 | 10→11 | 18→20 | 22→25 | 17→12 | 141→140 | 149→150 | 2 | – |
| O2 Security not diluted: max(security, average) | 91→117 | 101→92 | 121→120 | 134→148 | 37→34 | 32→51 | 38→61 | 10→11 | 18→18 | 22→25 | 17→15 | 141→143 | 149→150 | 3 | – |
| O3 Values over 5 years old left out of the score | 91→92 | 101→97 | 121→122 | 134→132 | 37→37 | 32→32 | 38→38 | 10→10 | 18→18 | 22→22 | 17→17 | 141→141 | 149→thin | 1 | AFG, BRB |
| O4 FCV countries: debt score no better than the median | 91→91 | 101→102 | 121→119 | 134→133 | 37→36 | 32→33 | 38→38 | 10→10 | 18→18 | 22→22 | 17→17 | 141→147 | 149→153 | 0 | – |
| O5 Trade openness removed | 91→93 | 101→117 | 121→126 | 134→145 | 37→47 | 32→42 | 38→56 | 10→15 | 18→34 | 22→49 | 17→16 | 141→143 | 149→152 | 5 | – |
| O1 + O2 | 91→118 | 101→88 | 121→120 | 134→152 | 37→36 | 32→57 | 38→61 | 10→13 | 18→21 | 22→25 | 17→11 | 141→143 | 149→150 | 4 | – |
| O1 + O2 + O3 + O4 | 91→118 | 101→87 | 121→121 | 134→149 | 37→36 | 32→57 | 38→63 | 10→13 | 18→21 | 22→26 | 17→10 | 141→144 | 149→thin | 5 | AFG, BRB |

### The pairs (riskier one should have the higher rank)

| Option | RUS vs FRA | RUS vs MAR | RUS vs BRA | TJK vs USA | CHN vs USA | WSM vs NLD | TON vs NLD | COM vs NLD |
|---|---|---|---|---|---|---|---|---|
| today | 91 vs 101 | 91 vs 121 | 91 vs 134 | 37 vs 38 | 32 vs 38 | 10 vs 17 | 18 vs 17 | 22 vs 17 |
| O1 Reserves not scored for issuers and union members | 91 vs 95 | 91 vs 122 | 91 vs 135 | 39 vs 42 | 40 vs 42 | 11 vs 12 | 20 vs 12 | 25 vs 12 |
| O2 Security not diluted: max(security, average) | 117 vs 92 | 117 vs 120 | 117 vs 148 | 34 vs 61 | 51 vs 61 | 11 vs 15 | 18 vs 15 | 25 vs 15 |
| O3 Values over 5 years old left out of the score | 92 vs 97 | 92 vs 122 | 92 vs 132 | 37 vs 38 | 32 vs 38 | 10 vs 17 | 18 vs 17 | 22 vs 17 |
| O4 FCV countries: debt score no better than the median | 91 vs 102 | 91 vs 119 | 91 vs 133 | 36 vs 38 | 33 vs 38 | 10 vs 17 | 18 vs 17 | 22 vs 17 |
| O5 Trade openness removed | 93 vs 117 | 93 vs 126 | 93 vs 145 | 47 vs 56 | 42 vs 56 | 15 vs 16 | 34 vs 16 | 49 vs 16 |
| O1 + O2 | 118 vs 88 | 118 vs 120 | 118 vs 152 | 36 vs 61 | 57 vs 61 | 13 vs 11 | 21 vs 11 | 25 vs 11 |
| O1 + O2 + O3 + O4 | 118 vs 87 | 118 vs 121 | 118 vs 149 | 36 vs 63 | 57 vs 63 | 13 vs 10 | 21 vs 10 | 26 vs 10 |

### The 10 biggest rank moves per option

- **O1 Reserves not scored for issuers and union members:** Croatia 50→37, Cyprus 43→31, Slovakia 124→112, Estonia 62→51, Latvia 80→69, Slovenia 31→21, Italy 34→43, Austria 47→38, Lithuania 42→34, Finland 63→55.
- **O2 Security not diluted: max(security, average):** Chad 73→111, Nigeria 129→155, Russian Federation 91→117, Cameroon 83→109, Kenya 82→105, United States of America 38→61, Ethiopia 103→125, Egypt 136→157, Ecuador 111→131, China (the People's Republic of) 32→51.
- **O3 Values over 5 years old left out of the score:** Eswatini 128→152, Bhutan 74→90, Democratic Republic of the Congo 123→136, Jamaica 131→119, Egypt 136→126, Myanmar 164→172, Trinidad and Tobago 61→54, Cabo Verde 81→75, Gabon 112→118, Saint Lucia 117→111.
- **O4 FCV countries: debt score no better than the median:** Nigeria 129→138, Niger 119→125, Cameroon 83→89, Haiti 141→147, Equatorial Guinea 90→85, Democratic Republic of the Congo 123→128, Afghanistan 149→153, Mali 106→109, Indonesia 33→31, Maldives 125→123.
- **O5 Trade openness removed:** Saint Vincent and the Grenadines 127→74, Sao Tome and Principe 105→155, Barbados 133→95, Bangladesh 107→144, Comoros 22→49, Gambia (Republic of The) 96→122, Bahamas (The) 95→120, Estonia 62→39, Nepal 71→92, Uzbekistan 57→76. Newly ranked: AND, DMA, GRD, KNA.
- **O1 + O2:** Chad 73→108, Cameroon 83→113, Russian Federation 91→118, Nigeria 129→156, China (the People's Republic of) 32→57, Kenya 82→107, Ethiopia 103→127, United States of America 38→61, Egypt 136→157, Slovakia 124→104.
- **O1 + O2 + O3 + O4:** Chad 73→112, Cameroon 83→117, Russian Federation 91→118, Kenya 82→108, Nigeria 129→155, United States of America 38→63, China (the People's Republic of) 32→57, Ethiopia 103→125, Saint Lucia 117→95, Slovakia 124→103.

## Recommendation

**Build O2 and O4, and O1 if you accept what it does to euro members. Do not build O3 or O5.**

- **O2, security not diluted: yes.** A war or heavy sanctions then always count in full. Russia moves from #91 to #117 and China from #32 to #51, both past the US.
  - *Side effect:* the US also moves, from #38 to #61, because its security sub-score (39) is above its Geopolitical average.
  - *Moves concentrate on countries with recorded conflict:* Chad 73→111, Nigeria 129→155, Cameroon 83→109, Kenya 82→105. That is the intent, but it is a big change for them.
- **O4, FCV debt floor: yes, small and sourced.** Haiti moves from 141 to 147 and Afghanistan from 149 to 153, and the median move is 0. It fixes "low debt = safe" for countries that cannot borrow, using a named list that is updated every year.
- **O1, reserves for issuers and unions: a judgment call.** It follows the IMF framework, but it does not help the US: leaving out its reserve score (73) makes its Fiscal average riskier, so it moves from #38 to #42. It mostly makes euro members safer (the Netherlands 17→12, Croatia 50→37, Cyprus 43→31), so Samoa vs the Netherlands gets *more* lopsided. Build it only if consistency with the IMF framework matters more than the face check.
- **O3, old values out: no.** Afghanistan and Barbados drop below the coverage rule, so the tool loses its data on them. The stale flag (already shown) is the honest treatment; an alternative is to show a "some values are old" warning next to the score.
- **O5, drop trade openness: no.** It is a standard external-vulnerability indicator. Dropping it moves many small economies (median move 5; Comoros 22→49, Bangladesh 107→144) and *makes* Samoa, Tonga and Comoros riskier, not safer. Hubs like the Netherlands barely move (17→16).
- **Not covered by these options:** Haiti's and Afghanistan's missing Geopolitical pillar (dependency data missing, so security doesn't count). Stage 2.3 removed the security-only fallback because it made small states with missing trade data look safe. A fix needs its own rule (for example, security alone when dependency is missing *and* security is above a set level); I'd propose it separately.
- **Samoa, Tonga and Comoros** stay among the safest under every option. The data really does show low debt, no conflict and stable politics. The score measures that, not size or remoteness. I would not add a rule just to move them.

**Waiting for your pick (A4.3).** Each option you choose will go behind a flag in `pipeline/config.py`, with METHODOLOGY, About the score and VALIDATION updated, and a face-check test that reports the pairs without failing the build.
