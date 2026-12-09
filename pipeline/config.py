"""Single place for indicator definitions, pillars, weights and paths.

Everything the score depends on is declared here so METHODOLOGY.md, the
pipeline and the front end (via meta.json) describe the same thing.
"""

from __future__ import annotations

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
CURATED_DIR = REPO_ROOT / "data" / "curated"
RAW_DIR = REPO_ROOT / "data" / "raw"
OUTPUT_DIR = REPO_ROOT / "web" / "public" / "data"

# History window for trend lines (inclusive): 20 years, no interpolation of gaps.
HISTORY_START = 2005
HISTORY_END = 2025  # last complete year; later IMF years are projections and are excluded
# The latest value (the one that is scored) must fall in this window. It is kept at 2015 so
# that extending the trend history to 2005 does not change which values enter the score.
LATEST_START = 2015

# A series is "stale" when its latest value is more than this many years older than the run year.
STALE_AFTER_YEARS = 2

# Countries need at least this share of the data-limited scored indicators to be ranked and
# colored (fix pass: raised from 0.60 and made an exclusion rule, alongside the 3-of-4-pillars rule).
COVERAGE_THRESHOLD = 0.80
# A country needs at least this many of the 4 pillars for an overall score ("insufficient data" otherwise).
MIN_PILLARS = 3
# A pillar (A–C) needs at least this share of its indicators to get a score.
PILLAR_MIN_SHARE = 0.5

# Four pillars, equal default weights; the front end exposes them as sliders (+ "Solo").
PILLARS = ["economic", "fiscal", "governance", "geopolitical"]
PILLAR_LABELS = {"economic": "Economic", "fiscal": "Fiscal & external", "governance": "Governance",
                 "geopolitical": "Geopolitical exposure"}
DEFAULT_WEIGHTS = {"economic": 0.25, "fiscal": 0.25, "governance": 0.25, "geopolitical": 0.25}
SUBSCORES = {"security": "Security & sanctions", "dependency": "Trade & external dependency"}
# Security components are on an absolute 0–100 scale (so zero risk maps to 0, not a tie midpoint):
#  log-scaled fatalities relative to the worst case; neighbour spillover capped at half of that;
#  sanctions / embargo severity points.
SPILLOVER_CAP = 50.0
SANCTION_POINTS = {"UN": 2, "EU": 1, "USA": 1, "GBR": 1}   # max 5: the UN binds all member states
EMBARGO_POINTS = {"UN": 2, "EU": 1}                       # max 3

# Inflation is scored as distance from this "healthy" rate (deflation is also a risk).
INFLATION_TARGET = 2.5

WB_SOURCE = "World Bank, World Development Indicators"
WB_URL = "https://data.worldbank.org/indicator/{code}"
WGI_SOURCE = "World Bank, Worldwide Governance Indicators"
WGI_URL = "https://www.worldbank.org/en/publication/worldwide-governance-indicators"
IMF_SOURCE = "IMF, World Economic Outlook"
IMF_URL = "https://data.imf.org/en/datasets/IMF.RES:WEO"

