"""Maritime chokepoints (informational only; NEVER part of the score, pillars or weights).

Writes web/public/data/chokepoints.json:
  - location, vessel traffic and top industries from IMF PortWatch (open ArcGIS services, IMF terms):
      PortWatch_chokepoints_database  yearly average transits 2019-2024 by vessel type, top 3 industries
      Daily_Chokepoints_Data          last 12 months of daily transits and capacity (deadweight tonnes)
  - bordering countries: derived from Natural Earth country shapes (within BORDER_KM of the chokepoint point)
  - ESTIMATED dependence: share of a country's 2024 goods trade (CEPII BACI) with partners on the other side of the
      chokepoint, using the curated route groups in data/curated/chokepoint_routes.json (judgement calls)
  - chokepoint risk (information only): average overall risk score of the bordering countries, with their
      sanctions and conflict facts from the app's existing data
Share of world flow: not published by PortWatch; the EIA chokepoint page refused automated access (HTTP 403).
Run: python -m pipeline.chokepoints
"""

from __future__ import annotations

import json
import math
from datetime import date, timedelta
from typing import Dict, List, Optional

from pipeline.config import CURATED_DIR, OUTPUT_DIR
from pipeline.http import fetch_json
from pipeline.networks import baci_flows

OUT = OUTPUT_DIR / "chokepoints.json"
ARC = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services"
PW = {"source": "IMF PortWatch (AIS-based estimates)", "source_url": "https://portwatch.imf.org/pages/data-and-methodology",
      "license": "IMF Copyright and Usage terms (imf.org/external/terms.htm)"}
BORDER_KM = 100
CHOKEPOINTS = [  # our id, PortWatch portname, display name
    ("hormuz", "Strait of Hormuz", "Strait of Hormuz"), ("suez", "Suez Canal", "Suez Canal"),
    ("panama", "Panama Canal", "Panama Canal"), ("bab_el_mandeb", "Bab el-Mandeb Strait", "Bab-el-Mandeb"),
    ("malacca", "Malacca Strait", "Strait of Malacca"), ("bosporus", "Bosporus Strait", "Bosphorus"),
    ("gibraltar", "Gibraltar Strait", "Strait of Gibraltar"), ("danish_straits", "Oresund Strait", "Danish Straits (Øresund)"),
    ("cape_of_good_hope", "Cape of Good Hope", "Cape of Good Hope"), ("taiwan_strait", "Taiwan Strait", "Taiwan Strait"),
    ("lombok", "Lombok Strait", "Lombok Strait"),
]
TYPES = {"container": "Container", "dry_bulk": "Dry bulk (grain, ores, coal)", "general_cargo": "General cargo", "roro": "Ro-Ro (vehicles)",
         "tanker": "Tanker (crude, products, gas)"}


def haversine_km(a, b) -> float:
    r = math.pi / 180
    dlat, dlng = (b[0] - a[0]) * r, (b[1] - a[1]) * r
    h = math.sin(dlat / 2) ** 2 + math.cos(a[0] * r) * math.cos(b[0] * r) * math.sin(dlng / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(h))


def dist_to_segment_km(p, a, b) -> float:
    """Point-to-segment distance on a local equirectangular plane (fine at these scales)."""
    k = math.cos(p[0] * math.pi / 180)
    ax, ay, bx, by, px, py = a[1] * k, a[0], b[1] * k, b[0], p[1] * k, p[0]
    dx, dy = bx - ax, by - ay
    t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    qx, qy = ax + t * dx, ay + t * dy
    return haversine_km(p, (qy, qx / k))


def bordering(lat: float, lng: float, geo: dict, points: List[dict], known: set) -> List[dict]:
    """UN members (and, flagged un_member=False, other shapes such as Taiwan) within BORDER_KM of the point."""
    out = []
    for f in geo["features"]:
        iso = f["properties"]["iso3"]
        g = f["geometry"]
        polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        best = min(dist_to_segment_km((lat, lng), (r[i][1], r[i][0]), (r[i + 1][1], r[i + 1][0]))
                   for poly in polys for r in poly for i in range(len(r) - 1))
        if best <= BORDER_KM:
            out.append({"iso3": iso, "name": f["properties"]["name"], "distance_km": round(best), "un_member": iso in known})
    for s in points:  # small states drawn as points (e.g. Singapore)
        if s["iso3"] in known and s["iso3"] not in {o["iso3"] for o in out}:
            d = haversine_km((lat, lng), (s["lat"], s["lng"]))
            if d <= BORDER_KM:
                out.append({"iso3": s["iso3"], "name": s.get("name", s["iso3"]), "distance_km": round(d), "un_member": True})
    return sorted(out, key=lambda x: x["distance_km"])


