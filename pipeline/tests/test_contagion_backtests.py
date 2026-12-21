"""Contagion backtest input: pre-event matrices, cited shock sizes, observed values in range, skips with reasons."""

from __future__ import annotations

import json
import math

import pytest

from pipeline.config import REPO_ROOT

INPUT = REPO_ROOT / "data" / "validation" / "contagion_backtests_input.json"
RESULTS = REPO_ROOT / "data" / "validation" / "contagion_backtests.json"


@pytest.fixture(scope="module")
def doc() -> dict:
    return json.loads(INPUT.read_text(encoding="utf-8"))


def test_four_events_each_ok_or_skipped_with_a_reason(doc):
    assert [e["id"] for e in doc["events"]] == ["wheat_2022", "gas_2022", "ever_given", "abqaiq_2019"]
    for e in doc["events"]:
        assert e["status"] in ("ok", "skipped")
        if e["status"] == "skipped":
            assert e["reason"]


def test_shocks_are_cited_and_in_range(doc):
    for e in doc["events"]:
        if e["status"] != "ok":
            continue
        assert e["sources"] and all(s["url"].startswith("https://") and s["license"] for s in e["sources"])
        if e["shock"]["type"] == "countries":
            for o in e["shock"]["origins"]:
                assert 0 <= o["severity"] <= 1 and o["source"]
        else:
            assert e["shock"]["cp"] and e["shock"]["seed"]


def test_observed_values_are_finite_and_at_most_one(doc):
    for e in doc["events"]:
        if e["status"] != "ok":
            continue
        assert len(e["observed"]) >= 10
        for iso, v in e["observed"].items():
            assert len(iso) == 3 and math.isfinite(v) and v <= 1  # a fall of at most 100%; a rise is negative


def test_pre_event_matrices_rows_at_most_one(doc):
    for e in doc["events"]:
        if e["status"] != "ok":
            continue
        assert e["W_year"] in (2019, 2021)
        for row in e["W"]["rows"].values():
            assert sum(w for _, w in row) <= 1 + 1e-12


def test_wheat_severity_matches_the_baci_tonnes_it_cites(doc):
    w = next(e for e in doc["events"] if e["id"] == "wheat_2022")
    for o in w["shock"]["origins"]:
        assert o["severity"] == pytest.approx((o["base_t"] - o["event_t"]) / o["base_t"], abs=1e-5)


def test_results_file_lists_every_event():
    res = json.loads(RESULTS.read_text(encoding="utf-8"))
    assert [b["id"] for b in res["backtests"]] == ["wheat_2022", "gas_2022", "ever_given", "abqaiq_2019"]
    for b in res["backtests"]:
        if b["status"] == "ok":
            assert -1 <= b["spearman"] <= 1 and 0 <= b["overlap10"] <= 10 and b["n"] >= 10
