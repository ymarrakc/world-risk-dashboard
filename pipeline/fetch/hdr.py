"""UNDP Human Development Report: Human Development Index (published values, never recomputed).

Source: the HDR composite-indices time-series CSV (one row per country, columns hdi_<year>).
License: Creative Commons Attribution 3.0 IGO (hdr.undp.org/copyright-and-terms-use), verified 2026-12-08.
Aggregates (codes starting with "ZZ") are dropped; country codes are ISO 3166-1 alpha-3.
"""

from __future__ import annotations

import csv
import io
from datetime import date
from typing import List

from pipeline.config import HISTORY_START, RAW_DIR
from pipeline.http import download_file

REPORT = "HDR26"
URL = "https://hdr.undp.org/sites/default/files/2026_HDR/HDR26_Composite_indices_complete_time_series.csv"
PAGE = "https://hdr.undp.org/data-center/documentation-and-downloads"
SOURCE = "UNDP, Human Development Report 2026 (composite indices time series)"
LICENSE = "CC BY 3.0 IGO (UNDP Human Development Report Office)"


def parse(text: str) -> List[dict]:
    """Rows {iso3, year, value} for every country-year with a published HDI (years >= HISTORY_START)."""
    rows = []
    for r in csv.DictReader(io.StringIO(text)):
        iso = (r.get("iso3") or "").strip()
        if len(iso) != 3 or iso.startswith("ZZ"):
            continue
        for k, v in r.items():
            if not k or not k.startswith("hdi_") or not k[4:].isdigit() or not (v or "").strip():
                continue
            year = int(k[4:])
            if year >= HISTORY_START:
                rows.append({"iso3": iso, "year": year, "value": float(v)})
    return rows


def fetch_hdi(refresh: bool = False) -> dict:
    path = download_file(URL, RAW_DIR / "undp" / f"{REPORT}_composite_indices.csv", refresh)
    text = path.read_bytes().decode("latin-1")  # the published file is Latin-1 encoded
    as_of = date.fromtimestamp(path.stat().st_mtime).isoformat()
    return {"code": f"{REPORT} hdi", "source": SOURCE, "source_url": PAGE, "api_url": URL,
            "as_of": as_of, "rows": parse(text), "unmatched": []}
