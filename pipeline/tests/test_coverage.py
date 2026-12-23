"""Chokepoint coverage: which countries have no estimate. 'Not estimated' must never read as zero."""
from __future__ import annotations

import json
from collections import Counter

import pytest

from pipeline.config import CURATED_DIR, OUTPUT_DIR
from pipeline.coverage import OUT, coverage

DOC = json.loads(OUT.read_text(encoding="utf-8"))
ROUTES = json.loads((CURATED_DIR / "chokepoint_routes.json").read_text(encoding="utf-8"))
BOTH = json.loads((CURATED_DIR / "chokepoint_both_coasts.json").read_text(encoding="utf-8"))
KNOWN = {c["iso3"] for c in json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]}


def missing(cid):
    return {r["iso3"] for r in DOC["chokepoints"][cid]["not_estimated"]}


def test_shipped_file_is_what_the_pipeline_step_produces():
    assert DOC["chokepoints"] == coverage(ROUTES, BOTH, KNOWN)
    assert set(DOC["chokepoints"]) == set(ROUTES["routes"])
    assert DOC["source"] and DOC["source_url"].startswith("https://") and len(DOC["as_of"]) == 10
    assert all(len(r["reason"]) > 20 and r["iso3"] in KNOWN for c in DOC["chokepoints"].values() for r in c["not_estimated"])


def test_two_list_chokepoints_every_country_is_in_exactly_one_place():
    for cid in ("suez", "bab_el_mandeb", "malacca", "gibraltar"):
        r = ROUTES["routes"][cid]
        a, b = set(ROUTES["groups"][r["side_a"]]), set(ROUTES["groups"][r["side_b"]])
        assert missing(cid) | a | b == KNOWN and not missing(cid) & (a | b), cid
    assert {"DEU", "FRA", "ESP", "EGY", "SAU"} <= missing("suez")


def test_curated_lists_for_the_open_sided_chokepoints():
    assert missing("hormuz") == {"SAU", "IRN", "OMN", "ARE"}
    assert missing("bosporus") == {"TUR", "RUS"}
    assert missing("danish_straits") == {"DEU", "SWE", "DNK", "RUS"}
    assert not missing("hormuz") & {"QAT", "IRQ", "BHR", "KWT"}
    assert "ARE" in ROUTES["groups"]["GULF"]  # stays in the group, so its partners' numbers do not change


def test_a_country_on_a_route_side_cannot_be_listed_as_not_estimated():
    bad = json.loads(json.dumps(BOTH))
    bad["both_sides"]["hormuz"]["QAT"] = "wrong on purpose"
    with pytest.raises(ValueError):
        coverage(ROUTES, bad, KNOWN)
    bad = json.loads(json.dumps(BOTH))
    bad["in_route_group"] = {}  # the UAE needs its named exception
    with pytest.raises(ValueError):
        coverage(ROUTES, bad, KNOWN)


def _coast(boxes):
    """Countries with a coast edge (an edge no other country shares) whose midpoint is inside any of the lng/lat boxes, on the drawn map."""
    feats = json.loads((OUTPUT_DIR / "countries.geojson").read_text(encoding="utf-8"))["features"]
    edges = {}
    for f in feats:
        g = f["geometry"]
        for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
            ring = [(round(p[0], 2), round(p[1], 2)) for p in poly[0]]
            edges.setdefault(f["properties"]["iso3"], set()).update(frozenset(e) for e in zip(ring, ring[1:]) if e[0] != e[1])
    n = Counter(e for s in edges.values() for e in s)

    def inside(e):
        x, y = (sum(p[k] for p in e) / 2 for k in (0, 1))
        return any(x0 <= x <= x1 and y0 <= y <= y1 for x0, x1, y0, y1 in boxes)
    return {i for i, s in edges.items() if i in KNOWN and any(n[e] == 1 and inside(e) for e in s)}


# lng/lat boxes of the enclosed sea; and a box on the open side for each listed country
@pytest.mark.parametrize("cid,inner,outer", [
    ("hormuz", [(47.5, 56.25, 23.9, 30.6)], [(56.3, 62, 16.5, 26.0), (34.5, 43.2, 16, 28.5)]),  # Gulf | Gulf of Oman, Arabian Sea, Red Sea
    ("bosporus", [(27.4, 42, 41.1, 47.3)], [(19, 36.3, 30.5, 40.95), (28, 60, 59.4, 72)]),      # Black Sea | Aegean, Mediterranean, Baltic, Arctic
    ("danish_straits", [(11.0, 30.5, 53.6, 55.6), (12.9, 30.5, 55.3, 66)], [(4, 12.4, 53.2, 59.5), (32, 42, 43, 47.3)]),  # Baltic | North Sea, Kattegat, Black Sea
])
def test_curated_countries_have_both_coasts_on_the_drawn_map_and_no_other_country_does(cid, inner, outer):
    both = _coast(inner) & _coast(outer)
    assert both == missing(cid)
