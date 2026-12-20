"""Schema of web/public/data/us_states.json (information only, never scored)."""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from pipeline.us_states import FIPS, rank_desc

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "web" / "public" / "data" / "us_states.json"


@pytest.fixture(scope="module")
def d():
    return json.loads(OUT.read_text())


def test_fifty_states_and_dc_matching_the_map(d):
    assert len(d["states"]) == 51 == len(FIPS)
    admin1 = json.loads((ROOT / "web" / "public" / "data" / "admin1" / "USA.json").read_text())
    assert {f["properties"]["code"] for f in admin1["regions"]["features"]} == set(d["states"])


def test_informational_with_sources_licences_and_dates(d):
    assert d["informational_only"] is True and "never part of the country risk score" in d["note"]
    for k, s in d["sources"].items():
        assert s["source"] and s["url"].startswith("https://") and "Public domain" in s["license"], k
        assert re.match(r"^\d{4}-\d{2}-\d{2}$", s["as_of"]), k
    assert d["not_available"] and any("EIA" in x for x in d["not_available"])
    for m in d["measures"]:
        assert m["source"] in d["sources"] and m["period"] is not None and m["unit"]


def test_values_series_and_ranks(d):
    ids = [m["id"] for m in d["measures"]]
    for k, st in d["states"].items():
        assert re.match(r"^US-[A-Z]{2}$", k) and st["name"]
        for m in ids:
            v = st["values"].get(m)
            if v is not None:
                assert isinstance(v["value"], (int, float)) and ("year" in v or "period" in v)
        for m, pts in st["series"].items():
            ps = [p for p, _ in pts]
            assert ps == sorted(ps), (k, m)
        for m, r in st["ranks"].items():
            assert 1 <= r <= 50, (k, m)
    assert d["states"]["US-DC"]["ranks"] == {}  # DC shown, not ranked
    for m in ids:  # ranks among the 50 states are a permutation of 1..n
        rs = sorted(st["ranks"][m] for st in d["states"].values() if m in st["ranks"])
        assert rs == list(range(1, len(rs) + 1)) and len(rs) >= 40, m


def test_population_sanity(d):
    tot = sum(st["values"]["population"]["value"] for st in d["states"].values())
    assert 3.3e8 < tot < 3.5e8  # US resident population, 2024
    assert d["states"]["US-CA"]["ranks"]["population"] == 1 and d["states"]["US-TX"]["ranks"]["population"] == 2


def test_shares_sum_to_at_most_one(d):
    for m, sh in d["shares"].items():
        assert sum(r["share"] for r in sh["top"]) <= 1.0001, m
        assert all(0 < r["share"] <= 1 for r in sh["top"]), m


def test_rank_helper_excludes_dc_and_missing():
    assert rank_desc({"US-CA": 3.0, "US-TX": 5.0, "US-DC": 9.0, "US-WY": None}) == {"US-TX": 1, "US-CA": 2}