# direction: "higher_worse" keeps the value, "higher_better" flips it,
#            "distance_from_target" scores |value - INFLATION_TARGET|.
# fallback: an IMF WEO series used only when the World Bank has no value for a country.
SCORED_INDICATORS = [
    # ---- A. Economic ----
    {"id": "gdp_growth", "label": "Real GDP growth (annual %)", "unit": "%", "pillar": "economic",
     "direction": "higher_better", "source": "worldbank", "code": "NY.GDP.MKTP.KD.ZG",
     "fallback": "NGDP_RPCH"},
    {"id": "inflation", "label": "Inflation (CPI, annual %)", "unit": "%", "pillar": "economic",
     "direction": "distance_from_target", "source": "worldbank", "code": "FP.CPI.TOTL.ZG",
     "fallback": "PCPIPCH"},
    {"id": "unemployment", "label": "Unemployment (% of labor force, ILO modeled)", "unit": "%",
     "pillar": "economic", "direction": "higher_worse", "source": "worldbank", "code": "SL.UEM.TOTL.ZS",
     "fallback": None},
    # ---- B. Fiscal & external solvency ----
    # Stage 2.1: published UNDP HDI (latest year, never recomputed) and GDP growth volatility
    # (sample standard deviation of annual real growth over the last 10 complete years, >= 8 years needed).
    {"id": "hdi", "label": "Human Development Index (UNDP, 0–1)", "unit": "index (0-1)", "pillar": "economic",
     "direction": "higher_better", "source": "undp", "code": "HDR26 hdi", "fallback": None},
    {"id": "gdp_volatility", "label": "GDP growth volatility (std. dev. of real growth, 10 years)", "unit": "pp",
     "pillar": "economic", "direction": "higher_worse", "source": "derived_volatility",
     "code": "std(NY.GDP.MKTP.KD.ZG)", "fallback": None},
    {"id": "gov_debt", "label": "General government gross debt (% of GDP)", "unit": "% of GDP",
     "pillar": "fiscal", "direction": "higher_worse", "source": "imf", "code": "GGXWDG_NGDP",
     "fallback": None},
    {"id": "primary_balance", "label": "Primary balance (% of GDP)", "unit": "% of GDP", "pillar": "fiscal",
     "direction": "higher_better", "source": "imf", "code": "GGXONLB_NGDP", "fallback": None},
    {"id": "interest_revenue", "label": "Interest payments (% of revenue)", "unit": "%", "pillar": "fiscal",
     "direction": "higher_worse", "source": "worldbank", "code": "GC.XPN.INTP.RV.ZS", "fallback": None},
    {"id": "current_account", "label": "Current account balance (% of GDP)", "unit": "% of GDP",
     "pillar": "fiscal", "direction": "higher_better", "source": "worldbank",
     "code": "BN.CAB.XOKA.GD.ZS", "fallback": "BCA_NGDPD"},
    {"id": "reserves_months", "label": "Total reserves (months of imports)", "unit": "months",
     "pillar": "fiscal", "direction": "higher_better", "source": "worldbank",
     "code": "FI.RES.TOTL.MO", "fallback": None},
    # ---- C. Governance: all six WGI estimates ----
    {"id": "wgi_voice_accountability", "label": "Voice & Accountability", "unit": "index (-2.5 to 2.5)",
     "pillar": "governance", "direction": "higher_better", "source": "wgi", "code": "GOV_WGI_VA.EST", "fallback": None},
    {"id": "wgi_political_stability", "label": "Political Stability & Absence of Violence",
     "unit": "index (-2.5 to 2.5)", "pillar": "governance", "direction": "higher_better",
     "source": "wgi", "code": "GOV_WGI_PV.EST", "fallback": None},
    {"id": "wgi_government_effectiveness", "label": "Government Effectiveness",
     "unit": "index (-2.5 to 2.5)", "pillar": "governance", "direction": "higher_better",
     "source": "wgi", "code": "GOV_WGI_GE.EST", "fallback": None},
    {"id": "wgi_regulatory_quality", "label": "Regulatory Quality", "unit": "index (-2.5 to 2.5)",
     "pillar": "governance", "direction": "higher_better", "source": "wgi", "code": "GOV_WGI_RQ.EST", "fallback": None},
    {"id": "wgi_rule_of_law", "label": "Rule of Law", "unit": "index (-2.5 to 2.5)",
     "pillar": "governance", "direction": "higher_better", "source": "wgi",
     "code": "GOV_WGI_RL.EST", "fallback": None},
    {"id": "wgi_control_of_corruption", "label": "Control of Corruption",
     "unit": "index (-2.5 to 2.5)", "pillar": "governance", "direction": "higher_better",
     "source": "wgi", "code": "GOV_WGI_CC.EST", "fallback": None},
    # ---- D. Geopolitical exposure: security & sanctions (absolute 0–100, HIGHEST counts) ----
    {"id": "conflict_fatalities", "label": "Organized-violence fatalities (UCDP, latest year)",
     "unit": "fatalities", "pillar": "geopolitical", "subscore": "security", "method": "log_scaled",
     "direction": "higher_worse", "source": "derived", "code": "UCDP GED best", "fallback": None,
     "always_available": True},
    {"id": "neighbor_fatalities", "label": "Conflict in land neighbours (UCDP fatalities, latest year)",
     "unit": "fatalities", "pillar": "geopolitical", "subscore": "security", "method": "log_scaled_spillover",
     "direction": "higher_worse", "source": "derived", "code": "UCDP GED best × Natural Earth borders",
     "fallback": None, "always_available": True},
    {"id": "sanctions_senders", "label": "Sanctions received (severity points: UN 2, EU/US/UK 1 each)",
     "unit": "points", "pillar": "geopolitical", "subscore": "security", "method": "points", "max_points": 5,
     "direction": "higher_worse", "source": "derived", "code": "sanctions", "fallback": None,
     "always_available": True},
    {"id": "arms_embargo_senders", "label": "Arms embargoes (severity points: UN 2, EU 1)", "unit": "points",
     "pillar": "geopolitical", "subscore": "security", "method": "points", "max_points": 3,
     "direction": "higher_worse", "source": "derived", "code": "embargoes", "fallback": None,
     "always_available": True},
    # ---- D. Geopolitical exposure: trade & external dependency (percentiles, AVERAGE) ----
    {"id": "energy_imports", "label": "Energy imports, net (% of energy use)", "unit": "%", "pillar": "geopolitical",
     "subscore": "dependency", "direction": "higher_worse", "source": "worldbank", "code": "EG.IMP.CONS.ZS",
     "fallback": None},
    {"id": "trade_openness", "label": "Trade openness (exports + imports, % of GDP)", "unit": "%", "pillar": "geopolitical",
     "subscore": "dependency", "direction": "higher_worse", "source": "worldbank", "code": "NE.TRD.GNFS.ZS",
     "fallback": None},
    {"id": "partner_concentration", "label": "Top export partner (% of exports)", "unit": "%", "pillar": "geopolitical",
     "subscore": "dependency", "direction": "higher_worse", "source": "comtrade", "code": "UN Comtrade X, TOTAL",
     "fallback": None},
]

