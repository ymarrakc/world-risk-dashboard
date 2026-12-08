"""IMF World Economic Outlook via the IMF SDMX 3.0 API (no key; IMF terms: free reuse with attribution).

The DataMapper API (www.imf.org/external/datamapper/api) returns HTTP 403 to
scripted clients, so we use the official SDMX endpoint instead (same WEO data).

WEO series run into the future (projections). Only years <= HISTORY_END are kept;
the most recent kept year may still be an IMF staff estimate (documented).
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pipeline.config import HISTORY_END, HISTORY_START, IMF_SOURCE, IMF_URL
from pipeline.countries import normalize_iso3
from pipeline.http import fetch_json

API = "https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.RES/WEO/+/*.{code}.A"
ACCEPT = {"Accept": "application/vnd.sdmx.data+json"}


def _us_date_to_iso(s) -> Optional[str]:
    if not isinstance(s, str) or not s:
        return None
    try:
        return datetime.strptime(s, "%m/%d/%Y").date().isoformat()
    except ValueError:
        return None


def parse_sdmx(code: str, doc: dict) -> dict:
    """Parse an SDMX-JSON data message whose series key is COUNTRY:INDICATOR:FREQUENCY."""
    data = doc["data"]
    structure = data["structures"][0]
    series_dims = structure["dimensions"]["series"]
    c_pos = [d["id"] for d in series_dims].index("COUNTRY")
    countries = [v["id"] for v in series_dims[c_pos]["values"]]
    time_dim = [d for d in structure["dimensions"]["observation"] if d["id"] == "TIME_PERIOD"][0]
    years = [int(v["value"]) for v in time_dim["values"]]  # NOT sorted in the API: map by index

    rows: List[dict] = []
    unmatched: List[str] = []
    update_dates = []
    for key, s in data["dataSets"][0]["series"].items():
        raw_country = countries[int(key.split(":")[c_pos])]
        iso = normalize_iso3(raw_country)
        if iso is None:  # IMF aggregate groups such as "G110"
            unmatched.append(raw_country)
            continue
        # COUNTRY_UPDATE_DATE is an uncoded series attribute given inline, e.g. "9/24/2026"
        country_update = next((d for d in map(_us_date_to_iso, s.get("attributes") or []) if d), None)
        if country_update:
            update_dates.append(country_update)
        for obs_idx, obs in (s.get("observations") or {}).items():
            year = years[int(obs_idx)]
            if not (HISTORY_START <= year <= HISTORY_END):
                continue
            raw = obs[0] if obs else None
            if raw in (None, "", "NaN"):
                continue
            rows.append({"iso3": iso, "name": raw_country, "year": year, "value": float(raw),
                         "as_of": country_update})
    return {"code": code, "rows": rows, "unmatched": sorted(set(unmatched)),
            "as_of": max(update_dates) if update_dates else None}


def fetch_weo(code: str, refresh: bool = False) -> dict:
    res = fetch_json(API.format(code=code), headers=ACCEPT, refresh=refresh)
    series = parse_sdmx(code, res.data)
    series.update({"source": IMF_SOURCE, "source_url": IMF_URL, "api_url": res.url,
                   "as_of": series["as_of"] or res.fetched_at[:10]})
    return series
