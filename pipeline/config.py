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

# Countries with less than this share of scored indicators get an "insufficient data" style.
COVERAGE_THRESHOLD = 0.60

# Pillar weights (must sum to 1). The front end exposes them as sliders.
PILLARS = ["economic", "governance", "conflict"]
DEFAULT_WEIGHTS = {"economic": 0.45, "governance": 0.35, "conflict": 0.20}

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
    {"id": "inflation", "label": "Inflation (CPI, annual %)", "unit": "%", "pillar": "economic",
     "direction": "distance_from_target", "source": "worldbank", "code": "FP.CPI.TOTL.ZG",
     "fallback": "PCPIPCH"},
    {"id": "gdp_growth", "label": "Real GDP growth (annual %)", "unit": "%", "pillar": "economic",
     "direction": "higher_better", "source": "worldbank", "code": "NY.GDP.MKTP.KD.ZG",
     "fallback": "NGDP_RPCH"},
    {"id": "gov_debt", "label": "General government gross debt (% of GDP)", "unit": "% of GDP",
     "pillar": "economic", "direction": "higher_worse", "source": "imf", "code": "GGXWDG_NGDP",
     "fallback": None},
    {"id": "current_account", "label": "Current account balance (% of GDP)", "unit": "% of GDP",
     "pillar": "economic", "direction": "higher_better", "source": "worldbank",
     "code": "BN.CAB.XOKA.GD.ZS", "fallback": "BCA_NGDPD"},
    {"id": "reserves_months", "label": "Total reserves (months of imports)", "unit": "months",
     "pillar": "economic", "direction": "higher_better", "source": "worldbank",
     "code": "FI.RES.TOTL.MO", "fallback": None},
    {"id": "wgi_political_stability", "label": "Political Stability & Absence of Violence",
     "unit": "index (-2.5 to 2.5)", "pillar": "governance", "direction": "higher_better",
     "source": "wgi", "code": "GOV_WGI_PV.EST", "fallback": None},
    {"id": "wgi_rule_of_law", "label": "Rule of Law", "unit": "index (-2.5 to 2.5)",
     "pillar": "governance", "direction": "higher_better", "source": "wgi",
     "code": "GOV_WGI_RL.EST", "fallback": None},
    {"id": "wgi_control_of_corruption", "label": "Control of Corruption",
     "unit": "index (-2.5 to 2.5)", "pillar": "governance", "direction": "higher_better",
     "source": "wgi", "code": "GOV_WGI_CC.EST", "fallback": None},
    {"id": "wgi_government_effectiveness", "label": "Government Effectiveness",
     "unit": "index (-2.5 to 2.5)", "pillar": "governance", "direction": "higher_better",
     "source": "wgi", "code": "GOV_WGI_GE.EST", "fallback": None},
    # Conflict & sanctions pillar: computed in pipeline/transform/conflict.py ("derived").
    # Every UN member gets a value: the sources are complete for what they cover, so absence = 0.
    {"id": "conflict_fatalities", "label": "Organized-violence fatalities (UCDP, latest year)",
     "unit": "fatalities", "pillar": "conflict", "direction": "higher_worse", "source": "derived",
     "code": "UCDP GED best", "fallback": None, "always_available": True},
    {"id": "sanctions_senders", "label": "Sanctions regimes concerning the country (no. of senders: UN, EU, US, UK)",
     "unit": "count", "pillar": "conflict", "direction": "higher_worse", "source": "derived",
     "code": "sanctions", "fallback": None, "always_available": True},
    {"id": "arms_embargo_senders", "label": "Arms embargoes (no. of senders: UN, EU)", "unit": "count",
     "pillar": "conflict", "direction": "higher_worse", "source": "derived", "code": "embargoes",
     "fallback": None, "always_available": True},
]