# Shown for context only; never part of the score.
# Trade disputes are context, not scored: WTO case counts mostly measure how litigious large
# trading economies are (US, EU, China, India), not sovereign risk (see METHODOLOGY.md).
CONTEXT_INDICATORS = [
    {"id": "trade_disputes", "label": "Active WTO disputes since 2018 (either side, incl. via EU)",
     "unit": "count", "source": "derived", "code": "wto"},
    {"id": "population", "label": "Population", "unit": "people", "source": "worldbank",
     "code": "SP.POP.TOTL"},
    {"id": "gdp_usd", "label": "GDP (current US$)", "unit": "US$", "source": "worldbank",
     "code": "NY.GDP.MKTP.CD"},
    {"id": "pop_density", "label": "Population density (people per km² of land)", "unit": "per km²",
     "source": "worldbank", "code": "EN.POP.DNST"},
    {"id": "life_expectancy", "label": "Life expectancy at birth (years)", "unit": "years", "source": "worldbank",
     "code": "SP.DYN.LE00.IN"},
    {"id": "urban_population", "label": "Urban population (% of total)", "unit": "%", "source": "worldbank",
     "code": "SP.URB.TOTL.IN.ZS"},
    {"id": "area_km2", "label": "Surface area (km²)", "unit": "km²", "source": "worldbank", "code": "AG.SRF.TOTL.K2"},
    {"id": "gdp_per_capita", "label": "GDP per capita (current US$)", "unit": "US$", "source": "worldbank",
     "code": "NY.GDP.PCAP.CD"},
    # Formerly in the dependency sub-score; kept as context (final iteration: dependency = openness,
    # partner concentration, energy imports).
    {"id": "food_imports", "label": "Food imports (% of merchandise imports)", "unit": "%", "source": "worldbank",
     "code": "TM.VAL.FOOD.ZS.UN", "group": "trade"},
    {"id": "export_concentration", "label": "Export concentration (UNCTAD Herfindahl index, 0–1)", "unit": "index (0-1)",
     "source": "unctad", "code": "US.ConcentDiversIndices", "group": "trade"},
    # Economic profile (Overview, collapsed; context only)
    {"id": "agri_share", "label": "Agriculture, value added (% of GDP)", "unit": "%", "source": "worldbank", "code": "NV.AGR.TOTL.ZS", "group": "profile"},
    {"id": "industry_share", "label": "Industry incl. construction, value added (% of GDP)", "unit": "%", "source": "worldbank", "code": "NV.IND.TOTL.ZS", "group": "profile"},
    {"id": "services_share", "label": "Services, value added (% of GDP)", "unit": "%", "source": "worldbank", "code": "NV.SRV.TOTL.ZS", "group": "profile"},
    {"id": "rent_oil", "label": "Oil rents (% of GDP)", "unit": "%", "source": "worldbank", "code": "NY.GDP.PETR.RT.ZS", "group": "profile"},
    {"id": "rent_gas", "label": "Natural gas rents (% of GDP)", "unit": "%", "source": "worldbank", "code": "NY.GDP.NGAS.RT.ZS", "group": "profile"},
    {"id": "rent_coal", "label": "Coal rents (% of GDP)", "unit": "%", "source": "worldbank", "code": "NY.GDP.COAL.RT.ZS", "group": "profile"},
    {"id": "rent_minerals", "label": "Mineral rents (% of GDP)", "unit": "%", "source": "worldbank", "code": "NY.GDP.MINR.RT.ZS", "group": "profile"},
    {"id": "rent_forest", "label": "Forest rents (% of GDP)", "unit": "%", "source": "worldbank", "code": "NY.GDP.FRST.RT.ZS", "group": "profile"},
    # SIPRI data via the World Bank: SIPRI fair use = non-commercial and < 10% of a data set, so only
    # the latest year is shipped (no history) with SIPRI's credit line.
    {"id": "mil_gdp", "label": "Military expenditure (% of GDP)", "unit": "%", "source": "worldbank", "code": "MS.MIL.XPND.GD.ZS",
     "group": "profile", "history": False, "license": "SIPRI terms and conditions (fair use: non-commercial, < 10% of the data set)"},
    {"id": "mil_usd", "label": "Military expenditure (current US$)", "unit": "US$", "source": "worldbank", "code": "MS.MIL.XPND.CD",
     "group": "profile", "history": False, "license": "SIPRI terms and conditions (fair use: non-commercial, < 10% of the data set)"},
    {"id": "fx_rate", "label": "Official exchange rate (local currency per US$, period average)", "unit": "per US$",
     "source": "worldbank", "code": "PA.NUS.FCRF", "group": "profile"},
]

