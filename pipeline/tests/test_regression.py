"""Regression: old (3-pillar) vs new (4-pillar) scores; the documented biggest movers stay true."""

from __future__ import annotations

import json

from pipeline.config import CURATED_DIR, OUTPUT_DIR
from pipeline.validation.rank_changes import OUT, SNAPSHOT, compute

REASONS = CURATED_DIR.parent / "validation" / "rank_change_reasons.json"


def test_documented_rank_changes_match_the_data():
    old = json.loads(SNAPSHOT.read_text(encoding="utf-8"))["countries"]
    new = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    now = compute(old, new)
    saved = json.loads(OUT.read_text(encoding="utf-8"))
    assert [r["iso3"] for r in now["top_movers"]] == [r["iso3"] for r in saved["top_movers"]]
    assert [r["change"] for r in now["top_movers"]] == [r["change"] for r in saved["top_movers"]]


def test_every_top_mover_has_a_written_reason():
    saved = json.loads(OUT.read_text(encoding="utf-8"))
    reasons = json.loads(REASONS.read_text(encoding="utf-8"))["reasons"]
    for r in saved["top_movers"]:
        assert reasons.get(r["iso3"]), f"no documented reason for {r['iso3']}"


def test_ranking_is_broadly_stable_and_the_extremes_hold():
    saved = json.loads(OUT.read_text(encoding="utf-8"))
    # vs the ORIGINAL 3-pillar snapshot; the cumulative median move rose from 17 to 22 with Stage 2 (logged in AGENT_LOG)
    assert saved["median_abs_change"] <= 25  # most countries move moderately; big movers are explained
    new = {c["iso3"]: c for c in json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]}
    n = sum(1 for c in new.values() if c["rank"])
    worst10 = {i for i, c in new.items() if c["rank"] and c["rank"] > n - 10}   # rank 1 = least risky
    assert {"SDN", "YEM"} <= worst10                # the worst cases stay at the riskiest end
    assert new["SYR"]["insufficient"]               # Syria: coverage below 80%, shown but not ranked
    assert new["UKR"]["rank"] > n - 10              # a war is not diluted