# Shown for context only; never part of the score.
# Trade disputes are context, not scored: WTO case counts mostly measure how litigious large
# trading economies are (US, EU, China, India), not sovereign risk (see METHODOLOGY.md).
CONTEXT_INDICATORS = [
    {"id": "trade_disputes", "label": "Active WTO disputes since 2018 (either side, incl. via EU)",
     "unit": "count", "source": "derived", "code": "wto"},
    {"id": "unemployment", "label": "Unemployment (% of labor force, ILO modeled)", "unit": "%",
     "source": "worldbank", "code": "SL.UEM.TOTL.ZS"},
    {"id": "population", "label": "Population", "unit": "people", "source": "worldbank",
     "code": "SP.POP.TOTL"},
    {"id": "gdp_usd", "label": "GDP (current US$)", "unit": "US$", "source": "worldbank",
     "code": "NY.GDP.MKTP.CD"},
    {"id": "pop_density", "label": "Population density (people per km² of land)", "unit": "per km²",
     "source": "worldbank", "code": "EN.POP.DNST"},
    {"id": "gdp_per_capita", "label": "GDP per capita (current US$)", "unit": "US$", "source": "worldbank",
     "code": "NY.GDP.PCAP.CD"},
    {"id": "life_expectancy", "label": "Life expectancy at birth (years)", "unit": "years", "source": "worldbank",
     "code": "SP.DYN.LE00.IN"},
    {"id": "urban_population", "label": "Urban population (% of total)", "unit": "%", "source": "worldbank",
     "code": "SP.URB.TOTL.IN.ZS"},
    {"id": "area_km2", "label": "Surface area (km²)", "unit": "km²", "source": "worldbank", "code": "AG.SRF.TOTL.K2"},
]

# Short labels for the compact Overview grid.
SHORT_LABELS = {
    "trade_disputes": "WTO disputes", "unemployment": "Unemployment", "population": "Population",
    "gdp_usd": "GDP", "pop_density": "Density", "gdp_per_capita": "GDP per capita",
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
        "scale": "deaths in the latest UCDP year · higher = more risk",
        "measures": "Deaths from organized violence (state-based, non-state, one-sided) recorded by UCDP, best estimate.",
        "why": "Armed violence destroys capital, displaces people and disrupts the state. The score uses its rank, so scale differences do not dominate.",
    },
    "sanctions_senders": {
        "scale": "count, 0–4 (UN, EU, US, UK) · higher = more risk",
        "measures": "How many of the four tracked authorities run a sanctions regime concerning the country.",
        "why": "Sanctions restrict trade and finance and signal geopolitical isolation. Counted by sender, not by severity.",
    },
    "arms_embargo_senders": {
        "scale": "count, 0–2 (UN, EU) · higher = more risk",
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
                       "why": "Context for living standards; not part of the score."},
    "life_expectancy": {"scale": "years · context only",
                        "measures": "Years a newborn would live if current mortality patterns stayed the same.",
                        "why": "Context for health and development; not part of the score."},
    "urban_population": {"scale": "% of total population · context only",
                         "measures": "Share of people living in urban areas, as defined by national statistical offices.",
                         "why": "Context; not part of the score. National definitions of 'urban' differ."},
    "area_km2": {"scale": "km², land and inland water · context only",
                 "measures": "Total surface area of the country, including inland water bodies.",
                 "why": "Context; not part of the score."},
    "gdp_usd": {"scale": "current US$ · context only", "measures": "Gross domestic product at market exchange rates.",
                "why": "Context for the size of the economy; not part of the score."},
}
for _id in ("wgi_political_stability", "wgi_rule_of_law", "wgi_control_of_corruption",
            "wgi_government_effectiveness"):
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
for _id in ("wgi_political_stability", "wgi_rule_of_law", "wgi_control_of_corruption",
            "wgi_government_effectiveness"):
    BENCHMARKS[_id] = [{"value": 0.0, "label": "world average (0)", "source": WGI_SOURCE, "source_url": WGI_URL}]

for _ind in SCORED_INDICATORS + CONTEXT_INDICATORS:
    _ind["help"] = INDICATOR_HELP[_ind["id"]]
    if _ind["id"] in SHORT_LABELS:
        _ind["short"] = SHORT_LABELS[_ind["id"]]
    _ind["benchmarks"] = BENCHMARKS.get(_ind["id"], [])

WB_COUNTRY_API = "https://api.worldbank.org/v2/country"
WB_REGION_SOURCE = "World Bank country classification (regions)"
WB_REGION_URL = "https://datahelpdesk.worldbank.org/knowledgebase/articles/906519-world-bank-country-and-lending-groups"