# Stage 2.2: World Bank International Debt Statistics (low- and middle-income countries only).
# Scored in the fiscal pillar when present ("optional": they never count toward the pillar's
# 3-of-5 core rule or toward coverage, so a high-income country is not penalised for not reporting).
# Set EXTERNAL_DEBT_SCORED = False to keep them as context only (see the income-group bias check).
EXTERNAL_DEBT_SCORED = True
EXTERNAL_DEBT_INDICATORS = [
    {"id": "external_debt_gni", "label": "External debt stocks (% of GNI)", "unit": "%", "source": "worldbank",
     "code": "DT.DOD.DECT.GN.ZS", "direction": "higher_worse"},
    {"id": "short_term_debt_reserves", "label": "Short-term external debt (% of reserves)", "unit": "%",
     "source": "worldbank", "code": "DT.DOD.DSTC.IR.ZS", "direction": "higher_worse"},
    {"id": "debt_service_exports", "label": "External debt service (% of exports)", "unit": "%", "source": "worldbank",
     "code": "DT.TDS.DECT.EX.ZS", "direction": "higher_worse"},
]
if EXTERNAL_DEBT_SCORED:
    SCORED_INDICATORS += [dict(d, pillar="fiscal", optional=True, fallback=None) for d in EXTERNAL_DEBT_INDICATORS]
else:
    CONTEXT_INDICATORS += [dict(d, group="solvency") for d in EXTERNAL_DEBT_INDICATORS]

