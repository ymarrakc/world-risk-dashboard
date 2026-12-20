"""Schema checks for web/public/data/chokepoints.json (information only, never scored)."""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web" / "public" / "data" / "chokepoints.json"
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@pytest.fixture(scope="module")
def data():
    return json.loads(OUT.read_text())


def test_eleven_chokepoints_informational(data):
    assert data["informational_only"] is True
    assert len(data["chokepoints"]) == 11
    assert len({c["id"] for c in data["chokepoints"]}) == 11
    assert data["not_available"], "unavailable data must be listed"
    for s in data["sources"]:
        assert s["source"] and s["license"]


def test_each_record_has_provenance_and_valid_values(data):
    for c in data["chokepoints"]:
        assert DATE.match(c["as_of"])
        assert -90 <= c["point"]["lat"] <= 90 and -180 <= c["point"]["lng"] <= 180
        t = c["traffic"]
        assert t["source_url"].startswith("https://") and t["license"]
        l12 = t["last_12_months"]
        assert DATE.match(l12["from"]) and DATE.match(l12["to"])
        assert l12["transits"] > 0 and l12["capacity_dwt"] > 0
        assert all(v >= 0 for v in l12["by_type"].values())
        # no open source gives share of world flow: must be null with a note, never invented
        assert c["world_share"] is None and c["world_share_note"]


def test_bordering_and_risk(data):
    for c in data["chokepoints"]:
        assert c["bordering"], c["id"]
        for b in c["bordering"]:
            assert re.match(r"^[A-Z]{3}$", b["iso3"])
            assert 0 <= b["distance_km"] <= 100
            assert isinstance(b["un_member"], bool)
        r = c["risk"]
        assert r["basis"]
        if r["value"] is not None:
            assert 0 <= r["value"] <= 100
            scored = [b["overall"] for b in r["bordering"] if b["overall"] is not None]
            assert r["n_scored"] == len(scored)
            assert abs(r["value"] - sum(scored) / len(scored)) < 0.06


def test_dependence_is_estimated_or_explained(data):
    for c in data["chokepoints"]:
        d = c["dependence"]
        assert d["estimated"] is True
        if d["rows"]:
            assert d["method"] and d["source"]
            for row in d["rows"]:
                assert 0 < row["share"] <= 1
            shares = [r["share"] for r in d["rows"]]
            assert shares == sorted(shares, reverse=True)
        else:
            assert d["not_estimated_reason"], c["id"]


def test_taiwan_strait_flags_non_un_shore(data):
    ts = next(c for c in data["chokepoints"] if c["id"] == "taiwan_strait")
    twn = [b for b in ts["bordering"] if b["iso3"] == "TWN"]
    assert twn and twn[0]["un_member"] is False
