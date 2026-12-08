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
