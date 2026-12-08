"""Country shapes from Natural Earth admin-0 (public domain).

- 110m polygons are drawn on the globe (light enough for WebGL).
- UN members too small to appear at 110m (e.g. Singapore, Malta, small island
  states) are drawn as clickable points at their Natural Earth 50m label position,
  so every scored country is reachable on the map.
"""

from __future__ import annotations

from typing import Dict, List, Tuple

from pipeline.countries import resolve_natural_earth_iso3
from pipeline.geo import MAR_ESH_BOUNDARY_LAT, clip_geometry_lat_min
from pipeline.http import fetch_json

# Neutrality (METHODOLOGY §8): Western Sahara is a UN non-self-governing territory and is drawn
# as its own polygon. Natural Earth's current 110m Morocco polygon also covers Western Sahara
# (the two overlap), so Morocco is clipped at the 27°40′N boundary.
CLIP_LAT_MIN = {"MAR": MAR_ESH_BOUNDARY_LAT}

NE_BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
NE_110M = NE_BASE + "ne_110m_admin_0_countries.geojson"
NE_50M = NE_BASE + "ne_50m_admin_0_countries.geojson"
NE_SOURCE = "Natural Earth admin-0 countries (public domain)"
NE_HOME = "https://www.naturalearthdata.com/downloads/110m-cultural-vectors/"


def _round_coords(obj, nd: int = 3):
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(float(x), nd) for x in obj]
        return [_round_coords(x, nd) for x in obj]
    return obj


def build_geometry(fc110: dict, fc50: dict, un_members: Dict[str, str]) -> Tuple[dict, List[dict], dict]:
    """Return (slim polygon FeatureCollection, small-state points, join report)."""
    features, seen = [], set()
    unresolved = []
    for f in fc110["features"]:
        p = f["properties"]
        iso = resolve_natural_earth_iso3(p)
        if iso is None:
            unresolved.append(p.get("NAME"))
            continue
        seen.add(iso)
        geometry = f["geometry"]
        if iso in CLIP_LAT_MIN:
            geometry = clip_geometry_lat_min(geometry, CLIP_LAT_MIN[iso])
        features.append({
            "type": "Feature",
            "properties": {"iso3": iso, "name": p.get("NAME"), "un_member": iso in un_members,
                           "ne_iso_a3": p.get("ISO_A3")},
            "geometry": {"type": geometry["type"],
                         "coordinates": _round_coords(geometry["coordinates"])},
        })

    points, no_geometry = [], []
    by_iso50 = {}
    for f in fc50["features"]:
        iso = resolve_natural_earth_iso3(f["properties"])
        if iso:
            by_iso50.setdefault(iso, f["properties"])
    for iso, name in sorted(un_members.items()):
        if iso in seen:
            continue
        p = by_iso50.get(iso)
        if p is None or p.get("LABEL_X") is None:
            no_geometry.append(iso)
            continue
        points.append({"iso3": iso, "name": name, "lat": round(p["LABEL_Y"], 3),
                       "lng": round(p["LABEL_X"], 3)})

    report = {
        "polygons_total": len(features),
        "polygons_unresolved_iso3": unresolved,
        "polygons_not_un_member": sorted(
            {(f["properties"]["iso3"], f["properties"]["name"]) for f in features
             if not f["properties"]["un_member"]}),
        "ne_iso_a3_minus99_resolved": sorted(
            (f["properties"]["name"], f["properties"]["iso3"]) for f in features
            if f["properties"]["ne_iso_a3"] == "-99"),
        "un_members_as_points": [p["iso3"] for p in points],
        "un_members_without_geometry": no_geometry,
        "clipped_at_boundary": {iso: f"lat >= {lat:.4f} (Western Sahara drawn separately)"
                                for iso, lat in CLIP_LAT_MIN.items()},
    }
    return {"type": "FeatureCollection", "features": features}, points, report


def fetch_geometry(un_members: Dict[str, str]) -> Tuple[dict, List[dict], dict, dict]:
    r110 = fetch_json(NE_110M)
    r50 = fetch_json(NE_50M)
    geo, points, report = build_geometry(r110.data, r50.data, un_members)
    prov = {"source": NE_SOURCE, "source_url": NE_HOME, "as_of": r110.fetched_at[:10]}
    return geo, points, report, prov
