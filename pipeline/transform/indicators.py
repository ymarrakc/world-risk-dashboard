"""Turn fetched series into one record per (country, indicator): latest value + history + provenance.

Rules (CLAUDE.md sections 3, 6.1, 10):
- Latest value = most recent non-null year; that year is stored.
- Missing stays missing (no interpolation, no carrying values across sources silently).
- IMF WEO fallback is used only when the primary source has no value at all for a
  country in the window; such values carry the IMF as their source and fallback=True.
- A value is "stale" when run_year - year > STALE_AFTER_YEARS.
- The scored (latest) value must fall in [LATEST_START, ...]; older years appear only in
  the trend history. This keeps the scored values independent of how far back history goes.
"""

from __future__ import annotations

from typing import Dict, Iterable, List, Optional

from pipeline.config import LATEST_START, STALE_AFTER_YEARS


def _by_country(series: dict, universe: Iterable[str]) -> Dict[str, List[dict]]:
    universe = set(universe)
    out: Dict[str, List[dict]] = {}
    for r in series["rows"]:
        if r["iso3"] in universe:
            out.setdefault(r["iso3"], []).append(r)
    for rows in out.values():
        rows.sort(key=lambda r: r["year"])
    return out


def is_stale(year: int, run_year: int, max_age: int = STALE_AFTER_YEARS) -> bool:
    return run_year - year > max_age


def latest_records(series: dict, universe: Iterable[str], run_year: int,
                   fallback: Optional[dict] = None, latest_start: int = LATEST_START) -> Dict[str, dict]:
    """ISO3 -> {value, year, source, source_url, as_of, stale, fallback, history}."""
    primary = _by_country(series, universe)
    secondary = _by_country(fallback, universe) if fallback else {}

    def has_recent(rows: Optional[List[dict]]) -> bool:
        return bool(rows) and rows[-1]["year"] >= latest_start

    out: Dict[str, dict] = {}
    for iso in set(universe):
        if has_recent(primary.get(iso)):
            rows, src, used_fallback = primary[iso], series, False
        elif has_recent(secondary.get(iso)):
            rows, src, used_fallback = secondary[iso], fallback, True
        else:
            continue  # missing stays missing
        last = rows[-1]
        out[iso] = {
            "value": last["value"],
            "year": last["year"],
            "source": src["source"],
            "source_url": src["source_url"],
            "source_code": src["code"],
            "as_of": last.get("as_of") or src["as_of"],
            "stale": is_stale(last["year"], run_year),
            "fallback": used_fallback,
            "history": [[r["year"], r["value"]] for r in rows],
        }
    return out


# ---------------------------------------------------------------------------
# Stage 2.1: GDP growth volatility (derived from the growth history; never filled in)
# ---------------------------------------------------------------------------

VOLATILITY_WINDOW = 10
VOLATILITY_MIN_YEARS = 8


def growth_volatility(history: List[List[float]], end: int, window: int = VOLATILITY_WINDOW,
                      min_years: int = VOLATILITY_MIN_YEARS) -> Optional[float]:
    """Sample standard deviation (n - 1) of annual real GDP growth over the `window` years ending in
    `end` (inclusive; 2020 is included like any other year). None when fewer than `min_years` of
    those years have a value: missing years are never interpolated."""
    vals = [float(v) for y, v in history if end - window < y <= end and v is not None]
    if len(vals) < min_years:
        return None
    m = sum(vals) / len(vals)
    return (sum((v - m) ** 2 for v in vals) / (len(vals) - 1)) ** 0.5


def volatility_records(growth: Dict[str, dict], end: int, run_year: int, code: str) -> Dict[str, dict]:
    """ISO3 -> record for the volatility indicator. The scored value uses the fixed window ending in
    `end` (the last complete year); the history is the same statistic over rolling windows."""
    out: Dict[str, dict] = {}
    for iso, rec in growth.items():
        hist = rec.get("history") or []
        v = growth_volatility(hist, end)
        if v is None:
            continue
        last = max(y for y, val in hist if end - VOLATILITY_WINDOW < y <= end)
        rolling = [[y, growth_volatility(hist, y)] for y in range(min(y for y, _ in hist) + VOLATILITY_WINDOW - 1, end + 1)]
        out[iso] = {
            "value": v, "year": last,
            "source": f"Derived: standard deviation of real GDP growth, {end - VOLATILITY_WINDOW + 1}–{end} ({rec['source']})",
            "source_url": rec["source_url"], "source_code": code, "as_of": rec["as_of"],
            "stale": is_stale(last, run_year), "fallback": False,  # derived; the source names IMF when growth came from the WEO fallback
            "history": [[y, x] for y, x in rolling if x is not None],
        }
    return out
