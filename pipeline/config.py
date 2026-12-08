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

# History window for trend lines (inclusive). Latest value = most recent non-null year.
HISTORY_START = 2015
HISTORY_END = 2025  # last complete year; later IMF years are projections and are excluded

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
]
