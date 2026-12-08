"""Disputed areas overlay (Natural Earth 1:10m admin-0 disputed areas, public domain).

Only a fixed, documented set is shipped: Western Sahara, Somaliland, the Palestinian territories
(Gaza, West Bank, East Jerusalem), the Kashmir region (Jammu and Kashmir, Azad Kashmir,
Gilgit-Baltistan, Aksai Chin, Shaksam Valley, Siachen Glacier), Crimea and Northern Cyprus.
Borders stay as drawn on the base map (UN members); this is an overlay with a neutral note
attributed to Natural Earth (and, for Western Sahara, the UN list of non-self-governing territories).
"""

from __future__ import annotations

from datetime import date
from typing import Dict, List

from pipeline.config import RAW_DIR
from pipeline.geo import simplify_geometry
from pipeline.http import download_file

URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_disputed_areas.geojson"
PAGE = "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-breakaway-disputed-areas/"
SOURCE = "Natural Earth 1:10m admin-0 disputed areas (public domain)"
NSGT = "https://www.un.org/dppa/decolonization/en/nsgt"

# BRK_NAME in Natural Earth -> overlay group
GROUPS: Dict[str, str] = {
    "W. Sahara": "Western Sahara", "Somaliland": "Somaliland",
    "Gaza": "Palestinian territories", "West Bank": "Palestinian territories", "East Jerusalem": "Palestinian territories",
    "Jammu and Kashmir": "Kashmir region", "Azad Kashmir": "Kashmir region", "Gilgit-Baltistan": "Kashmir region",
    "Aksai Chin": "Kashmir region", "Shaksam Valley": "Kashmir region", "Siachen Glacier": "Kashmir region",
    "Crimea": "Crimea", "N. Cyprus": "Northern Cyprus",
}


def build(features: List[dict], as_of: str) -> dict:
    out, found = [], set()
    for f in features:
        p = f["properties"]
        name = p.get("BRK_NAME") or p.get("NAME")
        if name not in GROUPS or not f.get("geometry"):
            continue
        found.add(name)
        g = simplify_geometry(f["geometry"], 0.01, nd=3)
        note = f"Natural Earth classifies this area as {str(p.get('TYPE') or 'disputed').lower()}"
        if p.get("NOTE_BRK"):
            note += f" ({p['NOTE_BRK']})"
        props = {"name": name, "group": GROUPS[name], "ne_type": p.get("TYPE"), "note": note + ".",
                 "source": SOURCE, "source_url": PAGE, "as_of": as_of}
        if GROUPS[name] == "Western Sahara":
            props["un_note"] = "On the UN list of Non-Self-Governing Territories."
            props["un_source_url"] = NSGT
        out.append({"type": "Feature", "properties": props, "geometry": g})
    missing = sorted(set(GROUPS) - found)
    if missing:
        raise ValueError(f"disputed areas missing from Natural Earth: {missing}")
    return {"type": "FeatureCollection", "source": SOURCE, "source_url": PAGE, "as_of": as_of,
            "note": "UN-member borders are unchanged; this overlay only marks areas whose status is disputed.",
            "features": out}


def fetch_disputed(refresh: bool = False) -> dict:
    import json
    path = download_file(URL, RAW_DIR / "naturalearth" / "ne_10m_admin_0_disputed_areas.geojson", refresh)
    return build(json.loads(path.read_text(encoding="utf-8"))["features"], date.today().isoformat())
