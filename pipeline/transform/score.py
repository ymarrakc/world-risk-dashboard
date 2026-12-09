"""Composite risk score. Pure functions on pandas objects; see METHODOLOGY.md for the reasoning.

Four pillars (each indicator in exactly one):
  A economic, B fiscal & external, C governance   -> indicator percentile (higher = riskier),
                                                     pillar raw = mean of available indicator scores
  D geopolitical exposure = 50/50 of two sub-scores:
      security   = HIGHEST of absolute 0–100 components (log-scaled fatalities, neighbour
                   spillover capped at 50, sanction / embargo severity points); 0 risk -> 0
      dependency = AVERAGE of indicator percentiles (energy imports, trade openness, partner
                   concentration); needs 2 of its 3 indicators
      Stage 2.3: the pillar is unavailable when dependency is missing (it used to fall back to
      security alone, which made small states with missing trade data look safe)
  Optional indicators (Stage 2.2, external debt) count in the pillar mean when present but never
  toward its minimum-indicator rule or toward coverage.
Each pillar raw score -> percentile among countries that have the pillar (BEFORE weighting).
Overall = weighted mean of the pillar percentiles a country has; >= MIN_PILLARS pillars required.
"""

from __future__ import annotations

from typing import Dict, Iterable, List, Mapping

import numpy as np
import pandas as pd

import math

from pipeline.config import (COVERAGE_THRESHOLD, INFLATION_TARGET, MIN_PILLARS, PILLAR_MIN_SHARE,
                             SPILLOVER_CAP)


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


def log_scaled(values: pd.Series, ref: float, cap: float = 100.0) -> pd.Series:
    """cap * log10(1+v) / log10(1+ref), clipped to [0, cap]. Zero maps to exactly 0, the worst
    case (ref) to cap; the log keeps a 100-death conflict visible next to a 90,000-death war."""
    v = values.astype(float).clip(lower=0)
    if not ref or ref <= 0:
        return v.where(v.isna(), 0.0)
    return (cap * np.log10(1 + v) / math.log10(1 + ref)).clip(upper=cap)


def security_component(values: pd.Series, ind: Mapping, ref: float) -> pd.Series:
    method = ind["method"]
    if method == "log_scaled":
        return log_scaled(values, ref)
    if method == "log_scaled_spillover":
        return log_scaled(values, ref, cap=SPILLOVER_CAP)
    if method == "points":
        return (100.0 * values.astype(float) / float(ind["max_points"])).clip(0, 100)
    raise ValueError(f"unknown security method {method!r}")


def indicator_scores(values: pd.DataFrame, indicators: List[Mapping]) -> pd.DataFrame:
    """values: index = ISO3, columns = indicator ids (raw values). Returns 0..100 risk scores:
    percentiles, except security components (absolute scale, see security_component)."""
    out = {}
    ref = float(values["conflict_fatalities"].max()) if "conflict_fatalities" in values else 0.0
    for ind in indicators:
        col = values[ind["id"]] if ind["id"] in values else pd.Series(np.nan, index=values.index)
        if ind.get("subscore") == "security":
            out[ind["id"]] = security_component(col, ind, ref)
        else:
            out[ind["id"]] = percentile_rank(orient(col, ind["direction"]))
    return pd.DataFrame(out, index=values.index)


def subscores(scores: pd.DataFrame, indicators: List[Mapping]) -> pd.DataFrame:
    """security = max of its components; dependency = mean of available components
    (needs at least half of them, else NaN = missing)."""
    sec = [i["id"] for i in indicators if i.get("subscore") == "security"]
    dep = [i["id"] for i in indicators if i.get("subscore") == "dependency"]
    out = pd.DataFrame(index=scores.index)
    out["security"] = scores[sec].max(axis=1, skipna=True) if sec else np.nan
    if dep:
        n = scores[dep].notna().sum(axis=1)
        out["dependency"] = scores[dep].mean(axis=1, skipna=True).where(n >= math.ceil(len(dep) * PILLAR_MIN_SHARE))
    else:
        out["dependency"] = np.nan
    return out


def pillar_scores(scores: pd.DataFrame, indicators: List[Mapping], pillars: Iterable[str]) -> pd.DataFrame:
    """Raw pillar scores. A–C: mean of the available indicator scores (optional ones included when
    present), if at least PILLAR_MIN_SHARE of the pillar's CORE indicators exist (else NaN).
    Geopolitical: 50/50 of the security and dependency sub-scores; NaN when either is missing."""
    out = {}
    subs = subscores(scores, indicators)
    for p in pillars:
        cols = [i["id"] for i in indicators if i["pillar"] == p and i["id"] in scores]
        if not cols:
            out[p] = pd.Series(np.nan, index=scores.index)
        elif any(i.get("subscore") for i in indicators if i["pillar"] == p):
            out[p] = subs[["security", "dependency"]].mean(axis=1).where(subs["security"].notna() & subs["dependency"].notna())
        else:
            core = [i["id"] for i in indicators if i["pillar"] == p and i["id"] in scores and not i.get("optional")]
            n = scores[core].notna().sum(axis=1)
            out[p] = scores[cols].mean(axis=1, skipna=True).where(n >= math.ceil(len(core) * PILLAR_MIN_SHARE))
    return pd.DataFrame(out, index=scores.index)


def pillar_percentiles(raw: pd.DataFrame) -> pd.DataFrame:
    """Each pillar's raw score -> percentile among the countries that have it. Done BEFORE
    weighting: averaging compresses a pillar toward the middle (more indicators, more
    compression), so without this a pillar with many indicators would have less real influence
    than its slider says."""
    return raw.apply(percentile_rank)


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
    counting them would make every country look well covered. Optional indicators (reported only
    by some income groups) are left out too, so not reporting them never lowers coverage."""
    ids = [i["id"] for i in indicators if not i.get("always_available") and not i.get("optional")] or [i["id"] for i in indicators]
    present = values.reindex(columns=ids).notna().sum(axis=1)
    return present / len(ids)


def compute(values: pd.DataFrame, indicators: List[Mapping], pillars: Iterable[str],
            weights: Mapping[str, float], threshold: float = COVERAGE_THRESHOLD,
            min_pillars: int = MIN_PILLARS) -> pd.DataFrame:
    """Everything in one frame: <indicator>_score, sub_security, sub_dependency, pillar_raw_<p>,
    pillar_<p> (percentile), overall, n_pillars, coverage, insufficient, rank."""
    pillars = list(pillars)
    s = indicator_scores(values, indicators)
    subs = subscores(s, indicators)
    raw = pillar_scores(s, indicators, pillars)
    pct = pillar_percentiles(raw)
    out = s.add_suffix("_score").join(subs.add_prefix("sub_")).join(raw.add_prefix("pillar_raw_")).join(pct.add_prefix("pillar_"))
    out["n_pillars"] = pct.notna().sum(axis=1)
    out["coverage"] = coverage(values, indicators)
    # insufficient = fewer than 3 of 4 pillars OR coverage below the threshold (80%)
    out["insufficient"] = (out["n_pillars"] < min_pillars) | (out["coverage"] < threshold)
    out["overall"] = overall_score(pct, weights).where(~out["insufficient"])
    ranked = out.loc[~out["insufficient"] & out["overall"].notna(), "overall"]
    out["rank"] = ranked.rank(ascending=True, method="min")  # 1 = LEAST risky (lowest overall), N = riskiest
    return out