# Short labels for the compact Overview grid.
SHORT_LABELS = {
    "trade_disputes": "WTO disputes", "unemployment": "Unemployment", "population": "Population",
    "gdp_usd": "GDP", "pop_density": "Density", "gdp_per_capita": "GDP per capita",
    "food_imports": "Food imports", "export_concentration": "Export conc.",
    "external_debt_gni": "External debt", "short_term_debt_reserves": "ST debt / reserves",
    "debt_service_exports": "Debt service",
    "agri_share": "Agriculture", "industry_share": "Industry", "services_share": "Services",
    "rent_oil": "Oil", "rent_gas": "Gas", "rent_coal": "Coal", "rent_minerals": "Minerals", "rent_forest": "Forest",
    "mil_gdp": "Military, % GDP", "mil_usd": "Military, US$", "fx_rate": "1 USD =",
    "life_expectancy": "Life expectancy", "urban_population": "Urban population", "area_km2": "Area",
}

# ---------------------------------------------------------------------------
# Plain-language help shown in the country panel (scale label + ⓘ tooltip) and
# reference lines for the trend charts. Benchmarks are conventions, cited, and never
# used in the score (the score is percentile-based).
# ---------------------------------------------------------------------------
WGI_SCALE = "−2.5 (worst) to +2.5 (best) · world average 0"
WGI_NOTE = ("WGI estimates come with margins of error (± shown), so small differences between "
            "countries are not statistically meaningful.")

