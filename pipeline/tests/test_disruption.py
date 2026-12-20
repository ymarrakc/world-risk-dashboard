"""Disruption inputs: route assignment on a hand-made world, and the shipped files. An exposure estimate, not a forecast."""
from __future__ import annotations

import json
from pathlib import Path

from pipeline.disruption import crossings, exposure_table, hs_class, route_sides

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web" / "public" / "data" / "disruption"

# A tiny world: G (Gulf) | E (Europe, two EU members E1 E2) | A (Asia). Hormuz separates G from everyone;
# Suez separates E from A and G. E1 borders N (land neighbour).
GROUPS = {"GULF": ["G"], "WEST": ["E1", "E2", "N"], "EAST": ["A", "G"]}
ROUTES = {"hormuz": {"side_a": "GULF", "side_b": "*"}, "suez": {"side_a": "WEST", "side_b": "EAST"}}
KNOWN = {"G", "E1", "E2", "N", "A"}
NEIGH = {"E1": ["N"], "N": ["E1"]}
EU = {"E1", "E2"}


def test_crossings_follow_the_side_rules():
    sides = route_sides(ROUTES, GROUPS, KNOWN)
    assert crossings("G", "A", ROUTES, sides, NEIGH, EU) == {"hormuz"}
    assert crossings("G", "E1", ROUTES, sides, NEIGH, EU) == {"hormuz", "suez"}
    assert crossings("A", "E2", ROUTES, sides, NEIGH, EU) == {"suez"}
    assert crossings("E1", "N", ROUTES, sides, NEIGH, EU) == frozenset()   # land neighbours
    assert crossings("E1", "E2", ROUTES, sides, NEIGH, EU) == frozenset()  # intra-EU


def test_exposure_table_groups_trade_by_chokepoint_set():
    flows = [("G", "A", "oil", 60e6), ("G", "E1", "oil", 30e6), ("A", "G", "manufactures", 10e6),
             ("E1", "N", "other", 50e6), ("G", "XXX", "other", 5e6)]  # XXX: not a known country, counts in G's total only
    t = exposure_table(flows, ROUTES, GROUPS, NEIGH, EU, KNOWN)
    g = t["G"]
    assert g["total"] == 105.0                                    # 60 + 30 + 10 + 5, US$ million
    by = {tuple(x["cps"]): x for x in g["groups"]}
    assert by[("hormuz",)]["v"] == 70.0 and by[("hormuz",)]["by_class"] == {"oil": 60.0, "manufactures": 10.0}
    assert by[("hormuz", "suez")]["v"] == 30.0
    assert t["N"]["groups"] == []                                 # only overland trade
    assert t["E1"]["total"] == 80.0 and [x["cps"] for x in t["E1"]["groups"]] == [["hormuz", "suez"]]


def test_hs_classes():
    assert hs_class(270900) == "oil" and hs_class(271019) == "oil" and hs_class(271111) == "lng"
    assert hs_class(100199) == "grain" and hs_class(120190) == "grain" and hs_class(120400) == "other"
    assert hs_class(847130) == "manufactures" and hs_class(870323) == "manufactures" and hs_class(260300) == "other"


def test_shipped_exposure_file():
    d = json.loads((OUT / "exposure.json").read_text())
    assert d["informational_only"] is True and d["estimate_not_forecast"] is True
    assert d["source"].startswith("CEPII BACI") and d["license"] and d["year"] == 2024
    assert set(d["not_estimated"]) == {"panama", "cape_of_good_hope", "taiwan_strait", "lombok"}
    for iso, c in d["countries"].items():
        assert sum(g["v"] for g in c["groups"]) <= c["total"] + 0.5, iso
        for g in c["groups"]:
            assert g["cps"] and set(g["cps"]) <= set(d["estimated"]), iso


def test_shipped_trade_edges_are_complete_and_valid():
    d = json.loads((OUT / "trade_edges.json").read_text())
    net = json.loads((ROOT / "web" / "public" / "data" / "networks" / "trade.json").read_text())
    assert len(d["e"]) == net["edges_total"]
    n = len(d["nodes"])
    for i, j, v in d["e"]:
        assert 0 <= i < n and 0 <= j < n and i != j and v > 0
    top = {(net["edges"][0]["s"], net["edges"][0]["t"])}
    a, b, v = d["e"][0]
    assert (d["nodes"][a], d["nodes"][b]) in top and abs(v - net["edges"][0]["w"] / 1e3) <= 1
