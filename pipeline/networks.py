"""Networks (informational only; NEVER part of the score, pillars or weights).

One engine, many networks: every network is a node set, an edge list, a weight, a direction and a meaning,
described by a small config in REGISTRY. Writes new files only, under web/public/data/networks/:
  index.json            the registry (id, label, directed, weight, unit, edge-color rule, source, year, licence)
  <network>.json        nodes, edges (top EDGE_CAP by weight; N = all edges is reported) and per-node metrics
Existing data files are only read (relations.json, alliances.json, countries.json), never written.

Edges are ANNUAL FLOWS (trade values) or recorded relationships, not vessel or shipment movements.

Metrics (computed on the FULL edge list, before the cap):
  weighted degree in / out / total   sum of edge weights
  partner HHI                        sum of squared partner shares (0-1)
  betweenness                        share of weighted shortest paths through a node, distance = 1 / weight
  community                          Louvain modularity communities (trade-type networks), seed 42
Run: python -m pipeline.networks
"""

from __future__ import annotations

import io
import json
import math
import zipfile
from collections import Counter, defaultdict
from datetime import date
from typing import Dict, Iterable, List, Optional, Tuple

import networkx as nx
import pandas as pd
from networkx.algorithms.community import louvain_communities

from pipeline.config import CURATED_DIR, OUTPUT_DIR, RAW_DIR, SANCTION_POINTS

OUT = OUTPUT_DIR / "networks"
VALIDATION_OUT = CURATED_DIR.parent / "validation" / "network_checks.json"
BACI_ZIP = RAW_DIR / "baci" / "BACI_HS22_V202601.zip"
BACI = {"source": "CEPII BACI V202601 (HS 2022), from UN Comtrade", "license": "Etalab Open Licence 2.0", "year": 2024,
        "source_url": "https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37"}
EDGE_CAP = 3000
SEED = 42

# Commodity -> HS 6-digit codes. Only commodities whose mapping is clean (one product, one processing stage) get a
# network; the others are listed with the reason (see SKIPPED).
COMMODITY_HS = {
    "crude_oil": ("Crude oil", [270900], "Energy"),
    "natural_gas": ("Natural gas", [271111, 271121], "Energy"),
    "coal": ("Coal", [270111, 270112, 270119, 270120], "Energy"),
    "wheat": ("Wheat", [100111, 100119, 100191, 100199], "Agriculture"),
    "soybeans": ("Soybeans", [120110, 120190], "Agriculture"),
    "maize": ("Maize", [100510, 100590], "Agriculture"),
}
SKIPPED = {
    "copper": "ores and concentrates (HS 2603) and refined copper (7402, 7403) are different processing stages; adding them double-counts the same metal along the chain",
    "lithium": "the main traded raw form, spodumene concentrate, sits in HS 253090 together with unrelated mineral substances",
    "cobalt": "most cobalt is traded inside copper and nickel intermediates (mattes, hydroxides) whose HS codes are not cobalt-specific",
    "rare_earths": "concentrates are traded under mixed mineral codes, and HS 2846 also covers yttrium and scandium compounds",
}
FUEL = {"crude_oil": "Oil", "natural_gas": "Gas", "coal": "Coal"}
# fixed seats for sanctioning bodies that are not countries
HUB_SEATS = {"EU": ("European Union", 50.8503, 4.3517), "UN": ("UN Security Council", 40.7489, -73.968)}


# ------------------------------------------------------------------------------------------------ metrics
def weighted_degrees(edges: List[dict], directed: bool) -> Dict[str, dict]:
    d: Dict[str, dict] = defaultdict(lambda: {"in": 0.0, "out": 0.0})
    for e in edges:
        if directed:
            d[e["s"]]["out"] += e["w"]
            d[e["t"]]["in"] += e["w"]
        else:
            for n in (e["s"], e["t"]):
                d[n]["in"] += e["w"]
                d[n]["out"] += e["w"]
    return {n: {"in": v["in"], "out": v["out"], "total": v["in"] + v["out"] if directed else v["in"]} for n, v in d.items()}


