"""World Bank Indicators API (no key, CC BY 4.0).

One call per indicator returns every economy for the whole history window.
WGI uses the same API with source=3 (see wgi.py).

Returned series format (shared by all fetch modules):
    {"code", "source", "source_url", "api_url", "as_of",
     "rows": [{"iso3", "name", "year", "value"}],   # non-null values only
     "unmatched": [names of rows with no usable ISO3]}
"""

from __future__ import annotations

from typing import Iterable, List, Optional

from pipeline.config import HISTORY_END, HISTORY_START, WB_SOURCE, WB_URL
from pipeline.countries import normalize_iso3
from pipeline.http import fetch_json

API = "https://api.worldbank.org/v2/country/all/indicator/{code}"


class WorldBankAPIError(RuntimeError):
    pass


def parse_pages(code: str, pages: Iterable[list]) -> dict:
    """Parse one or more World Bank API JSON pages ([meta, rows]) into a series dict."""
    rows: List[dict] = []
    unmatched: List[str] = []
    as_of: Optional[str] = None
    for page in pages:
        if not isinstance(page, list) or not page:
            raise WorldBankAPIError(f"{code}: unexpected response shape")
        meta = page[0]
        if "message" in meta:  # e.g. [{"message":[{"id":"120","key":"Invalid value",...}]}]
            raise WorldBankAPIError(f"{code}: API error {meta['message']}")
        as_of = as_of or meta.get("lastupdated")
        for r in (page[1] if len(page) > 1 else None) or []:
            if r.get("value") is None:
                continue
            name = r["country"]["value"]
            iso = normalize_iso3(r.get("countryiso3code"), name)
            if iso is None:
                unmatched.append(name)
                continue
            rows.append({"iso3": iso, "name": name, "year": int(r["date"]),
                         "value": float(r["value"])})
    return {"code": code, "rows": rows, "unmatched": sorted(set(unmatched)), "as_of": as_of}


def fetch_indicator(code: str, *, source_id: Optional[int] = None, source: str = WB_SOURCE,
                    source_url: Optional[str] = None, refresh: bool = False) -> dict:
    params = {"format": "json", "date": f"{HISTORY_START}:{HISTORY_END}", "per_page": 20000}
    if source_id is not None:
        params["source"] = source_id
    first = fetch_json(API.format(code=code), params, refresh=refresh)
    pages = [first.data]
    if isinstance(first.data, list) and first.data and "pages" in first.data[0]:
        for p in range(2, int(first.data[0]["pages"]) + 1):
            pages.append(fetch_json(API.format(code=code), {**params, "page": p}, refresh=refresh).data)
    series = parse_pages(code, pages)
    series.update({
        "source": source,
        "source_url": source_url or WB_URL.format(code=code),
        "api_url": first.url,
        "as_of": series["as_of"] or first.fetched_at[:10],
    })
    return series
