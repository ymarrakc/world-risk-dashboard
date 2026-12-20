"""Disruption ("what if") inputs: an EXPOSURE estimate, not a forecast. Informational only, never scored.

Writes
  web/public/data/disruption/exposure.json      each country's 2024 goods trade grouped by the SET of chokepoints
                                                 it would cross by sea (curated route rules), split by product class
  web/public/data/disruption/trade_edges.json   every bilateral trade flow between UN members (all 24k edges, compact),
                                                 for network removal scenarios (the Networks file ships only the top 3,000)

Method (METHODOLOGY §16). A pair (X, Y) crosses chokepoint c when the curated rule for c puts X and Y on opposite sides
(data/curated/chokepoint_routes.json, the same rules as the chokepoint dependence estimate); land neighbours and intra-EU
pairs are assumed to trade overland and cross nothing. The browser computes, for a scenario that reduces chokepoint c by
r_c (0..1):  exposure(X) = sum over groups g of  trade_g x max_{c in g} r_c   /  total trade of X.
The max (not a sum) keeps trade that crosses two disrupted chokepoints (Bab-el-Mandeb and Suez) from counting twice.

Run: python -m pipeline.disruption   (needs the BACI zip in data/raw/baci/, not committed)
"""
from __future__ import annotations

import io
import json
import zipfile
from collections import defaultdict
from datetime import date
from typing import Dict, FrozenSet, Iterable, List, Set, Tuple

import pandas as pd

from pipeline.config import CURATED_DIR, OUTPUT_DIR
from pipeline.networks import BACI_ZIP

OUT = OUTPUT_DIR / "disruption"
SOURCE = "CEPII BACI V202601 (HS 2022), from UN Comtrade"
SOURCE_URL = "https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37"
LICENSE = "Etalab Open Licence 2.0"
YEAR = 2024

# Product classes by HS code (value split, not tonnage). "Manufactures" is a proxy for containerised goods.
CLASSES = {
    "oil": "Crude oil and petroleum products (HS 2709, 2710)",
    "lng": "Liquefied natural gas (HS 271111)",
    "grain": "Cereals and soybeans (HS chapter 10, HS 1201)",
    "manufactures": "Manufactures, mostly containerised (HS chapters 84-96)",
    "other": "Everything else",
}


def hs_class(k: int) -> str:
    """HS 2022 six-digit code -> product class."""
    if k // 100 in (2709, 2710):
        return "oil"
    if k == 271111:
        return "lng"
    if k // 10000 == 10 or k // 100 == 1201:
        return "grain"
    if 84 <= k // 10000 <= 96:
        return "manufactures"
    return "other"


def crossings(x: str, y: str, routes: Dict[str, dict], sides: Dict[str, Tuple[Set[str], Set[str]]],
              neighbours: Dict[str, List[str]], eu: Set[str]) -> FrozenSet[str]:
    """The chokepoints trade between x and y crosses under the curated rules (empty for land neighbours and intra-EU)."""
    if y in neighbours.get(x, []) or (x in eu and y in eu):
        return frozenset()
    out = []
    for cid in routes:
        a, b = sides[cid]
        if (x in a and y in b) or (x in b and y in a):
            out.append(cid)
    return frozenset(out)


def route_sides(routes: Dict[str, dict], groups: Dict[str, List[str]], known: Set[str]) -> Dict[str, Tuple[Set[str], Set[str]]]:
    sides = {}
    for cid, r in routes.items():
        a = set(groups[r["side_a"]])
        b = set(groups[r["side_b"]]) if r["side_b"] != "*" else (known - a)
        sides[cid] = (a, b)
    return sides


def exposure_table(flows: Iterable[Tuple[str, str, str, float]], routes: Dict[str, dict], groups: Dict[str, List[str]],
                   neighbours: Dict[str, List[str]], eu: Set[str], known: Set[str]) -> Dict[str, dict]:
    """flows: (exporter, importer, class, US$). For each known country: total trade (exports + imports, all partners),
    by class, and the trade grouped by the set of chokepoints crossed (only non-empty sets are kept)."""
    sides = route_sides(routes, groups, known)
    memo: Dict[Tuple[str, str], FrozenSet[str]] = {}
    total = defaultdict(float)
    total_cls: Dict[str, Dict[str, float]] = defaultdict(lambda: defaultdict(float))
    grp: Dict[str, Dict[FrozenSet[str], Dict[str, float]]] = defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
    for i, j, cls, v in flows:
        if i == j or not v > 0:
            continue
        for x, y in ((i, j), (j, i)):
            if x not in known:
                continue
            total[x] += v
            total_cls[x][cls] += v
            if y not in known:
                continue
            key = (x, y)
            if key not in memo:
                memo[key] = crossings(x, y, routes, sides, neighbours, eu)
            s = memo[key]
            if s:
                grp[x][s][cls] += v
    out = {}
    for x in sorted(total):
        groups_x = []
        for s, by in sorted(grp[x].items(), key=lambda kv: -sum(kv[1].values())):
            groups_x.append({"cps": sorted(s), "v": round(sum(by.values()) / 1e6, 1),
                             "by_class": {c: round(by[c] / 1e6, 1) for c in CLASSES if by.get(c)}})
        out[x] = {"total": round(total[x] / 1e6, 1), "by_class": {c: round(total_cls[x][c] / 1e6, 1) for c in CLASSES if total_cls[x].get(c)},
                  "groups": groups_x}
    return out


