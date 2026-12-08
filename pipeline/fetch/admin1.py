"""Sub-national regions (Natural Earth admin-1, 10m) + largest cities (Natural Earth populated places).

One small file per UN member is written to web/public/data/admin1/{ISO3}.json and loaded by
the browser only when that country is selected (the globe stays light).

- Shapes are simplified (Douglas–Peucker, tolerance scaled to the country's size) and rounded.
- Western Sahara: Natural Earth lists two Moroccan admin-1 regions inside Western Sahara and a
  third that crosses into it. Following the UN convention (Western Sahara = non-self-governing
  territory), those inside are dropped and the crossing one is clipped at 27°40′N.
- Cities: the 3 places with the largest Natural Earth `pop_max` estimate in the country.
- Density (people per km²) only where an official statistics office publishes it (density.py).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, List, Optional

from pipeline.config import RAW_DIR
from pipeline.fetch.density import norm
from pipeline.geo import (
    MAR_ESH_BOUNDARY_LAT, clip_geometry_lat_min, geometry_bounds, n_vertices, ring_area, simplify_geometry,
)
from pipeline.http import download_file

NE_BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
ADMIN1_URL = NE_BASE + "ne_10m_admin_1_states_provinces.geojson"
PLACES_URL = NE_BASE + "ne_10m_populated_places_simple.geojson"
ADMIN1_SOURCE = "Natural Earth admin-1 states & provinces, 10m (public domain)"
ADMIN1_PAGE = "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/"
PLACES_SOURCE = "Natural Earth populated places, 10m (public domain; pop_max estimate)"
PLACES_PAGE = "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/"

# Natural Earth adm0_a3 codes that differ from the ISO3 codes used for UN members.
NE_TO_ISO3 = {"SDS": "SSD"}
# Clip a country's regions to the area north of a parallel (see module docstring).
CLIP_LAT_MIN = {"MAR": MAR_ESH_BOUNDARY_LAT}
N_CITIES = 3
N_LABELS = 12


def iso_of(adm0_a3: str) -> str:
    return NE_TO_ISO3.get(adm0_a3, adm0_a3)


def approx_area_km2(geom: dict) -> float:
    """Spherical-ish area from square degrees × cos(lat) (ranking labels only; never shown)."""
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    total = 0.0
    for poly in polys:
        lat = sum(p[1] for p in poly[0]) / len(poly[0])
        total += ring_area(poly[0]) * math.cos(math.radians(lat)) * 111.32 ** 2
    return total


def tolerance_for(features: List[dict]) -> float:
    xs, ys = [], []
    for f in features:
        x0, y0, x1, y1 = geometry_bounds(f["geometry"])
        xs += [x0, x1]
        ys += [y0, y1]
    diag = math.hypot(max(xs) - min(xs), max(ys) - min(ys))
    return min(0.05, max(0.004, diag * 0.0015))


def label_gap(regions: List[dict]) -> float:
    """9% of the country's extent, measured robustly (10th–90th percentile of region label points),
    so far-off parts (Alaska, Hawaii, French overseas departments) do not inflate it."""
    pts = [(r["properties"]["lng"], r["properties"]["lat"]) for r in regions if r["properties"]["lat"] is not None]
    if len(pts) < 2:
        return 0.0

    def span(v):
        v = sorted(v)
        return v[int(0.9 * (len(v) - 1))] - v[int(0.1 * (len(v) - 1))]
    return 0.09 * math.hypot(span([p[0] for p in pts]), span([p[1] for p in pts])) or 0.3


def pick_labels(regions: List[dict], cities: List[dict]) -> List[dict]:
    """Region names for the largest regions, skipping any that would crowd a city or another
    label (minimum spacing from label_gap), at most N_LABELS."""
    if len(regions) < 2:
        return []
    gap = label_gap(regions)
    taken = [(c["lng"], c["lat"]) for c in cities]
    out = []
    for r in sorted(regions, key=lambda r: -r["properties"]["area_rank_km2"]):
        p = r["properties"]
        if p["lat"] is None or len(out) >= N_LABELS:
            continue
        if any(math.hypot(p["lng"] - x, (p["lat"] - y)) < gap for x, y in taken):
            continue
        out.append({"name": p["name"], "lat": p["lat"], "lng": p["lng"]})
        taken.append((p["lng"], p["lat"]))
    return out


def build_country(iso3: str, feats: List[dict], places: List[dict], density: Optional[dict],
                  as_of: str) -> dict:
    """Return the per-country file content (regions, labels, cities, density provenance)."""
    report = {"dropped_outside_boundary": [], "clipped": [], "density_unmatched": []}
    if iso3 in CLIP_LAT_MIN:
        lat0 = CLIP_LAT_MIN[iso3]
        kept = []
        for f in feats:
            g = clip_geometry_lat_min(f["geometry"], lat0)
            name = f["properties"]["name"]
            if g is None:
                report["dropped_outside_boundary"].append(name)
                continue
            if geometry_bounds(g)[1] > geometry_bounds(f["geometry"])[1]:
                report["clipped"].append(name)
            kept.append({**f, "geometry": g})
        feats = kept

    tol = tolerance_for(feats) if feats else 0.01
    regions = []
    for f in feats:
        p = f["properties"]
        g = simplify_geometry(f["geometry"], tol, min_area=(tol * 2) ** 2)
        if g is None:
            continue
        name = p.get("name_en") or p.get("name") or p.get("gn_name")
        lat, lng = p.get("latitude"), p.get("longitude")
        if iso3 in CLIP_LAT_MIN and lat is not None and lat < CLIP_LAT_MIN[iso3]:
            lat = None  # label point fell outside the clipped shape
        props = {"name": name, "type": p.get("type_en"), "code": p.get("iso_3166_2") or p.get("adm1_code"),
                 "lat": round(lat, 3) if lat is not None else None,
                 "lng": round(lng, 3) if lng is not None else None,
                 "area_rank_km2": round(approx_area_km2(g)), "density": None}
        if density:
            d = density["by_name"].get(norm(name)) or density["by_name"].get(norm(p.get("name") or ""))
            if d:
                props["density"] = {"value": d["density_km2"], "published": d["published"], "year": d["year"],
                                    "population": d["population"]}
            else:
                report["density_unmatched"].append(name)
        regions.append({"type": "Feature", "properties": props, "geometry": g})

    cand = [p for p in places if iso_of(p["adm0_a3"]) == iso3 and p.get("pop_max")]
    if iso3 in CLIP_LAT_MIN:
        cand = [p for p in cand if p["latitude"] >= CLIP_LAT_MIN[iso3]]
    cand.sort(key=lambda p: -p["pop_max"])
    cities = [{"name": p["name"], "lat": round(p["latitude"], 3), "lng": round(p["longitude"], 3),
               "pop_max": int(p["pop_max"]), "capital": bool(p.get("adm0cap"))} for p in cand[:N_CITIES]]

    labels = pick_labels(regions, cities)
    return {
        "iso3": iso3,
        "regions": {"type": "FeatureCollection", "features": regions},
        "labels": labels,
        "cities": cities,
        "sources": {
            "regions": {"source": ADMIN1_SOURCE, "source_url": ADMIN1_PAGE, "as_of": as_of},
            "cities": {"source": PLACES_SOURCE, "source_url": PLACES_PAGE, "as_of": as_of},
            "density": ({"source": density["source"], "source_url": density["source_url"], "as_of": density["as_of"],
                         "year": density["year"], "unit": "people per km² of land area"} if density else None),
        },
        "report": report,
    }


def build_admin1(un_members: Dict[str, str], out_dir: Path, densities: Dict[str, dict], as_of: str,
                 refresh: bool = False) -> dict:
    a1 = json.loads(download_file(ADMIN1_URL, RAW_DIR / "naturalearth" / "ne_10m_admin_1_states_provinces.geojson",
                                  refresh).read_text(encoding="utf-8"))["features"]
    pl = json.loads(download_file(PLACES_URL, RAW_DIR / "naturalearth" / "ne_10m_populated_places_simple.geojson",
                                  refresh).read_text(encoding="utf-8"))["features"]
    places = [{**f["properties"]} for f in pl]
    by_iso: Dict[str, List[dict]] = {}
    for f in a1:
        iso = iso_of(f["properties"]["adm0_a3"])
        if iso in un_members and f.get("geometry"):
            by_iso.setdefault(iso, []).append(f)

    out_dir.mkdir(parents=True, exist_ok=True)
    index, reports = {}, {}
    for iso in sorted(un_members):
        data = build_country(iso, by_iso.get(iso, []), places, densities.get(iso), as_of)
        rep = data.pop("report")
        if any(rep.values()):
            reports[iso] = rep
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        (out_dir / f"{iso}.json").write_text(text + "\n", encoding="utf-8")
        index[iso] = {"regions": len(data["regions"]["features"]), "cities": len(data["cities"]),
                      "density": data["sources"]["density"] is not None,
                      "vertices": sum(n_vertices(f["geometry"]) for f in data["regions"]["features"]),
                      "bytes": len(text)}
    summary = {"source": ADMIN1_SOURCE, "source_url": ADMIN1_PAGE, "as_of": as_of, "countries": index,
               "reports": reports,
               "density_countries": sorted(densities),
               "notes": ["Regions follow Natural Earth admin-1. Moroccan regions inside Western Sahara are not "
                         "shown as Moroccan; the region crossing the boundary is clipped at 27°40′N (UN convention).",
                         "Population density only where an official statistics office publishes it (US, Canada)."]}
    (out_dir / "index.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return summary
