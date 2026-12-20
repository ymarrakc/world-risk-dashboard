"""Commodities feature: informational only. Data rules, provenance, sanity checks, and proof the score is untouched."""

from __future__ import annotations

import json

import pytest

from pipeline import config
from pipeline.commodities import COMMODITIES, hhi, hhi_label, hs_class
from pipeline.config import OUTPUT_DIR

C = OUTPUT_DIR / "commodities"


@pytest.fixture(scope="module")
def profiles():
    return json.loads((C / "profiles.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def docs():
    return {c["id"]: json.loads((C / f"{c['id']}.json").read_text(encoding="utf-8")) for c in COMMODITIES}


def test_hhi_and_classes():
    assert hhi([1.0]) == 1.0 and hhi([0.5, 0.5]) == 0.5 and hhi([0.1] * 10) == pytest.approx(0.1)
    assert hhi_label(0.1) == "diversified" and hhi_label(0.2) == "moderate" and hhi_label(0.6) == "concentrated"
    assert hs_class(27) == "Energy" and hs_class(26) == "Metals and minerals" and hs_class(10) == "Agriculture"
    assert hs_class(87) == "Manufactures" and hs_class(99) == "Other"


def test_shares_hhi_rents_are_in_range(profiles):
    for iso, p in profiles["countries"].items():
        e = p["exports"]
        if e:
            shares = [x["share"] for x in e["top5"]]
            assert all(0 <= s <= 1 for s in shares) and sum(shares) <= 1 + 1e-9, iso
            assert shares == sorted(shares, reverse=True), iso
            assert 0 <= e["hhi"] <= 1 and 0 <= e["commodity_share"] <= 1 + 1e-9, iso
            assert e["dependent"] == (e["commodity_share"] > 0.6), iso
            assert sum(e["classes"].values()) == pytest.approx(1, abs=1e-3), iso
        for key, r in (p["rents"] or {}).items():
            assert r["value"] >= 0, (iso, key)
            assert all(v >= 0 for _, v in r["history"]), (iso, key)
            assert r["year"] and 2005 <= r["year"] <= 2026


def test_every_record_has_source_year_license(profiles, docs):
    s = profiles["sources"]
    assert s["exports"]["source"] and s["exports"]["license"] and s["exports"]["year"]
    assert s["rents"]["license"] and s["rents"]["source_url"].startswith("https://")
    for cid, d in docs.items():
        for part in (d["production"], d["trade"]):
            assert part["source"] and part["source_url"].startswith("https://") and part["license"] and part["year"], cid
        for r in d["production"]["rows"]:
            assert r["value"] > 0 and 0 < r["share"] <= 1 and r["rank"] >= 1, (cid, r)  # missing = absent, never 0
        assert sum(r["share"] for r in d["production"]["rows"]) <= 1.02, cid
        for side in ("exporters", "importers"):
            assert all(0 < r["share"] <= 1 for r in d["trade"][side]), (cid, side)
    assert profiles["informational_only"] is True and "excluded from the risk score" in profiles["note"]


def test_sanity_checks(docs):
    top = lambda cid, n: [r["iso3"] for r in docs[cid]["production"]["rows"][:n]]
    assert {"SAU", "USA", "RUS"} <= set(top("crude_oil", 5))
    assert top("cobalt", 1) == ["COD"]
    assert top("copper", 1) == ["CHL"]
    assert top("soybeans", 1) == ["BRA"]


def test_commodities_never_enter_the_score():
    ids = {i["id"] for i in config.SCORED_INDICATORS}
    for c in COMMODITIES:
        assert c["id"] not in ids
    for bad in ("hhi", "commodity_share", "rents_total"):
        assert bad not in ids


def test_scores_pillars_and_ranks_are_byte_identical_to_before():
    snap = json.loads((config.CURATED_DIR.parent / "validation" / "score_snapshot_pre_commodities.json").read_text(encoding="utf-8"))["countries"]
    now = {c["iso3"]: c for c in json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]}
    assert set(snap) == set(now)
    for iso, s in snap.items():
        for k in ("overall", "rank", "insufficient", "coverage", "pillars", "pillars_raw", "subscores"):
            assert json.dumps(now[iso][k], sort_keys=True) == json.dumps(s[k], sort_keys=True), (iso, k)
