"""Organized violence from the UCDP Georeferenced Event Dataset (GED), CC BY 4.0.

The UCDP API needs a token (HTTP 401 without one), so we use the yearly bulk download
(CLAUDE.md fallback). We use the latest complete year in the file.

Conventions (followed as published, METHODOLOGY.md section 8):
- Conflict names are UCDP's own `conflict_name` strings; no editorial descriptions.
- The country of an event is UCDP's `country` field (e.g. UCDP codes events in the
  Palestinian territories under "Israel"; we follow its convention).
- Fatalities = UCDP "best" estimate.
"""

from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

import pandas as pd
import requests

from pipeline.config import RAW_DIR
from pipeline.fetch.un_members import norm_name
from pipeline.http import USER_AGENT

GED_URL = "https://ucdp.uu.se/downloads/ged/ged261-csv.zip"
GED_VERSION = "GED 26.1"
SOURCE = "UCDP Georeferenced Event Dataset (GED 26.1)"
SOURCE_URL = "https://ucdp.uu.se/downloads/"
VIOLENCE_TYPE = {1: "state-based conflict", 2: "non-state conflict", 3: "one-sided violence"}

# UCDP country names that do not match a UN / World Bank name after removing the
# parenthetical former name, e.g. "Myanmar (Burma)" -> "Myanmar".
UCDP_NAME_TO_ISO3 = {
    "DR Congo": "COD", "Congo": "COG", "Kingdom of eSwatini": "SWZ", "Turkey": "TUR",
    "Bolivia": "BOL", "Iran": "IRN", "Russia": "RUS", "Syria": "SYR", "Tanzania": "TZA",
    "Venezuela": "VEN", "Yemen": "YEM", "Ivory Coast": "CIV", "Bosnia-Herzegovina": "BIH",
    "Serbia": "SRB", "Vietnam": "VNM", "Laos": "LAO", "Gambia": "GMB", "Kyrgyzstan": "KGZ",
    "Moldova": "MDA", "North Korea": "PRK", "South Korea": "KOR", "United States of America": "USA",
    "United Kingdom": "GBR", "Macedonia, FYR": "MKD", "North Macedonia": "MKD", "Egypt": "EGY",
    "Slovakia": "SVK", "Czech Republic": "CZE", "Cape Verde": "CPV", "East Timor": "TLS",
    "Micronesia": "FSM", "Brunei": "BRN",
}


def ucdp_name_to_iso3(name: str, un_names: Dict[str, str]) -> Optional[str]:
    """un_names: normalized UN/World Bank name -> ISO3."""
    base = re.sub(r"\s*\(.*?\)\s*", " ", name).strip()
    return UCDP_NAME_TO_ISO3.get(base) or un_names.get(norm_name(base)) or un_names.get(norm_name(name))


def download(url: str = GED_URL, dest_dir: Path = RAW_DIR / "ucdp") -> Path:
    dest_dir.mkdir(parents=True, exist_ok=True)
    path = dest_dir / url.rsplit("/", 1)[-1]
    if not path.exists():
        with requests.get(url, headers={"User-Agent": USER_AGENT}, stream=True, timeout=300) as r:
            r.raise_for_status()
            tmp = path.with_suffix(".part")
            with open(tmp, "wb") as fh:
                for chunk in r.iter_content(1 << 20):
                    fh.write(chunk)
            tmp.replace(path)
    return path


def load_events(zip_path: Path) -> pd.DataFrame:
    cols = ["year", "type_of_violence", "conflict_name", "country", "latitude", "longitude", "best",
            "conflict_new_id", "side_a", "side_b"]
    with zipfile.ZipFile(zip_path) as z:
        name = next(n for n in z.namelist() if n.lower().endswith(".csv"))
        with z.open(name) as fh:
            return pd.read_csv(io.TextIOWrapper(fh, encoding="utf-8"), usecols=cols, low_memory=False)