INDICATOR_HELP = {
    "hdi": {
        "scale": "0 to 1 · higher = less risk",
        "measures": "UNDP's Human Development Index: the geometric mean of a health index (life expectancy), an education index (expected and mean years of schooling) and a standard-of-living index (log GNI per capita, PPP). Published value, not recomputed.",
        "why": "Health, education and income are the base an economy recovers from: low human development leaves less capacity to absorb shocks. The geometric mean means a weak dimension can't be fully offset by a strong one; the income term is logged because an extra dollar matters less at higher incomes.",
        "note": "Higher HDI is lower risk, so the score uses the flipped percentile (100 − percentile).",
    },
    "gdp_volatility": {
        "scale": "percentage points (std. dev.) · higher = more risk",
        "measures": "The sample standard deviation of annual real GDP growth over the last 10 complete years (2020 included), from the same World Bank series as GDP growth. At least 8 of the 10 years must have a value; missing years are not filled in.",
        "why": "An economy whose growth swings widely is harder to plan around and to borrow against: revenues, jobs and debt ratios swing with it. The standard deviation measures the typical size of a year's departure from the 10-year average; 2020 is kept because how hard an economy is hit by a shock is part of what this measures.",
    },
    "inflation": {
        "scale": "% per year · both high inflation and deflation add risk",
        "measures": "Annual change in consumer prices (CPI).",
        "why": "High or volatile inflation erodes incomes and savings and often signals weak monetary policy; deflation can signal a depressed economy. The score uses the distance from 2.5%.",
    },
    "gdp_growth": {
        "scale": "% per year · higher = less risk",
        "measures": "Annual change in real (inflation-adjusted) GDP.",
        "why": "Weak or negative growth makes debts harder to service and raises unemployment and social stress.",
    },
    "gov_debt": {
        "scale": "% of GDP · higher = more risk",
        "measures": "Gross debt of all levels of government, as a share of the economy.",
        "why": "High public debt limits room to respond to shocks and raises the risk of a debt crisis.",
    },
    "current_account": {
        "scale": "% of GDP · surplus (+) = less risk, deficit (−) = more",
        "measures": "Exports minus imports of goods and services, plus net income and transfers from abroad.",
        "why": "Large deficits must be financed by foreign capital, which can stop suddenly and force a painful adjustment.",
    },
    "reserves_months": {
        "scale": "months of imports · higher = less risk",
        "measures": "Foreign-exchange reserves and gold, expressed as months of imports they could pay for.",
        "why": "Reserves are a buffer against capital outflows and currency crises.",
    },
    "wgi_voice_accountability": {
        "scale": WGI_SCALE,
        "measures": "Perceptions of citizens' ability to participate in selecting their government, and of freedom of expression, association and the media.",
        "why": "Accountability constrains abrupt policy shifts and abuse of power.",
    },
    "wgi_regulatory_quality": {
        "scale": WGI_SCALE,
        "measures": "Perceptions of the government's ability to make and enforce sound policies that permit and promote private-sector development.",
        "why": "Poor regulation raises the cost and uncertainty of doing business and investing.",
    },
    "primary_balance": {
        "scale": "% of GDP · surplus (+) = less risk, deficit (−) = more",
        "measures": "Government revenue minus spending, excluding interest payments (IMF WEO, primary net lending/borrowing).",
        "why": "A persistent primary deficit means debt keeps rising even before interest is paid.",
    },
    "interest_revenue": {
        "scale": "% of government revenue · higher = more risk",
        "measures": "Interest payments on government debt as a share of government revenue.",
        "why": "When interest eats a large share of revenue, little room is left for other spending or for shocks.",
    },
    "neighbor_fatalities": {
        "scale": "deaths in countries sharing a land border · higher = more risk",
        "measures": "Total UCDP organized-violence fatalities in the latest year in all countries that share a land border (Natural Earth 1:50m borders).",
        "why": "Wars spill over: refugees, trade disruption, cross-border attacks. Counted at most half as heavily as a war at home.",
    },
    "energy_imports": {
        "scale": "% of energy use · higher = more dependent; negative = net exporter",
        "measures": "Energy imports net of exports, as a share of energy use.",
        "why": "Countries that import most of their energy are exposed to supply cut-offs and price shocks.",
    },
    "food_imports": {
        "scale": "% of merchandise imports · higher = more dependent",
        "measures": "Food (SITC 0, 1, 22, 4) as a share of merchandise imports.",
        "why": "A high food-import share exposes a country to food-price spikes and trade disruptions.",
    },
    "export_concentration": {
        "scale": "0 (fully diversified) to 1 (a single product) · higher = more risk",
        "measures": "UNCTAD Herfindahl-Hirschmann index of export concentration across products.",
        "why": "A narrow export base (e.g. one commodity) makes income and foreign currency volatile.",
    },
    "trade_openness": {
        "scale": "% of GDP · higher = more exposed to external shocks",
        "measures": "Exports plus imports of goods and services, as a share of GDP.",
        "why": "A very open economy is more exposed to swings in world demand, prices and trade policy.",
    },
    "partner_concentration": {
        "scale": "% of exports going to the largest partner · higher = more risk",
        "measures": "Share of the country's goods exports bought by its single largest partner (UN Comtrade, latest available year).",
        "why": "Reliance on one buyer exposes a country to that partner's demand, policy or political leverage.",
    },
    "external_debt_gni": {
        "scale": "% of GNI · low- and middle-income countries only · context, not scored",
        "measures": "Total external debt owed to non-residents, as a share of gross national income.",
        "why": "Ranked only among reporting (low/middle-income) countries; high-income countries are not in this dataset.",
    },
    "short_term_debt_reserves": {
        "scale": "% of total reserves · low- and middle-income countries only · context, not scored",
        "measures": "External debt due within a year, as a share of foreign-exchange reserves.",
        "why": "Above 100% means reserves would not cover a year of maturing short-term debt (rollover risk).",
    },
    "debt_service_exports": {
        "scale": "% of exports of goods, services and primary income · low/middle-income only · context, not scored",
        "measures": "Principal and interest paid on external debt, as a share of export earnings.",
        "why": "Shows how much foreign-currency income is absorbed by debt payments.",
    },
    "wgi_political_stability": {
        "scale": WGI_SCALE,
        "measures": "Perceptions of the likelihood of political instability and politically motivated violence, including terrorism.",
        "why": "Instability can disrupt policy, payments and the economy.",
    },
    "wgi_rule_of_law": {
        "scale": WGI_SCALE,
        "measures": "Perceptions of confidence in and abiding by the rules of society: contract enforcement, property rights, police and courts.",
        "why": "Weak rule of law raises the risk that contracts and creditor rights are not honored.",
    },
    "wgi_control_of_corruption": {
        "scale": WGI_SCALE,
        "measures": "Perceptions of the extent to which public power is exercised for private gain.",
        "why": "Corruption diverts public resources and weakens institutions.",
    },
    "wgi_government_effectiveness": {
        "scale": WGI_SCALE,
        "measures": "Perceptions of the quality of public services, the civil service and policy implementation.",
        "why": "Effective governments are better at managing crises and carrying out reforms.",
    },
    "conflict_fatalities": {
        "scale": "deaths in the latest UCDP year · higher = more risk (log scale; 0 deaths = 0)",
        "measures": "Deaths from organized violence (state-based, non-state, one-sided) recorded by UCDP, best estimate.",
        "why": "Armed violence destroys capital, displaces people and disrupts the state. The score uses its rank, so scale differences do not dominate.",
    },
    "sanctions_senders": {
        "scale": "severity points 0–5 (UN 2; EU, US, UK 1 each) · higher = more risk",
        "measures": "Sanctions regimes concerning the country, by sender. A UN Security Council regime counts double because it binds every UN member.",
        "why": "Sanctions restrict trade and finance and signal geopolitical isolation.",
    },
    "arms_embargo_senders": {
        "scale": "severity points 0–3 (UN 2, EU 1) · higher = more risk",
        "measures": "How many of the UN and the EU have an arms embargo concerning the country.",
        "why": "Arms embargoes are usually imposed in response to conflict or serious human-rights concerns.",
    },
    "trade_disputes": {
        "scale": "count of active WTO cases since 2018 · context only",
        "measures": "Active WTO disputes where the country is complainant or respondent (including via the EU).",
        "why": "Shown for context; not scored, because case counts mostly reflect how litigious large traders are.",
    },
    "unemployment": {
        "scale": "% of labor force · context only",
        "measures": "Share of the labor force without work but seeking it (ILO modeled estimate).",
        "why": "Context for social and economic conditions; not part of the score.",
    },
    "population": {"scale": "people · context only", "measures": "Total resident population.",
                   "why": "Context; not part of the score."},
    "pop_density": {"scale": "people per km² of land area · context only",
                    "measures": "Population divided by land area (excludes inland water).",
                    "why": "Context; not part of the score. Regional densities appear in the focus view only where an official statistics office publishes them (US, Canada)."},
    "gdp_per_capita": {"scale": "current US$ per person · context only",
                       "measures": "GDP divided by mid-year population, at market exchange rates.",
                       "why": "Context for living standards; not part of the score (the score measures vulnerability, not wealth)."},
    "life_expectancy": {"scale": "years · context only",
                        "measures": "Years a newborn would live if current mortality patterns stayed the same.",
                        "why": "Context for health and development; not part of the score."},
    "urban_population": {"scale": "% of total population · context only",
                         "measures": "Share of people living in urban areas, as defined by national statistical offices.",
                         "why": "Context; not part of the score. National definitions of 'urban' differ."},
    "area_km2": {"scale": "km², land and inland water · context only",
                 "measures": "Total surface area of the country, including inland water bodies.",
                 "why": "Context; not part of the score."},
    "agri_share": {"scale": "% of GDP · context only", "measures": "Value added by agriculture, forestry and fishing.", "why": "Shows the structure of the economy; not part of the score."},
    "industry_share": {"scale": "% of GDP · context only", "measures": "Value added by industry, including mining, manufacturing, construction, electricity, water and gas.", "why": "Structure of the economy; not part of the score."},
    "services_share": {"scale": "% of GDP · context only", "measures": "Value added by services.", "why": "Structure of the economy; not part of the score."},
    "rent_oil": {"scale": "% of GDP · context only", "measures": "Value of crude oil production minus its cost.", "why": "Resource dependence; the World Bank series ends in 2021."},
    "rent_gas": {"scale": "% of GDP · context only", "measures": "Value of natural gas production minus its cost.", "why": "Resource dependence; the series ends in 2021."},
    "rent_coal": {"scale": "% of GDP · context only", "measures": "Value of coal production minus its cost.", "why": "Resource dependence; the series ends in 2021."},
    "rent_minerals": {"scale": "% of GDP · context only", "measures": "Value of production of tin, gold, lead, zinc, iron, copper, nickel, silver, bauxite and phosphate minus cost.", "why": "Resource dependence; the series ends in 2021."},
    "rent_forest": {"scale": "% of GDP · context only", "measures": "Roundwood harvest value minus its cost.", "why": "Resource dependence; the series ends in 2021."},
    "mil_gdp": {"scale": "% of GDP · context only, NOT scored", "measures": "Military expenditure (SIPRI definition) as a share of GDP.", "why": "Context only. Information from the Stockholm International Peace Research Institute (SIPRI), https://www.sipri.org/databases/milex."},
    "mil_usd": {"scale": "current US$ · context only, NOT scored", "measures": "Military expenditure in current US dollars.", "why": "Context only. Information from SIPRI, https://www.sipri.org/databases/milex."},
    "fx_rate": {"scale": "local currency units per US$ · context only", "measures": "Official exchange rate, annual average, as reported by national authorities.", "why": "Shows currency stability over time; value per unit is not strength. Not part of the score."},
    "gdp_usd": {"scale": "current US$ · context only", "measures": "Gross domestic product at market exchange rates.",
                "why": "Context for the size of the economy; not part of the score."},
}
WGI_IDS = ("wgi_voice_accountability", "wgi_political_stability", "wgi_government_effectiveness",
           "wgi_regulatory_quality", "wgi_rule_of_law", "wgi_control_of_corruption")