def read_baci() -> pd.DataFrame:
    """BACI 2024 summed to exporter x importer x class, values in US$."""
    parts = []
    with zipfile.ZipFile(BACI_ZIP) as z:
        cc = pd.read_csv(io.BytesIO(z.read(next(n for n in z.namelist() if n.startswith("country_codes")))))
        iso = dict(zip(cc["country_code"], cc["country_iso3"]))
        with z.open(next(n for n in z.namelist() if "_Y2024_" in n)) as f:
            for ch in pd.read_csv(f, usecols=["i", "j", "k", "v"], chunksize=2_000_000):
                k = ch["k"]
                cls = pd.Series("other", index=ch.index)
                cls[(k // 10000).between(84, 96)] = "manufactures"
                cls[(k // 10000 == 10) | (k // 100 == 1201)] = "grain"
                cls[k == 271111] = "lng"
                cls[(k // 100).isin([2709, 2710])] = "oil"
                ch = ch.assign(c=cls)
                parts.append(ch.groupby(["i", "j", "c"], as_index=False)["v"].sum())
    df = pd.concat(parts).groupby(["i", "j", "c"], as_index=False)["v"].sum()
    df["i"], df["j"] = df["i"].map(iso), df["j"].map(iso)
    df["v"] = df["v"] * 1000.0  # BACI values are in thousand US$
    return df.dropna()


def build() -> dict:
    countries = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    known = {c["iso3"] for c in countries}
    neighbours = {c["iso3"]: c.get("neighbours") or [] for c in countries}
    al = json.loads((OUTPUT_DIR / "alliances.json").read_text(encoding="utf-8"))
    eu = {m["iso3"] for b in al["blocs"] if b["id"] == "EU" for m in b["members"]}
    rt = json.loads((CURATED_DIR / "chokepoint_routes.json").read_text(encoding="utf-8"))
    df = read_baci()
    table = exposure_table(zip(df["i"], df["j"], df["c"], df["v"]), rt["routes"], rt["groups"], neighbours, eu, known)
    today = date.today().isoformat()
    OUT.mkdir(parents=True, exist_ok=True)
    doc = {
        "informational_only": True, "estimate_not_forecast": True, "built": today, "year": YEAR, "unit": "US$ million",
        "source": SOURCE, "source_url": SOURCE_URL, "license": LICENSE, "classes": CLASSES,
        "route_rules": "data/curated/chokepoint_routes.json (side groups per chokepoint; land neighbours and intra-EU pairs cross nothing)",
        "estimated": sorted(rt["routes"]), "not_estimated": rt["not_estimated"],
        "method": "exposure = sum over groups of trade x the largest reduction among the group's chokepoints, divided by total trade "
                  "(exports + imports, all partners). Static 2024 trade; no price effects, no rerouting, no stockpiles.",
        "countries": table,
    }
    (OUT / "exposure.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # every bilateral flow between UN members (same filter as the Networks trade edges), compact
    tot = df.groupby(["i", "j"], as_index=False)["v"].sum()
    nodes = sorted(known)
    idx = {n: k for k, n in enumerate(nodes)}
    e = [[idx[i], idx[j], max(1, int(round(v / 1e3)))] for i, j, v in zip(tot["i"], tot["j"], tot["v"])
         if i != j and i in idx and j in idx and v > 0]
    e.sort(key=lambda r: -r[2])
    (OUT / "trade_edges.json").write_text(json.dumps({
        "source": SOURCE, "source_url": SOURCE_URL, "license": LICENSE, "year": YEAR, "unit": "US$ thousand",
        "note": "Every goods flow between UN member states (exporter -> importer), for network removal scenarios.",
        "nodes": nodes, "e": e}, separators=(",", ":")), encoding="utf-8")
    return {"countries": len(table), "edges": len(e)}


if __name__ == "__main__":
    print(build())