def summarize(events: pd.DataFrame, un_names: Dict[str, str], universe: Iterable[str],
              year: Optional[int] = None, top_conflicts: int = 8) -> dict:
    """Per-country fatalities/events/conflicts for `year` (default: latest in data) + 1° cells."""
    year = int(year or events["year"].max())
    d = events[events["year"] == year].copy()
    d["iso3"] = d["country"].map(lambda n: ucdp_name_to_iso3(n, un_names))
    unmatched = sorted(d.loc[d["iso3"].isna(), "country"].unique().tolist())
    d = d.dropna(subset=["iso3"])

    per_country = {}
    for iso in universe:
        sub = d[d["iso3"] == iso]
        conflicts = []
        if len(sub):
            g = (sub.groupby(["conflict_name", "type_of_violence"])["best"].sum()
                 .sort_values(ascending=False).head(top_conflicts))
            conflicts = [{"name": name, "type": VIOLENCE_TYPE.get(int(t), str(t)), "fatalities": int(v)}
                         for (name, t), v in g.items()]
        per_country[iso] = {"year": year, "fatalities": int(sub["best"].sum()), "events": int(len(sub)),
                            "conflicts": conflicts}

    d["cell_lat"] = (d["latitude"] // 1) + 0.5
    d["cell_lng"] = (d["longitude"] // 1) + 0.5
    cells_df = (d.groupby(["cell_lat", "cell_lng"])
                .agg(fatalities=("best", "sum"), events=("best", "size"),
                     iso3=("iso3", lambda s: s.mode().iat[0]))
                .reset_index())
    cells: List[dict] = [
        {"lat": float(r.cell_lat), "lng": float(r.cell_lng), "iso3": r.iso3, "fatalities": int(r.fatalities),
         "events": int(r.events), "year": year}
        for r in cells_df.itertuples() if r.fatalities > 0
    ]
    return {"year": year, "per_country": per_country, "cells": cells, "unmatched_countries": unmatched}


def split_governments(side: str) -> List[str]:
    """'Government of United Kingdom, Government of United States of America' -> both names.
    Returns [] if any party on that side is not a government (i.e. not interstate)."""
    parts = [p.strip() for p in str(side).split(",")]
    if not parts or not all(p.startswith("Government of ") for p in parts):
        return []
    return [p[len("Government of "):] for p in parts]


def interstate_dyads(events: pd.DataFrame, un_names: Dict[str, str], year: int,
                     as_of: str) -> Tuple[List[dict], List[str]]:
    """State-based conflicts in `year` where both sides are governments, as relation records
    (type armed_conflict, subtype interstate). Names and pairs exactly as coded by UCDP."""
    d = events[(events["year"] == year) & (events["type_of_violence"] == 1)]
    d = d[d["side_b"].astype(str).str.startswith("Government of")]
    out, unmatched = [], []
    g = d.groupby(["conflict_new_id", "conflict_name", "side_a", "side_b"])["best"].agg(["sum", "count"]).reset_index()
    for r in g.itertuples(index=False):
        a_names, b_names = split_governments(r.side_a), split_governments(r.side_b)
        for a in a_names:
            for b in b_names:
                ia, ib = ucdp_name_to_iso3(a, un_names), ucdp_name_to_iso3(b, un_names)
                if not ia or not ib:
                    unmatched += [n for n, i in ((a, ia), (b, ib)) if not i]
                    continue
                out.append({
                    "id": f"ucdp-{int(r.conflict_new_id)}-{ia}-{ib}", "from": ia, "to": ib,
                    "type": "armed_conflict", "subtype": "interstate", "status": "active",
                    "start": None, "end": None,
                    "title": f"{r.conflict_name} (UCDP: {r.side_a} vs {r.side_b}; {int(r.sum):,} fatalities in {year})",
                    "fatalities": int(r.sum), "year": year,
                    "source": SOURCE, "source_url": SOURCE_URL, "as_of": as_of,
                })
    return out, sorted(set(unmatched))
