"""Energy: primary-energy and electricity mix (Our World in Data energy dataset, CC BY 4.0; built
from the Energy Institute Statistical Review of World Energy and Ember) and power plants (WRI
Global Power Plant Database v1.3, CC BY 4.0). Context only, never scored.

Power plants are written per country (web/public/data/energy_sites/{ISO3}.json), capped at the
TOP_N largest by capacity, with the total count kept for a "showing N of M" note. A plant is
plotted only if its coordinates are valid and fall inside the country's bounding box (Natural
Earth 1:50m, ± MARGIN degrees); outliers are counted, not plotted.
Oil/gas fields and coal mines (Global Energy Monitor) are not included: GEM downloads require a
registration form, so they cannot be fetched by the pipeline.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, Iterable, List, Tuple

import pandas as pd

from pipeline.config import RAW_DIR
from pipeline.http import download_file

OWID_URL = "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv"
OWID_PAGE = "https://github.com/owid/energy-data"
OWID_SOURCE = "Our World in Data, energy dataset (Energy Institute Statistical Review; Ember)"
GPPD_URL = "https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv"
GPPD_PAGE = "https://datasets.wri.org/dataset/globalpowerplantdatabase"
GPPD_SOURCE = "WRI Global Power Plant Database v1.3"
GPPD_YEAR = 2021
LICENSE = "CC BY 4.0"
TOP_N = 300
MARGIN = 0.5
SOURCES = ["coal", "oil", "gas", "nuclear", "hydro", "wind", "solar", "biofuel", "other_renewables"]


def latest_mix(df: pd.DataFrame, iso: str, suffix: str) -> dict | None:
    cols = [f"{s}_share_{suffix}" for s in SOURCES if f"{s}_share_{suffix}" in df]
    d = df[(df["iso_code"] == iso) & (df["year"] <= 2025)].dropna(subset=cols, how="all")
    d = d[d[cols].notna().sum(axis=1) >= 3]
    if d.empty:
        return None
    row = d.sort_values("year").iloc[-1]
    shares = {c.split("_share_")[0]: round(float(row[c]), 1) for c in cols if pd.notna(row[c]) and round(float(row[c]), 1) > 0}
    return {"year": int(row["year"]), "shares": dict(sorted(shares.items(), key=lambda kv: -kv[1]))}


def energy_mix(universe: Iterable[str], refresh: bool = False) -> Dict[str, dict]:
    path = download_file(OWID_URL, RAW_DIR / "energy" / "owid-energy-data.csv", refresh)
    df = pd.read_csv(path, low_memory=False)
    out = {}
    for iso in universe:
        p, e = latest_mix(df, iso, "energy"), latest_mix(df, iso, "elec")
        if p or e:
            out[iso] = {"primary": p, "electricity": e, "source": OWID_SOURCE, "source_url": OWID_PAGE,
                        "license": LICENSE, "as_of": pd.Timestamp(path.stat().st_mtime, unit="s").date().isoformat()}
    return out


def bbox_of(geom: dict) -> Tuple[float, float, float, float]:
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    xs = [p[0] for poly in polys for p in poly[0]]
    ys = [p[1] for poly in polys for p in poly[0]]
    return min(xs), min(ys), max(xs), max(ys)


def valid_site(lat, lng, box, margin: float = MARGIN) -> bool:
    if lat is None or lng is None or not (math.isfinite(lat) and math.isfinite(lng)):
        return False
    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return False
    x0, y0, x1, y1 = box
    return x0 - margin <= lng <= x1 + margin and y0 - margin <= lat <= y1 + margin


def build_sites(df: pd.DataFrame, boxes: Dict[str, Tuple[float, float, float, float]], out_dir: Path,
                as_of: str) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    index = {}
    for iso, g in df.groupby("country"):
        if iso not in boxes:
            continue
        g = g[g["capacity_mw"].fillna(-1) >= 0]
        ok = g[[valid_site(a, b, boxes[iso]) for a, b in zip(g["latitude"], g["longitude"])]]
        ok = ok.sort_values("capacity_mw", ascending=False)
        top = ok.head(TOP_N)
        sites = [{"name": str(r.name_), "fuel": str(r.primary_fuel), "capacity_mw": round(float(r.capacity_mw), 1),
                  "lat": round(float(r.latitude), 4), "lng": round(float(r.longitude), 4),
                  "commissioned": (int(r.commissioning_year) if pd.notna(r.commissioning_year) else None)}
                 for r in top.rename(columns={"name": "name_"}).itertuples(index=False)]
        data = {"iso3": iso, "total": int(len(ok)), "shown": len(sites), "outliers": int(len(g) - len(ok)),
                "status": "operating (all GPPD plants are listed as operating)", "source": GPPD_SOURCE,
                "source_url": GPPD_PAGE, "license": LICENSE, "year": GPPD_YEAR, "as_of": as_of, "sites": sites}
        (out_dir / f"{iso}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        index[iso] = {"total": data["total"], "shown": data["shown"], "outliers": data["outliers"]}
    (out_dir / "index.json").write_text(json.dumps({"source": GPPD_SOURCE, "source_url": GPPD_PAGE, "license": LICENSE,
                                                    "year": GPPD_YEAR, "as_of": as_of, "countries": index}, indent=1) + "\n", encoding="utf-8")
    return index


def fetch_energy_sites(un: Dict[str, str], fc50: dict, out_dir: Path, as_of: str, refresh: bool = False) -> dict:
    from pipeline.countries import resolve_natural_earth_iso3
    path = download_file(GPPD_URL, RAW_DIR / "energy" / "gppd.csv", refresh)
    df = pd.read_csv(path, low_memory=False)
    boxes = {}
    for f in fc50["features"]:
        iso = resolve_natural_earth_iso3(f["properties"])
        if iso in un and f.get("geometry"):
            boxes[iso] = bbox_of(f["geometry"])
    return build_sites(df, boxes, out_dir, as_of)