def last12(portid: str, end: str) -> dict:
    start = (date.fromisoformat(end) - timedelta(days=364)).isoformat()
    stats = [{"statisticType": "sum", "onStatisticField": f, "outStatisticFieldName": f} for f in
             ["n_total", "n_container", "n_dry_bulk", "n_general_cargo", "n_roro", "n_tanker", "capacity", "capacity_tanker", "capacity_container", "capacity_dry_bulk"]]
    stats.append({"statisticType": "count", "onStatisticField": "n_total", "outStatisticFieldName": "days"})
    res = fetch_json(f"{ARC}/Daily_Chokepoints_Data/FeatureServer/0/query", {
        "where": f"portid='{portid}' AND date >= DATE '{start}' AND date <= DATE '{end}'", "outStatistics": json.dumps(stats), "f": "json"})
    a = res.data["features"][0]["attributes"]
    return {"from": start, "to": end, "days": a["days"], "transits": a["n_total"],
            "by_type": {t: a[f"n_{t}"] for t in TYPES}, "capacity_dwt": a["capacity"],
            "capacity_by_type_dwt": {"tanker": a["capacity_tanker"], "container": a["capacity_container"], "dry_bulk": a["capacity_dry_bulk"]}}


def dependence(route: dict, groups: Dict[str, List[str]], tot, neighbours: Dict[str, List[str]], eu: set, known: set) -> List[dict]:
    """Share of each country's goods trade (exports + imports, BACI 2024) with partners on the other side."""
    side_a = set(groups[route["side_a"]])
    side_b = set(groups[route["side_b"]]) if route["side_b"] != "*" else (known - side_a)
    trade_tot, cross = {}, {}
    for i, j, v in zip(tot["i"], tot["j"], tot["v"]):
        for x, y in ((i, j), (j, i)):
            trade_tot[x] = trade_tot.get(x, 0.0) + v
            if y in neighbours.get(x, []) or (x in eu and y in eu):
                continue
            if (x in side_a and y in side_b) or (x in side_b and y in side_a):
                cross[x] = cross.get(x, 0.0) + v
    rows = [{"iso3": x, "share": round(cross[x] / trade_tot[x], 4), "side": "a" if x in side_a else "b"}
            for x in cross if x in known and trade_tot.get(x)]
    return sorted(rows, key=lambda r: -r["share"])