def partner_hhi(edges: List[dict]) -> Dict[str, float]:
    """Sum of squared partner shares of a node's total edge weight (both directions combined), 0..1."""
    per: Dict[str, Dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for e in edges:
        per[e["s"]][e["t"]] += e["w"]
        per[e["t"]][e["s"]] += e["w"]
    out = {}
    for n, ps in per.items():
        tot = sum(ps.values())
        out[n] = sum((v / tot) ** 2 for v in ps.values()) if tot > 0 else None
    return out


def graph(edges: List[dict], directed: bool) -> nx.Graph:
    g = nx.DiGraph() if directed else nx.Graph()
    for e in edges:
        if e["w"] > 0:
            if g.has_edge(e["s"], e["t"]):  # energy: several fuels per pair -> one edge, summed
                g[e["s"]][e["t"]]["w"] += e["w"]
            else:
                g.add_edge(e["s"], e["t"], w=e["w"])
    for a, b, d in g.edges(data=True):
        d["dist"] = 1.0 / d["w"]
    return g


def betweenness(edges: List[dict], directed: bool) -> Dict[str, float]:
    """Normalized betweenness with distance = 1 / weight (strong ties are short)."""
    g = graph(edges, directed)
    return nx.betweenness_centrality(g, weight="dist", normalized=True) if g.number_of_nodes() > 2 else {}


def communities(edges: List[dict]) -> Dict[str, int]:
    """Louvain modularity communities on the undirected projection (weights summed both ways), seed 42.
    Communities are numbered by size (0 = largest)."""
    g = nx.Graph()
    for e in edges:
        if e["w"] > 0:
            w = g[e["s"]][e["t"]]["w"] + e["w"] if g.has_edge(e["s"], e["t"]) else e["w"]
            g.add_edge(e["s"], e["t"], w=w)
    parts = sorted(louvain_communities(g, weight="w", seed=SEED, resolution=1.0), key=lambda c: (-len(c), min(c)))
    return {n: i for i, c in enumerate(parts) for n in c}


def nmi(a: Dict[str, int], b: Dict[str, int]) -> float:
    """Normalized mutual information (arithmetic-mean normalization) between two labelings of the same nodes."""
    keys = [k for k in a if k in b]
    n = len(keys)
    if n == 0:
        return float("nan")
    pa, pb, pab = Counter(a[k] for k in keys), Counter(b[k] for k in keys), Counter((a[k], b[k]) for k in keys)
    h = lambda c: -sum(v / n * math.log(v / n) for v in c.values())
    mi = sum(v / n * math.log((v / n) / ((pa[x] / n) * (pb[y] / n))) for (x, y), v in pab.items())
    ha, hb = h(pa), h(pb)
    return 0.0 if ha + hb == 0 else 2 * mi / (ha + hb)


def node_metrics(edges: List[dict], directed: bool, with_communities: bool) -> Dict[str, dict]:
    deg = weighted_degrees(edges, directed)
    hhi = partner_hhi(edges)
    btw = betweenness(edges, directed)
    com = communities(edges) if with_communities else {}
    return {n: {"deg_in": d["in"], "deg_out": d["out"], "deg": d["total"], "hhi": hhi.get(n), "btw": btw.get(n, 0.0),
                "community": com.get(n)} for n, d in deg.items()}


# ------------------------------------------------------------------------------------------------ inputs
def baci_flows(codes: Dict[str, List[int]]) -> Tuple[pd.DataFrame, pd.DataFrame, Dict[int, str]]:
    want = {k: cid for cid, ks in codes.items() for k in ks}
    with zipfile.ZipFile(BACI_ZIP) as z:
        cc = pd.read_csv(io.BytesIO(z.read(next(n for n in z.namelist() if n.startswith("country_codes")))))
        iso = dict(zip(cc["country_code"], cc["country_iso3"]))
        tot, sel = [], []
        with z.open(next(n for n in z.namelist() if "_Y2024_" in n)) as f:
            for ch in pd.read_csv(f, usecols=["i", "j", "k", "v"], chunksize=2_000_000):
                tot.append(ch.groupby(["i", "j"], as_index=False)["v"].sum())
                s = ch[ch["k"].isin(want)].copy()
                s["c"] = s["k"].map(want)
                sel.append(s.groupby(["c", "i", "j"], as_index=False)["v"].sum())
    tot = pd.concat(tot).groupby(["i", "j"], as_index=False)["v"].sum()
    sel = pd.concat(sel).groupby(["c", "i", "j"], as_index=False)["v"].sum()
    for df in (tot, sel):
        df["i"], df["j"] = df["i"].map(iso), df["j"].map(iso)
        df["v"] = df["v"] * 1000.0  # BACI values are in thousand US$
    return tot.dropna(), sel.dropna(), iso


def flow_edges(df: pd.DataFrame, nodes: set, exp_tot: Dict[str, float], imp_tot: Dict[str, float], cls: Optional[str] = None) -> List[dict]:
    edges = []
    for s, t, v in zip(df["i"], df["j"], df["v"]):
        if s == t or s not in nodes or t not in nodes or not v > 0:
            continue
        edges.append({"s": s, "t": t, "w": float(v), "cls": cls,
                      "exp_share": v / exp_tot[s] if exp_tot.get(s) else None,
                      "imp_share": v / imp_tot[t] if imp_tot.get(t) else None})
    return edges


def write(net: dict, edges: List[dict], metrics: Dict[str, dict], nodes_meta: List[dict]) -> dict:
    edges = sorted(edges, key=lambda e: -e["w"])
    shipped = [{k: (round(v, 6) if isinstance(v, float) and k in ("exp_share", "imp_share") else round(v, 2) if isinstance(v, float) else v)
                for k, v in e.items() if v is not None} for e in edges[:EDGE_CAP]]
    doc = {**net, "edges_total": len(edges), "edges_shipped": len(shipped), "nodes": nodes_meta,
           "metrics": {n: {k: (round(v, 6) if isinstance(v, float) else v) for k, v in m.items()} for n, m in metrics.items()},
           "edges": shipped}
    (OUT / f"{net['id']}.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return doc


def build() -> dict:
    OUT.mkdir(parents=True, exist_ok=True)
    countries = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    known = {c["iso3"] for c in countries}
    country_nodes = [{"id": c["iso3"], "kind": "country", "name": c["name"]} for c in countries]
    tot, sel, _ = baci_flows({k: v[1] for k, v in COMMODITY_HS.items()})
    exp_tot = tot.groupby("i")["v"].sum().to_dict()   # all partners, incl. non-UN economies
    imp_tot = tot.groupby("j")["v"].sum().to_dict()
    registry, docs = [], {}

    def reg(net: dict) -> dict:
        registry.append({k: v for k, v in net.items() if k not in ("nodes",)})
        return net

    # 1. trade
    trade = reg({"id": "trade", "label": "Trade (all goods)", "directed": True, "weight": "export value", "unit": "US$",
                 "color_rule": "neutral", "family": "trade", "meaning": "Goods exported from one country to another in a year",
                 **BACI})
    e = flow_edges(tot, known, exp_tot, imp_tot)
    docs["trade"] = write(trade, e, node_metrics(e, True, True), country_nodes)

    # 2. one commodity network per cleanly mapped commodity
    for cid, (label, hs, cls) in COMMODITY_HS.items():
        net = reg({"id": f"commodity_{cid}", "label": f"{label} trade", "commodity": cid, "directed": True, "weight": "export value",
                   "unit": "US$", "color_rule": "commodity_class", "class": cls, "family": "commodity", "hs6": hs,
                   "meaning": f"{label} exported from one country to another in a year (HS {', '.join(map(str, hs))})", **BACI})
        e = flow_edges(sel[sel["c"] == cid], known, exp_tot, imp_tot, cls)
        docs[net["id"]] = write(net, e, node_metrics(e, True, True), country_nodes)

    # 3. energy: oil + gas + coal, one edge per pair and fuel
    energy = reg({"id": "energy", "label": "Energy (oil, gas, coal)", "directed": True, "weight": "export value", "unit": "US$",
                  "color_rule": "fuel", "family": "energy", "hs6": {f: COMMODITY_HS[c][1] for c, f in FUEL.items()},
                  "meaning": "Crude oil, natural gas and coal exported from one country to another in a year", **BACI})
    e = []
    for cid, fuel in FUEL.items():
        e += flow_edges(sel[sel["c"] == cid], known, exp_tot, imp_tot, fuel)
    docs["energy"] = write(energy, e, node_metrics(e, True, True), country_nodes)

    # 4. sanctions: sender -> target, weight = severity points of the sender (UN 2; EU, US, UK 1)
    rel = json.loads((OUTPUT_DIR / "relations.json").read_text(encoding="utf-8"))
    pairs: Dict[Tuple[str, str], dict] = {}
    for r in rel["relations"]:
        if r["type"] != "sanction" or r["status"] != "active" or r["to"] not in known:
            continue
        s = r["from"]
        if s not in SANCTION_POINTS:
            continue
        p = pairs.setdefault((s, r["to"]), {"s": s, "t": r["to"], "w": float(SANCTION_POINTS[s]), "cls": "sanction", "n_programs": 0,
                                             "sources": set(), "as_of": r["as_of"]})
        p["n_programs"] += 1
        p["sources"].add(r["source"])
        p["as_of"] = max(p["as_of"], r["as_of"])
    e = [{**p, "sources": sorted(p["sources"]), "year": int(p["as_of"][:4])} for p in pairs.values()]
    sanc_src = sorted({x for p in e for x in p["sources"]})
    sanctions = reg({"id": "sanctions", "label": "Sanctions", "directed": True, "weight": "severity points (UN 2; EU, US, UK 1)",
                     "unit": "points", "color_rule": "sanction", "family": "relations",
                     "meaning": "Active sanctions regimes, sender to target (one edge per sender, weighted by its severity points)",
                     "source": "; ".join(sanc_src), "source_url": "https://www.sanctionsmap.eu/", "license": "Public sources (see Sources page)",
                     "year": max(p["year"] for p in e)})
    hubs = [{"id": h, "kind": "hub", "name": HUB_SEATS[h][0], "lat": HUB_SEATS[h][1], "lng": HUB_SEATS[h][2]} for h in sorted({p["s"] for p in e}) if h in HUB_SEATS]
    docs["sanctions"] = write(sanctions, e, node_metrics(e, True, False), country_nodes + hubs)

    # 5. alliances: bloc hubs with members attached (never member-to-member cliques); undirected, weight 1
    al = json.loads((OUTPUT_DIR / "alliances.json").read_text(encoding="utf-8"))
    e, hubs = [], []
    for b in al["blocs"]:
        hub = f"bloc:{b['id']}"
        hubs.append({"id": hub, "kind": "hub", "name": b["name"], "bloc": b["id"]})
        for m in b["members"]:
            if m["iso3"] in known:
                e.append({"s": hub, "t": m["iso3"], "w": 1.0, "cls": "alliance", "status": m["status"]})
    alliances = reg({"id": "alliances", "label": "Alliances", "directed": False, "weight": "membership (uniform)", "unit": "membership",
                     "color_rule": "neutral", "family": "relations", "meaning": "Bloc hubs with their member countries attached",
                     "source": "Bloc member lists (official pages; Wikipedia x Wikidata for BRICS, ASEAN, Arab League, OPEC)",
                     "source_url": "https://www.wikidata.org/wiki/Property:P463", "license": "Official pages; CC BY-SA 4.0 / CC0",
                     "year": int(al["generated_at"][:4])})
    docs["alliances"] = write(alliances, e, node_metrics(e, False, False), country_nodes + hubs)

    index = {"informational_only": True, "built": date.today().isoformat(),
             "note": "Networks are informational and never enter the risk score. Edges are annual flows or recorded relationships, not vessel movements.",
             "edge_cap": EDGE_CAP, "networks": registry,
             "skipped_commodities": [{"id": k, "reason": v} for k, v in SKIPPED.items()]}
    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    VALIDATION_OUT.write_text(json.dumps(checks(docs, al), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return index


# ------------------------------------------------------------------------------------------------ checks
def checks(docs: Dict[str, dict], al: dict) -> dict:
    def has(edges, s, t, both=True):
        return any((e["s"], e["t"]) == (s, t) or (both and (e["s"], e["t"]) == (t, s)) for e in edges)
    top_trade = docs["trade"]["edges"][:15]
    top_oil = docs["commodity_crude_oil"]["edges"][:15]
    com = {n: m["community"] for n, m in docs["trade"]["metrics"].items() if m.get("community") is not None}
    members = {b["id"]: {m["iso3"] for m in b["members"] if m["status"] == "member"} for b in al["blocs"]}
    eu_coms = Counter(com[n] for n in members["EU"] if n in com)
    main, n_main = eu_coms.most_common(1)[0]
    nmis = {b: round(nmi(com, {n: int(n in members[b]) for n in com}), 3) for b in ("EU", "NATO", "ASEAN", "BRICS")}
    return {
        "built": date.today().isoformat(),
        "largest_trade_edges": [[e["s"], e["t"], round(e["w"] / 1e9, 1)] for e in top_trade],
        "trade_has": {"USA-CHN": has(top_trade, "USA", "CHN"), "USA-CAN": has(top_trade, "USA", "CAN"), "USA-MEX": has(top_trade, "USA", "MEX")},
        "largest_oil_edges": [[e["s"], e["t"], round(e["w"] / 1e9, 1)] for e in top_oil],
        "oil_has_SAU_to_CHN": has(top_oil, "SAU", "CHN", both=False),
        "eu_members_in_largest_eu_community": [n_main, sum(eu_coms.values())],
        "trade_communities": len(set(com.values())),
        "community_members": {str(c): sorted(n for n, k in com.items() if k == c) for c in sorted(set(com.values()))},
        "nmi_vs_bloc_membership": nmis,
    }


def main() -> None:
    idx = build()
    print("networks:", [(n["id"]) for n in idx["networks"]])
    print(json.dumps({k: v for k, v in json.loads(VALIDATION_OUT.read_text()).items() if k != "community_members"}, indent=1))


if __name__ == "__main__":
    main()
