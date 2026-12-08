"""Worldwide Governance Indicators via the World Bank API (source=3, CC BY 4.0).

Note: since the 2024/2025 WGI revision the API codes are GOV_WGI_<XX>.EST
(the old PV.EST / RL.EST codes return "Invalid value"). Taiwan is published as
"Taiwan, China" with a blank ISO3; normalize_iso3 maps it by name.
"""

from __future__ import annotations

from pipeline.config import WGI_SOURCE, WGI_URL
from pipeline.fetch.worldbank import fetch_indicator

WGI_SOURCE_ID = 3


def fetch_wgi(code: str, refresh: bool = False) -> dict:
    return fetch_indicator(code, source_id=WGI_SOURCE_ID, source=WGI_SOURCE, source_url=WGI_URL,
                           refresh=refresh)
