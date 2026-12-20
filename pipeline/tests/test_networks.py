"""Networks feature: informational only. Edge rules, provenance, metrics, sanity checks."""

from __future__ import annotations

import json

import pytest

from pipeline import config
from pipeline.config import OUTPUT_DIR
from pipeline.networks import communities, nmi, partner_hhi, weighted_degrees

N = OUTPUT_DIR / "networks"


@pytest.fixture(scope="module")
def index():
    return json.loads((N / "index.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def nets(index):
    return {n["id"]: json.loads((N / f"{n['id']}.json").read_text(encoding="utf-8")) for n in index["networks"]}


def test_metric_formulas():
    e = [{"s": "A", "t": "B", "w": 3.0}, {"s": "A", "t": "C", "w": 1.0}]
    d = weighted_degrees(e, True)
    assert d["A"] == {"in": 0.0, "out": 4.0, "total": 4.0} and d["B"]["in"] == 3.0
    h = partner_hhi(e)
    assert h["A"] == pytest.approx(0.75 ** 2 + 0.25 ** 2) and h["B"] == 1.0
    assert nmi({"a": 0, "b": 0, "c": 1}, {"a": 5, "b": 5, "c": 7}) == pytest.approx(1.0)
    assert nmi({"a": 0, "b": 1, "c": 0, "d": 1}, {"a": 0, "b": 0, "c": 1, "d": 1}) == pytest.approx(0.0, abs=1e-12)
    two = [{"s": a, "t": b, "w": 10.0} for a, b in [("A", "B"), ("B", "C"), ("A", "C"), ("D", "E"), ("E", "F"), ("D", "F")]] + [{"s": "C", "t": "D", "w": 0.1}]
    c = communities(two)
    assert c["A"] == c["B"] == c["C"] and c["D"] == c["E"] == c["F"] and c["A"] != c["D"]


def test_edges_are_valid(index, nets):
    known = {c["iso3"] for c in json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]}
    for nid, d in nets.items():
        assert d["source"] and d["year"] and d["license"] and d["source_url"].startswith("https://"), nid
        ids = {n["id"] for n in d["nodes"]}
        hubs = {n["id"] for n in d["nodes"] if n["kind"] == "hub"}
        assert ids - hubs <= known, nid                                   # countries are known UN members
        for e in d["edges"]:
            assert e["w"] >= 0 and e["s"] != e["t"], (nid, e)             # non-negative, no self-loops
            assert e["s"] in ids and e["t"] in ids, (nid, e)
            for k in ("exp_share", "imp_share"):
                assert k not in e or 0 <= e[k] <= 1, (nid, e)
        ws = [e["w"] for e in d["edges"]]
        assert ws == sorted(ws, reverse=True) and d["edges_shipped"] <= d["edges_total"]
        for n, m in d["metrics"].items():
            assert m["deg"] >= 0 and 0 <= m["btw"] <= 1, (nid, n)
            assert m["hhi"] is None or 0 <= m["hhi"] <= 1, (nid, n)
    for e in nets["sanctions"]["edges"]:                                  # per-edge source and year
        assert e["sources"] and e["year"] and e["w"] in (1, 2)
    assert all(e["s"].startswith("bloc:") for e in nets["alliances"]["edges"])  # hubs, never member-to-member
    assert index["informational_only"] and "not vessel movements" in index["note"]
    assert {s["id"] for s in index["skipped_commodities"]} == {"copper", "lithium", "cobalt", "rare_earths"}


def test_sanity_checks_from_the_data():
    c = json.loads((config.CURATED_DIR.parent / "validation" / "network_checks.json").read_text(encoding="utf-8"))
    assert all(c["trade_has"].values()), c["trade_has"]
    assert c["oil_has_SAU_to_CHN"]
    n, of = c["eu_members_in_largest_eu_community"]
    assert n / of >= 0.8
    for v in c["nmi_vs_bloc_membership"].values():
        assert 0 <= v <= 1


def test_networks_never_enter_the_score():
    ids = {i["id"] for i in config.SCORED_INDICATORS}
    assert not ids & {"deg", "btw", "hhi", "community", "trade", "energy", "sanctions_network"}
