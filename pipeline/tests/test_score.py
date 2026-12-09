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
    log_scaled,
    normalize_weights,
    orient,
    overall_score,
    percentile_rank,
    pillar_scores,
    subscores,
)

IND = [
    {"id": "inflation", "pillar": "economic", "direction": "distance_from_target"},
    {"id": "growth", "pillar": "economic", "direction": "higher_better"},
    {"id": "debt", "pillar": "fiscal", "direction": "higher_worse"},
    {"id": "reserves", "pillar": "fiscal", "direction": "higher_better"},
    {"id": "stability", "pillar": "governance", "direction": "higher_better"},
    {"id": "conflict_fatalities", "pillar": "geopolitical", "subscore": "security", "method": "log_scaled",
     "direction": "higher_worse", "always_available": True},
    {"id": "neighbor_fatalities", "pillar": "geopolitical", "subscore": "security", "method": "log_scaled_spillover",
     "direction": "higher_worse", "always_available": True},
    {"id": "sanctions", "pillar": "geopolitical", "subscore": "security", "method": "points", "max_points": 5,
     "direction": "higher_worse", "always_available": True},
    {"id": "energy", "pillar": "geopolitical", "subscore": "dependency", "direction": "higher_worse"},
    {"id": "food", "pillar": "geopolitical", "subscore": "dependency", "direction": "higher_worse"},
]
W4 = {"economic": 0.25, "fiscal": 0.25, "governance": 0.25, "geopolitical": 0.25}


