"""Composite risk score. Pure functions on pandas objects; see METHODOLOGY.md for the reasoning.

Pipeline:  raw value -> oriented value (higher = riskier) -> percentile rank 0..100
           -> pillar score (mean of available indicator scores)
           -> overall score (weighted mean of available pillar scores)
"""

from __future__ import annotations

from typing import Dict, Iterable, List, Mapping

import numpy as np
import pandas as pd

from pipeline.config import COVERAGE_THRESHOLD, INFLATION_TARGET


def orient(values: pd.Series, direction: str, target: float = INFLATION_TARGET) -> pd.Series:
    """Make every indicator point the same way: higher = riskier."""
    if direction == "higher_worse":
        return values.astype(float)
    if direction == "higher_better":
        return -values.astype(float)
    if direction == "distance_from_target":
        return (values.astype(float) - target).abs()
    raise ValueError(f"unknown direction {direction!r}")


def percentile_rank(values: pd.Series) -> pd.Series:
    """Percentile rank on 0..100 among the non-missing values.

    score = (average rank - 1) / (n - 1) * 100, so the lowest value gets 0, the highest 100,
    and ties share the same score. Missing values stay NaN. With a single value: 50.
    """
    v = values.astype(float)
    mask = v.notna()
    n = int(mask.sum())
    out = pd.Series(np.nan, index=v.index, dtype=float)
    if n == 0:
        return out
    if n == 1:
        out[mask] = 50.0
        return out
    ranks = v[mask].rank(method="average")
    out[mask] = (ranks - 1) / (n - 1) * 100.0
    return out


def indicator_scores(values: pd.DataFrame, indicators: List[Mapping]) -> pd.DataFrame:
    """values: index = ISO3, columns = indicator ids (raw values). Returns 0..100 risk scores."""
    out = {}
    for ind in indicators:
        col = values[ind["id"]] if ind["id"] in values else pd.Series(np.nan, index=values.index)
        out[ind["id"]] = percentile_rank(orient(col, ind["direction"]))
    return pd.DataFrame(out, index=values.index)


def pillar_scores(scores: pd.DataFrame, indicators: List[Mapping], pillars: Iterable[str]) -> pd.DataFrame:
    """Mean of the available indicator scores in each pillar (NaN if none available)."""
    out = {}
    for p in pillars:
        cols = [i["id"] for i in indicators if i["pillar"] == p and i["id"] in scores]
        out[p] = scores[cols].mean(axis=1, skipna=True) if cols else pd.Series(np.nan, index=scores.index)
    return pd.DataFrame(out, index=scores.index)


def normalize_weights(weights: Mapping[str, float]) -> Dict[str, float]:
    total = float(sum(weights.values()))
    if total <= 0 or any(w < 0 for w in weights.values()):
        raise ValueError("weights must be non-negative and not all zero")
    return {k: float(w) / total for k, w in weights.items()}


def overall_score(pillars: pd.DataFrame, weights: Mapping[str, float]) -> pd.Series:
    """Weighted mean of the pillars that have a score; weights are re-normalized per country
    over its available pillars (a missing pillar is skipped, not treated as zero risk)."""
    w = normalize_weights(weights)
    cols = [p for p in w if p in pillars]
    wv = pd.Series({p: w[p] for p in cols})
    vals = pillars[cols]
    avail = vals.notna()
    num = (vals.fillna(0.0) * wv).sum(axis=1)
    den = (avail * wv).sum(axis=1)
    return num.where(den > 0) / den.where(den > 0)


def coverage(values: pd.DataFrame, indicators: List[Mapping]) -> pd.Series:
    """Share of the data-limited indicators that are present. Indicators flagged
    always_available (complete-by-construction counts such as UCDP fatalities) are left out:
    counting them would make every country look well covered."""
    ids = [i["id"] for i in indicators if not i.get("always_available")] or [i["id"] for i in indicators]
    present = values.reindex(columns=ids).notna().sum(axis=1)
    return present / len(ids)


def compute(values: pd.DataFrame, indicators: List[Mapping], pillars: Iterable[str],
            weights: Mapping[str, float], threshold: float = COVERAGE_THRESHOLD) -> pd.DataFrame:
    """Everything in one frame: <indicator>_score, pillar_<p>, overall, coverage, insufficient, rank."""
    pillars = list(pillars)
    s = indicator_scores(values, indicators)
    p = pillar_scores(s, indicators, pillars)
    out = s.add_suffix("_score").join(p.add_prefix("pillar_"))
    out["overall"] = overall_score(p, weights)
    out["coverage"] = coverage(values, indicators)
    out["insufficient"] = out["coverage"] < threshold
    ranked = out.loc[~out["insufficient"] & out["overall"].notna(), "overall"]
    out["rank"] = ranked.rank(ascending=False, method="min")  # 1 = highest risk
    return out
