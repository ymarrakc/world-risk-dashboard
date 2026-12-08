"""Score math (CLAUDE.md section 10): ranges, direction flips, weights, missing values, coverage."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from pipeline.config import DEFAULT_WEIGHTS, PILLARS, SCORED_INDICATORS
from pipeline.transform.score import (
    compute,
    coverage,
    indicator_scores,
    normalize_weights,
    orient,
    overall_score,
    percentile_rank,
    pillar_scores,
)

IND = [
    {"id": "inflation", "pillar": "economic", "direction": "distance_from_target"},
    {"id": "debt", "pillar": "economic", "direction": "higher_worse"},
    {"id": "reserves", "pillar": "economic", "direction": "higher_better"},
    {"id": "stability", "pillar": "governance", "direction": "higher_better"},
]


def frame():
    return pd.DataFrame({
        "inflation": [2.5, 10.0, -3.0, 4.0, np.nan],
        "debt": [40.0, 120.0, 60.0, 80.0, 50.0],
        "reserves": [12.0, 1.0, 6.0, 3.0, np.nan],
        "stability": [1.2, -2.0, 0.3, -0.5, np.nan],
    }, index=["AAA", "BBB", "CCC", "DDD", "EEE"])


# ---------- percentiles ----------

def test_percentile_bounds_and_endpoints():
    p = percentile_rank(pd.Series([5.0, 1.0, 3.0, 9.0]))
    assert p.min() == 0.0 and p.max() == 100.0
    assert list(p) == pytest.approx([200 / 3, 0.0, 100 / 3, 100.0])


def test_percentile_ties_share_score_and_nan_stays_nan():
    p = percentile_rank(pd.Series([1.0, 1.0, 2.0, np.nan]))
    assert p.iloc[0] == p.iloc[1] == 25.0
    assert p.iloc[2] == 100.0
    assert np.isnan(p.iloc[3])


def test_percentile_single_and_empty():
    assert percentile_rank(pd.Series([7.0])).iloc[0] == 50.0
    assert percentile_rank(pd.Series([np.nan, np.nan])).isna().all()


def test_percentiles_are_outlier_robust():
    # a hyperinflation outlier must not squash everyone else (the reason we use ranks, not z-scores)
    base = percentile_rank(pd.Series([1.0, 2.0, 3.0, 4.0]))
    extreme = percentile_rank(pd.Series([1.0, 2.0, 3.0, 4000.0]))
    assert list(base) == list(extreme)


def test_all_real_indicators_have_known_directions():
    for ind in SCORED_INDICATORS:
        orient(pd.Series([1.0]), ind["direction"])  # raises if unknown


# ---------- direction ----------

def test_orient_directions():
    s = pd.Series([0.0, 2.5, 5.0])
    assert list(orient(s, "higher_worse")) == [0.0, 2.5, 5.0]
    assert list(orient(s, "higher_better")) == [-0.0, -2.5, -5.0]
    assert list(orient(s, "distance_from_target")) == [2.5, 0.0, 2.5]  # deflation is a risk too
    with pytest.raises(ValueError):
        orient(s, "sideways")


def test_raising_reserves_lowers_risk_all_else_equal():
    v = frame()
    before = compute(v, IND, PILLARS, DEFAULT_WEIGHTS).loc["DDD"]
    v.loc["DDD", "reserves"] = 20.0  # now the best-covered country
    after = compute(v, IND, PILLARS, DEFAULT_WEIGHTS).loc["DDD"]
    assert after["reserves_score"] < before["reserves_score"]
    assert after["overall"] < before["overall"]


def test_raising_debt_raises_risk():
    v = frame()
    before = compute(v, IND, PILLARS, DEFAULT_WEIGHTS).loc["AAA", "overall"]
    v.loc["AAA", "debt"] = 500.0
    assert compute(v, IND, PILLARS, DEFAULT_WEIGHTS).loc["AAA", "overall"] > before


def test_inflation_band_is_symmetric():
    s = indicator_scores(pd.DataFrame({"inflation": [2.5, 0.0, 5.0, 20.0]}), IND[:1])["inflation"]
    assert s.iloc[0] == 0.0             # on target = least risky
    assert s.iloc[1] == s.iloc[2]       # 2.5 below target == 2.5 above target
    assert s.iloc[3] == 100.0


# ---------- pillars, weights, overall ----------

def test_pillar_mean_ignores_missing():
    scores = pd.DataFrame({"inflation": [10.0], "debt": [np.nan], "reserves": [30.0],
                           "stability": [np.nan]}, index=["X"])
    p = pillar_scores(scores, IND, PILLARS)
    assert p.loc["X", "economic"] == 20.0     # mean of 10 and 30, NaN skipped (not treated as 0)
    assert np.isnan(p.loc["X", "governance"])  # nothing available -> missing, not zero
    assert np.isnan(p.loc["X", "conflict"])


def test_default_weights_sum_to_one():
    assert sum(DEFAULT_WEIGHTS.values()) == pytest.approx(1.0)
    assert sum(normalize_weights({"a": 2, "b": 6}).values()) == pytest.approx(1.0)
    with pytest.raises(ValueError):
        normalize_weights({"a": 0, "b": 0})
    with pytest.raises(ValueError):
        normalize_weights({"a": -1, "b": 2})


def test_overall_renormalizes_over_available_pillars():
    p = pd.DataFrame({"economic": [80.0, 80.0], "governance": [20.0, np.nan],
                      "conflict": [np.nan, np.nan]}, index=["A", "B"])
    o = overall_score(p, {"economic": 0.45, "governance": 0.35, "conflict": 0.20})
    assert o["A"] == pytest.approx((0.45 * 80 + 0.35 * 20) / 0.80)
    assert o["B"] == pytest.approx(80.0)  # only economic available


def test_overall_stays_within_0_100():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    assert out["overall"].dropna().between(0, 100).all()
    score_cols = [c for c in out if c.endswith("_score") or c.startswith("pillar_")]
    assert out[score_cols].stack().dropna().between(0, 100).all()


def test_changing_weights_changes_ranking_as_expected():
    # P is risky on economics only, Q on governance only
    p = pd.DataFrame({"economic": [90.0, 10.0], "governance": [10.0, 90.0],
                      "conflict": [np.nan, np.nan]}, index=["P", "Q"])
    econ_heavy = overall_score(p, {"economic": 0.9, "governance": 0.1, "conflict": 0.0})
    gov_heavy = overall_score(p, {"economic": 0.1, "governance": 0.9, "conflict": 0.0})
    assert econ_heavy["P"] > econ_heavy["Q"]
    assert gov_heavy["Q"] > gov_heavy["P"]


# ---------- coverage ----------

def test_coverage_and_insufficient_flag():
    v = frame()
    cov = coverage(v, IND)
    assert cov["AAA"] == 1.0
    assert cov["EEE"] == 0.25  # only debt present
    out = compute(v, IND, PILLARS, DEFAULT_WEIGHTS, threshold=0.6)
    assert bool(out.loc["EEE", "insufficient"]) is True
    assert np.isnan(out.loc["EEE", "rank"])      # insufficient countries are not ranked
    assert out["rank"].dropna().min() == 1


def test_rank_one_is_highest_overall():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    ranked = out.dropna(subset=["rank"])
    assert ranked.loc[ranked["rank"] == 1, "overall"].iloc[0] == ranked["overall"].max()


def test_coverage_ignores_always_available_indicators():
    ind = IND + [{"id": "fatalities", "pillar": "conflict", "direction": "higher_worse", "always_available": True}]
    v = frame().assign(fatalities=[0.0, 10.0, 0.0, 5.0, 0.0])
    # EEE has 1 of the 4 data-limited indicators; the always-present count must not lift it to 2/5
    assert coverage(v, ind)["EEE"] == 0.25
