"""Latest-value selection, IMF fallback, staleness, history."""

from __future__ import annotations

from pipeline.transform.indicators import is_stale, latest_records


def series(code, source, rows, as_of="2026-11-11"):
    return {"code": code, "source": source, "source_url": f"https://src/{code}", "as_of": as_of,
            "rows": [{"iso3": i, "name": i, "year": y, "value": v} for i, y, v in rows]}


WB = series("FP.CPI.TOTL.ZG", "World Bank", [
    ("BRA", 2023, 4.6), ("BRA", 2025, 5.0), ("BRA", 2024, 4.4),
    ("ARG", 2021, 48.0),
    ("WLD", 2025, 3.0),  # aggregate: not in universe
])
IMF = series("PCPIPCH", "IMF", [("BRA", 2025, 99.0), ("TWN", 2025, 1.9), ("VEN", 2025, 180.0)],
             as_of="2026-09-30")
UNIVERSE = ["BRA", "ARG", "VEN", "DEU"]


def test_latest_non_null_year_is_used_and_history_sorted():
    r = latest_records(WB, UNIVERSE, run_year=2026)
    assert r["BRA"]["value"] == 5.0 and r["BRA"]["year"] == 2025
    assert r["BRA"]["history"] == [[2023, 4.6], [2024, 4.4], [2025, 5.0]]
    assert "WLD" not in r


def test_missing_stays_missing():
    r = latest_records(WB, UNIVERSE, run_year=2026)
    assert "DEU" not in r and "VEN" not in r


def test_fallback_only_when_primary_has_nothing():
    r = latest_records(WB, UNIVERSE, run_year=2026, fallback=IMF)
    assert r["BRA"]["value"] == 5.0 and r["BRA"]["fallback"] is False  # WB wins when present
    assert r["VEN"]["value"] == 180.0 and r["VEN"]["fallback"] is True
    assert r["VEN"]["source"] == "IMF"                                  # provenance follows the value
    assert r["VEN"]["as_of"] == "2026-09-30"
    assert "TWN" not in r                                               # not in the universe
    assert "DEU" not in r


def test_staleness_flag():
    r = latest_records(WB, UNIVERSE, run_year=2026)
    assert r["ARG"]["stale"] is True    # 2021 is 5 years old
    assert r["BRA"]["stale"] is False
    assert is_stale(2023, 2026) and not is_stale(2024, 2026)