def frame():
    return pd.DataFrame({
        "inflation": [2.5, 10.0, -3.0, 4.0, np.nan],
        "growth": [3.0, -2.0, 1.0, 2.0, np.nan],
        "debt": [40.0, 120.0, 60.0, 80.0, 50.0],
        "reserves": [12.0, 1.0, 6.0, 3.0, np.nan],
        "stability": [1.2, -2.0, 0.3, -0.5, np.nan],
        "conflict_fatalities": [0.0, 90000.0, 0.0, 100.0, 0.0],
        "neighbor_fatalities": [0.0, 0.0, 90000.0, 0.0, 0.0],
        "sanctions": [0.0, 3.0, 0.0, 0.0, 0.0],
        "energy": [10.0, 80.0, np.nan, 40.0, np.nan],
        "food": [5.0, 30.0, np.nan, 10.0, np.nan],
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
    scores = pd.DataFrame({"inflation": [10.0], "growth": [30.0], "debt": [np.nan], "reserves": [np.nan],
                           "stability": [np.nan]}, index=["X"])
    p = pillar_scores(scores, IND[:5], ["economic", "fiscal", "governance"])
    assert p.loc["X", "economic"] == 20.0     # mean of 10 and 30, NaN skipped (not treated as 0)
    assert np.isnan(p.loc["X", "fiscal"])     # nothing available -> missing, not zero
    assert np.isnan(p.loc["X", "governance"])


def test_pillar_needs_half_of_its_indicators():
    ind = [{"id": f"i{k}", "pillar": "fiscal", "direction": "higher_worse"} for k in range(5)]
    scores = pd.DataFrame({"i0": [50.0, 50.0], "i1": [50.0, 50.0], "i2": [np.nan, 50.0], "i3": [np.nan] * 2, "i4": [np.nan] * 2},
                          index=["TWO", "THREE"])
    p = pillar_scores(scores, ind, ["fiscal"])
    assert np.isnan(p.loc["TWO", "fiscal"]) and p.loc["THREE", "fiscal"] == 50.0  # 3 of 5 needed


def test_default_weights_sum_to_one():
    assert sum(DEFAULT_WEIGHTS.values()) == pytest.approx(1.0)
    assert sum(normalize_weights({"a": 2, "b": 6}).values()) == pytest.approx(1.0)
    with pytest.raises(ValueError):
        normalize_weights({"a": 0, "b": 0})
    with pytest.raises(ValueError):
        normalize_weights({"a": -1, "b": 2})


def test_overall_renormalizes_over_available_pillars():
    p = pd.DataFrame({"economic": [80.0, 80.0], "fiscal": [40.0, 40.0], "governance": [20.0, np.nan],
                      "geopolitical": [np.nan, np.nan]}, index=["A", "B"])
    o = overall_score(p, W4)
    assert o["A"] == pytest.approx((80 + 40 + 20) / 3)
    assert o["B"] == pytest.approx(60.0)  # missing pillars are skipped, never zero


def test_overall_stays_within_0_100_and_pillar_percentiles_too():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    assert out["overall"].dropna().between(0, 100).all()
    for p in PILLARS:
        assert out[f"pillar_{p}"].dropna().between(0, 100).all()
    score_cols = [c for c in out if c.endswith("_score") or c.startswith("pillar_") or c.startswith("sub_")]
    assert out[score_cols].stack().dropna().between(0, 100).all()


def test_changing_weights_changes_ranking_as_expected():
    # P is risky on economics only, Q on governance only
    p = pd.DataFrame({"economic": [90.0, 10.0], "fiscal": [50.0, 50.0], "governance": [10.0, 90.0],
                      "geopolitical": [50.0, 50.0]}, index=["P", "Q"])
    econ_heavy = overall_score(p, {"economic": 0.7, "fiscal": 0.1, "governance": 0.1, "geopolitical": 0.1})
    gov_heavy = overall_score(p, {"economic": 0.1, "fiscal": 0.1, "governance": 0.7, "geopolitical": 0.1})
    assert econ_heavy["P"] > econ_heavy["Q"]
    assert gov_heavy["Q"] > gov_heavy["P"]


def test_solo_pillar_score_equals_that_pillars_percentile():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    pct = out[[f"pillar_{p}" for p in PILLARS]].rename(columns=lambda c: c[len("pillar_"):])
    for p in PILLARS:
        solo = overall_score(pct, {q: (1.0 if q == p else 0.0) for q in PILLARS})
        has = pct[p].notna()
        assert np.allclose(solo[has], pct.loc[has, p])


def test_pillars_are_percentiles_before_weighting():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    # each pillar score IS the percentile rank of its raw score among countries that have it
    for p in PILLARS:
        raw = out[f"pillar_raw_{p}"]
        assert np.allclose(out[f"pillar_{p}"].dropna(), percentile_rank(raw).dropna())
        assert out[f"pillar_{p}"].max() == 100.0


def test_minimum_three_pillars_rule():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    # EEE has only fiscal (debt alone = 1 of 2) ... check: economic none, governance none -> < 3 pillars
    assert out.loc["EEE", "n_pillars"] < 3
    assert bool(out.loc["EEE", "insufficient"]) and np.isnan(out.loc["EEE", "overall"]) and np.isnan(out.loc["EEE", "rank"])
    assert not out.loc["AAA", "insufficient"] and out.loc["AAA", "n_pillars"] == 4


# ---------- geopolitical exposure: security (highest) and dependency (average) ----------

def test_zero_fatalities_map_to_zero_and_the_worst_case_to_100():
    s = log_scaled(pd.Series([0.0, 100.0, 90000.0]), 90000.0)
    assert s.iloc[0] == 0.0 and s.iloc[2] == 100.0 and 0 < s.iloc[1] < 100


def test_security_is_the_highest_component_so_a_war_is_not_diluted():
    sc = indicator_scores(frame(), IND)
    sub = subscores(sc, IND)
    assert sub.loc["BBB", "security"] == 100.0          # at war, also sanctioned: max, not mean
    assert sub.loc["AAA", "security"] == 0.0            # peaceful, no neighbour conflict, no sanctions
    assert sub.loc["CCC", "security"] == 50.0           # neighbour at war: spillover capped at half


def test_missing_dependency_is_not_treated_as_zero():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    assert np.isnan(out.loc["CCC", "sub_dependency"])
    # Stage 2.3: neither (security + 0) / 2 nor security alone: the pillar is unavailable
    assert out.loc["CCC", "sub_security"] == 50.0
    assert np.isnan(out.loc["CCC", "pillar_raw_geopolitical"]) and np.isnan(out.loc["CCC", "pillar_geopolitical"])
    assert out.loc["AAA", "pillar_raw_geopolitical"] == pytest.approx((out.loc["AAA", "sub_security"] + out.loc["AAA", "sub_dependency"]) / 2)


def test_each_real_indicator_is_in_exactly_one_pillar():
    seen = {}
    for i in SCORED_INDICATORS:
        assert i["pillar"] in PILLARS, i["id"]
        assert i["id"] not in seen, f"{i['id']} counted twice"
        seen[i["id"]] = i["pillar"]
    assert {i["subscore"] for i in SCORED_INDICATORS if i["pillar"] == "geopolitical"} == {"security", "dependency"}
    assert "trade_disputes" not in seen  # WTO disputes are context only


# ---------- coverage ----------

def test_coverage_counts_data_limited_indicators():
    v = frame()
    cov = coverage(v, IND)
    assert cov["AAA"] == 1.0
    assert cov["EEE"] == pytest.approx(1 / 7)  # only debt among the 7 data-limited indicators
    out = compute(v, IND, PILLARS, DEFAULT_WEIGHTS)
    assert out["rank"].dropna().min() == 1


def test_rank_one_is_the_least_risky():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    ranked = out.dropna(subset=["rank"])
    assert ranked.loc[ranked["rank"] == 1, "overall"].iloc[0] == ranked["overall"].min()
    assert ranked.loc[ranked["rank"] == ranked["rank"].max(), "overall"].iloc[0] == ranked["overall"].max()


def test_coverage_ignores_always_available_indicators():
    # EEE has 1 of the 7 data-limited indicators; the 3 always-present counts must not lift it to 4/10
    assert coverage(frame(), IND)["EEE"] == pytest.approx(1 / 7)


# ---------- Stage 2: HDI orientation, growth volatility, optional indicators, geopolitical fallback ----------

def test_hdi_is_flipped_higher_hdi_is_lower_risk():
    from pipeline.config import SCORED_INDICATORS as S
    hdi = next(i for i in S if i["id"] == "hdi")
    assert hdi["direction"] == "higher_better" and hdi["pillar"] == "economic"
    sc = indicator_scores(pd.DataFrame({"hdi": [0.95, 0.70, 0.40]}, index=["NOR", "MID", "LOW"]), [hdi])
    assert sc.loc["NOR", "hdi"] == 0.0 and sc.loc["LOW", "hdi"] == 100.0   # raising HDI lowers the risk score


def test_volatility_is_the_sample_std_of_a_known_series():
    from pipeline.transform.indicators import growth_volatility
    hist = [[2016 + k, v] for k, v in enumerate([2, 4, 4, 4, 5, 5, 7, 9, 3, 3])]  # 2016–2025
    vals = [2, 4, 4, 4, 5, 5, 7, 9, 3, 3]
    m = sum(vals) / 10
    expected = (sum((v - m) ** 2 for v in vals) / 9) ** 0.5             # n - 1 (sample), not n
    assert growth_volatility(hist, 2025) == pytest.approx(expected)
    assert growth_volatility(hist, 2025) == pytest.approx(pd.Series(vals).std(ddof=1))
    # 2020 (a shock year) is included like any other year
    shocked = [[y, (-10.0 if y == 2020 else v)] for y, v in hist]
    assert growth_volatility(shocked, 2025) > growth_volatility(hist, 2025)


def test_volatility_needs_8_of_the_10_years():
    from pipeline.transform.indicators import growth_volatility
    full = [[y, float(y % 3)] for y in range(2016, 2026)]
    eight = [r for r in full if r[0] not in (2017, 2019)]
    seven = [r for r in eight if r[0] != 2021]
    assert growth_volatility(eight, 2025) is not None
    assert growth_volatility(seven, 2025) is None                        # missing years are never filled in
    old = [[y, 1.0 + (y % 2)] for y in range(2005, 2016)]                 # outside the window: ignored
    assert growth_volatility(old + seven, 2025) is None


def test_optional_indicators_count_when_present_but_not_toward_the_core_rule():
    inds = [
        {"id": "a", "pillar": "fiscal", "direction": "higher_worse"},
        {"id": "b", "pillar": "fiscal", "direction": "higher_worse"},
        {"id": "x", "pillar": "fiscal", "direction": "higher_worse", "optional": True},
    ]
    v = pd.DataFrame({"a": [1, 2, 3, np.nan], "b": [1, np.nan, 3, np.nan], "x": [np.nan, 5, 1, 9]}, index=list("PQRS"))
    s = indicator_scores(v, inds)
    raw = pillar_scores(s, inds, ["fiscal"])["fiscal"]
    assert raw["Q"] == pytest.approx((s.loc["Q", "a"] + s.loc["Q", "x"]) / 2)  # optional included when present
    assert np.isnan(raw["S"])                                                  # optional alone is not enough
    from pipeline.transform.score import coverage
    assert coverage(v, inds)["P"] == 1.0                                       # not reporting it never lowers coverage


def test_geopolitical_pillar_needs_dependency():
    out = compute(frame(), IND, PILLARS, DEFAULT_WEIGHTS)
    has_dep = out["sub_dependency"].notna()
    assert out.loc[~has_dep, "pillar_geopolitical"].isna().all()
    assert out.loc[has_dep & out["sub_security"].notna(), "pillar_geopolitical"].notna().all()
