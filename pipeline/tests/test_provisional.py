"""Provisional scores for thin-data countries: official scores and ranks unchanged; the riskiest thin-data countries
appear; the security-only fallback is placed against the official distribution without joining it."""

from __future__ import annotations

import json
import subprocess

import pytest

from pipeline.config import OUTPUT_DIR, REPO_ROOT
from pipeline.transform import provisional as pv

DOC = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))
BY = {c["iso3"]: c for c in DOC["countries"]}
BEFORE = "a46814c"


def test_placed_is_a_percentile_against_the_pool_without_joining_it():
    pool = [10, 20, 30, 40]
    assert pv.placed(5, pool) == 0 and pv.placed(50, pool) == 100
    assert pv.placed(20, pool) == pytest.approx((1 + 0.5) / 4 * 100)  # one below, one equal
    assert pool == [10, 20, 30, 40]


def test_official_scores_and_ranks_unchanged_for_every_ranked_country():
    try:
        old = json.loads(subprocess.run(["git", "show", f"{BEFORE}:web/public/data/countries.json"], cwd=REPO_ROOT, capture_output=True, check=True).stdout)
    except (subprocess.CalledProcessError, FileNotFoundError):
        pytest.skip("commit not available (shallow clone)")
    old_by = {c["iso3"]: c for c in old["countries"]}
    for iso, c in BY.items():
        o = old_by[iso]
        # only the new field differs (B6: names now come from the UN M49 list, checked in test_names.py)
        drop = ("provisional", "name", "former_name")
        assert {k: v for k, v in c.items() if k not in drop} == {k: v for k, v in o.items() if k not in drop}, iso
        if o["rank"]:
            assert "provisional" not in c


def test_thin_data_countries_with_two_pillars_get_a_provisional_score():
    for iso in ("SOM", "SYR", "PRK", "ERI"):
        p = BY[iso]["provisional"]
        assert BY[iso]["insufficient"] and BY[iso]["rank"] is None and p["score"] is not None and p["n_pillars"] >= 2, iso
        assert p["reasons"] and 0 <= p["score"] <= 100
    assert BY["PRK"]["provisional"]["geopolitical_security_only"] is True  # Governance + security-only Geopolitical


def test_provisional_score_is_the_weighted_mean_of_its_pillars():
    for c in DOC["countries"]:
        p = c.get("provisional")
        if p and p["score"] is not None:
            vals = [v for v in p["pillars"].values() if v is not None]
            assert p["score"] == pytest.approx(sum(vals) / len(vals), abs=1e-3)  # equal default weights
            for k in ("economic", "fiscal", "governance"):
                assert p["pillars"][k] == (None if c["pillars"][k] is None else pytest.approx(c["pillars"][k], abs=1e-3))


def test_sudan_is_no_longer_the_riskiest_case_shown():
    ranked = [c["overall"] for c in DOC["countries"] if c["rank"]]
    worst_official = max(ranked)
    assert BY["SDN"]["overall"] == worst_official
    assert BY["PRK"]["provisional"]["score"] > worst_official or BY["SYR"]["provisional"]["score"] > worst_official


def test_every_thin_data_country_has_a_record_and_a_reason():
    for c in DOC["countries"]:
        assert ("provisional" in c) == bool(c["insufficient"])