def build() -> dict:
    countries = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    byiso = {c["iso3"]: c for c in countries}
    known = set(byiso)
    neighbours = {c["iso3"]: c.get("neighbours") or [] for c in countries}
    geo = json.loads((OUTPUT_DIR / "countries.geojson").read_text(encoding="utf-8"))
    small = json.loads((OUTPUT_DIR / "small_states.json").read_text(encoding="utf-8"))["points"]
    al = json.loads((OUTPUT_DIR / "alliances.json").read_text(encoding="utf-8"))
    eu = {m["iso3"] for b in al["blocs"] if b["id"] == "EU" for m in b["members"]}
    rel = json.loads((OUTPUT_DIR / "relations.json").read_text(encoding="utf-8"))
    routes = json.loads((CURATED_DIR / "chokepoint_routes.json").read_text(encoding="utf-8"))

    db = fetch_json(f"{ARC}/PortWatch_chokepoints_database/FeatureServer/0/query",
                    {"where": "1=1", "outFields": "*", "returnGeometry": "false", "f": "json"}).data["features"]
    db = {f["attributes"]["portname"]: f["attributes"] for f in db}
    mx = fetch_json(f"{ARC}/Daily_Chokepoints_Data/FeatureServer/0/query", {"where": "1=1", "outStatistics": json.dumps(
        [{"statisticType": "max", "onStatisticField": "date", "outStatisticFieldName": "mx"}]), "f": "json"}).data["features"][0]["attributes"]["mx"]
    end = mx if isinstance(mx, str) else date.fromtimestamp(mx / 1000).isoformat()
    tot, _, _ = baci_flows({})
    today = date.today().isoformat()

    out = []
    for cid, pwname, name in CHOKEPOINTS:
        a = db[pwname]
        lat, lng = a["lat"], a["lon"]
        border = bordering(lat, lng, geo, small, known)
        avg = {t: a.get(f"vessel_count_{'RoRo' if t == 'roro' else t}") for t in TYPES}
        avg["total"] = a["vessel_count_total"]
        risk_rows = []
        for b in [x for x in border if x["un_member"]]:
            c = byiso[b["iso3"]]
            wars = [r for r in rel["relations"] if r["type"] == "armed_conflict" and r["status"] == "active" and b["iso3"] in (r["from"], r["to"])]
            risk_rows.append({"iso3": b["iso3"], "overall": None if c["insufficient"] else c["overall"], "rank": c["rank"],
                              "conflict_fatalities": (c.get("conflict") or {}).get("fatalities"), "conflict_year": (c.get("conflict") or {}).get("year"),
                              "sanction_points": (c["indicators"].get("sanctions_senders") or {}).get("value"),
                              "interstate_conflicts": len(wars)})
        scores = [r["overall"] for r in risk_rows if r["overall"] is not None]
        route = routes["routes"].get(cid)
        dep = ({"estimated": True, "method": "Share of the country's 2024 goods trade (exports + imports, CEPII BACI) with partners on the other side of the chokepoint, from curated route groups; land neighbours and intra-EU pairs excluded",
                "route_note": route["note"], "rows": dependence(route, routes["groups"], tot, neighbours, eu, known)[:15],
                "source": "CEPII BACI V202601 (2024), Etalab 2.0; route groups: data/curated/chokepoint_routes.json"}
               if route else {"estimated": True, "rows": [], "not_estimated_reason": routes["not_estimated"].get(cid, "not estimated")})
        out.append({
            "id": cid, "name": name, "portwatch_id": a["portid"], "point": {"lat": lat, "lng": lng}, "line": None,
            "traffic": {"avg_yearly_transits": avg, "avg_period": "2019–2024", "last_12_months": last12(a["portid"], end), **PW},
            "top_industries": [a[f"industry_top{k}"] for k in (1, 2, 3) if a.get(f"industry_top{k}")],
            "industries_note": "PortWatch estimate of the dominant industries by volume; not official statistics",
            "world_share": None,
            "world_share_note": "Not available: PortWatch publishes no share of world flow, and the EIA World Oil Transit Chokepoints page refused automated access (HTTP 403).",
            "bordering": border, "bordering_method": f"Countries whose Natural Earth outline lies within {BORDER_KM} km of the chokepoint point (derived)",
            "dependence": dep,
            "risk": {"value": round(sum(scores) / len(scores), 1) if scores else None, "n_scored": len(scores),
                     "basis": "Average overall risk score of the bordering countries (information only; not part of any score)",
                     "bordering": risk_rows},
            "as_of": today,
        })
    doc = {"informational_only": True, "built": today, "chokepoints": out,
           "sources": [{**PW, "datasets": ["PortWatch_chokepoints_database", "Daily_Chokepoints_Data"], "as_of": today},
                       {"source": "CEPII BACI V202601 (2024)", "license": "Etalab Open Licence 2.0", "use": "estimated dependence"},
                       {"source": "Natural Earth 110m countries", "license": "Public domain", "use": "bordering countries (derived)"}],
           "not_available": ["share of world flow (no open source reachable)", "oil / LNG / grain split (PortWatch reports vessel types, not cargo)"]}
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return doc


def main() -> None:
    d = build()
    for c in d["chokepoints"]:
        print(c["name"], "| border:", [b["iso3"] for b in c["bordering"]], "| risk:", c["risk"]["value"], "| 12m transits:", c["traffic"]["last_12_months"]["transits"],
              "| dep top:", [(r["iso3"], r["share"]) for r in c["dependence"]["rows"][:4]])


if __name__ == "__main__":
    main()