for _id in WGI_IDS:
    INDICATOR_HELP[_id]["note"] = WGI_NOTE

# Reference lines for the trend charts (conventions, not targets of this tool).
BENCHMARKS = {
    "inflation": [{"value": 2.0, "label": "2% target (ECB, Fed)",
                   "source": "ECB monetary policy strategy; US Federal Reserve FAQ",
                   "source_url": "https://www.ecb.europa.eu/mopo/strategy/html/index.en.html"}],
    "gov_debt": [{"value": 60.0, "label": "60% Maastricht reference",
                  "source": "EU Treaty, Protocol 12 (ECB convergence criteria)",
                  "source_url": "https://www.ecb.europa.eu/ecb/orga/escb/html/convergence-criteria.en.html"}],
    "reserves_months": [{"value": 3.0, "label": "3 months (rule of thumb)",
                         "source": "IMF Survey, 'Assessing the Need for Foreign Currency Reserves' (2011)",
                         "source_url": "https://www.imf.org/en/news/articles/2015/09/28/04/53/sopol040711b"}],
    "current_account": [
        {"value": -4.0, "label": "−4% EU MIP threshold",
         "source": "European Commission, Macroeconomic Imbalance Procedure scoreboard (3-year average)",
         "source_url": "https://economy-finance.ec.europa.eu/economic-and-fiscal-governance/macroeconomic-imbalance-procedure/scoreboard_en"},
        {"value": 6.0, "label": "+6% EU MIP threshold",
         "source": "European Commission, Macroeconomic Imbalance Procedure scoreboard (3-year average)",
         "source_url": "https://economy-finance.ec.europa.eu/economic-and-fiscal-governance/macroeconomic-imbalance-procedure/scoreboard_en"}],
}
for _id in WGI_IDS:
    BENCHMARKS[_id] = [{"value": 0.0, "label": "world average (0)", "source": WGI_SOURCE, "source_url": WGI_URL}]

for _ind in SCORED_INDICATORS + CONTEXT_INDICATORS:
    _ind["help"] = INDICATOR_HELP[_ind["id"]]
    if _ind["id"] in SHORT_LABELS:
        _ind["short"] = SHORT_LABELS[_ind["id"]]
    _ind["benchmarks"] = BENCHMARKS.get(_ind["id"], [])

WB_COUNTRY_API = "https://api.worldbank.org/v2/country"
WB_REGION_SOURCE = "World Bank country classification (regions)"
WB_REGION_URL = "https://datahelpdesk.worldbank.org/knowledgebase/articles/906519-world-bank-country-and-lending-groups"
