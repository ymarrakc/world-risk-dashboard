"""Regime type: V-Dem "Regimes of the World" (RoW), as processed by Our World in Data.

Context only: regime type never enters the risk score (CLAUDE.md section 7.6).
V-Dem data: CC BY-SA 4.0. OWID processing: CC BY 4.0.
"""

from __future__ import annotations

import csv
import io
from typing import Dict

from pipeline.countries import normalize_iso3
from pipeline.http import fetch_json, fetch_text

CSV_URL = "https://ourworldindata.org/grapher/political-regime.csv"
META_URL = "https://ourworldindata.org/grapher/political-regime.metadata.json"
PAGE_URL = "https://ourworldindata.org/grapher/political-regime"
SOURCE = "V-Dem Regimes of the World (v16), via Our World in Data"
COLUMN = "regime_row_owid"
VALID = {"Closed autocracy", "Electoral autocracy", "Electoral democracy", "Liberal democracy"}


def parse_regime_csv(text: str) -> Dict[str, dict]:
    """ISO3 -> {regime, year}, using each country's latest year."""
    out: Dict[str, dict] = {}
    for row in csv.DictReader(io.StringIO(text)):
        iso = normalize_iso3(row.get("code"))
        value = (row.get(COLUMN) or "").strip()
        if iso is None or not value:
            continue  # OWID_* historical entities, or missing value
        if value not in VALID:
            raise ValueError(f"Unexpected regime label {value!r} for {iso}")
        year = int(row["year"])
        if iso not in out or year > out[iso]["year"]:
            out[iso] = {"regime": value, "year": year}
    return out


def fetch_regimes() -> Dict[str, dict]:
    res = fetch_text(CSV_URL, {"v": 1, "csvType": "full", "useColumnShortNames": "true"})
    try:
        meta = fetch_json(META_URL).data
        col = next(iter(meta["columns"].values()))
        as_of = col.get("lastUpdated") or res.fetched_at[:10]
    except Exception:  # metadata is optional; fall back to fetch date
        as_of = res.fetched_at[:10]
    data = parse_regime_csv(res.data)
    for v in data.values():
        v.update({"source": SOURCE, "source_url": PAGE_URL, "as_of": as_of})
    return data
