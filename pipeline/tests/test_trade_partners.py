"""Stage 3: bilateral trade partners from IMF IMTS (parser rules, mirror fallback, shipped snapshot)."""

from __future__ import annotations

import json

import pytest

from pipeline.config import OUTPUT_DIR
from pipeline.fetch.imts import flow, is_country_partner, parse, partner_table, pick_year


def sdmx(series):
    """Tiny SDMX-JSON message: series = {(reporter, partner): {year: (value, status)}}."""
    reps = sorted({r for r, _ in series}); pars = sorted({p for _, p in series})
    years = sorted({y for v in series.values() for y in v})
    out = {}
    for (r, p), obs in series.items():
        out[f"{reps.index(r)}:0:{pars.index(p)}:0"] = {"observations": {str(years.index(y)): [str(v), None, 0, st] for y, (v, st) in obs.items()}}
    return {"data": {"structures": [{"dimensions": {
        "series": [{"id": "COUNTRY", "values": [{"id": r} for r in reps]}, {"id": "INDICATOR", "values": [{"id": "X"}]},
                   {"id": "COUNTERPART_COUNTRY", "values": [{"id": p} for p in pars]}, {"id": "FREQUENCY", "values": [{"id": "A"}]}],
        "observation": [{"id": "TIME_PERIOD", "values": [{"value": y} for y in years]}]}}],
        "dataSets": [{"series": out}]}}


def test_partners_are_countries_only():
    for code in ("G001", "G998", "GX170", "TX899", "SUN", "YUG", "ANT"):
        assert not is_country_partner(code), code
    for code in ("DEU", "HKG", "TWN", "XKX"):
        assert is_country_partner(code), code


def test_reported_first_then_mirror_flagged_and_estimates_flagged():
    xg = parse(sdmx({("AAA", "G001"): {"2025": (100, None)}, ("AAA", "BBB"): {"2025": (30, "e")}, ("BBB", "G001"): {"2025": (50, None)}}))
    mg = parse(sdmx({("AAA", "G001"): {"2025": (80, None)}, ("CCC", "AAA"): {"2025": (20, None)}, ("BBB", "G001"): {"2025": (40, None)}}))
    assert flow("AAA", "BBB", "2025", xg, mg) == (30.0, "reported", True)   # own figure, IMF estimate flagged
    assert flow("AAA", "CCC", "2025", xg, mg) == (20.0, "mirror", False)    # CCC's imports from AAA
    assert flow("AAA", "DDD", "2025", xg, mg) is None                       # missing stays missing
    t = partner_table("AAA", xg, mg, ["BBB", "CCC", "G998"])
    by = {r["iso3"]: r for r in t["rows"]}
    assert by["BBB"]["exp_share"] == pytest.approx(30.0) and by["CCC"]["exp_share"] == pytest.approx(20.0)
    assert by["CCC"]["exp_basis"] == "mirror" and "G998" not in by
    assert t["year"] == 2025 and [r["rank"] for r in t["rows"]] == [1, 2]


def test_mirror_larger_than_the_world_total_is_dropped_not_capped():
    xg = parse(sdmx({("AAA", "G001"): {"2025": (10, None)}}))
    mg = parse(sdmx({("AAA", "G001"): {"2025": (10, None)}, ("BBB", "AAA"): {"2025": (80, None)}}))
    t = partner_table("AAA", xg, mg, ["BBB"])
    assert t["rows"] == [] and t["mirror_dropped"] == 1


def test_year_falls_back_when_the_latest_world_totals_are_missing():
    xg = parse(sdmx({("AAA", "G001"): {"2024": (1, None), "2025": (1, None)}}))
    mg = parse(sdmx({("AAA", "G001"): {"2024": (1, None)}}))
    assert pick_year("AAA", xg, mg) == "2024"
    assert pick_year("ZZZ", xg, mg) is None


@pytest.fixture(scope="module")
def trade():
    return json.loads((OUTPUT_DIR / "trade_partners.json").read_text(encoding="utf-8"))


def test_shipped_snapshot_has_provenance_valid_codes_and_shares(trade):
    un = {c["iso3"] for c in json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]}
    assert trade["source"].startswith("IMF") and trade["source_url"].startswith("https://") and trade["as_of"] and trade["license"]
    assert len(trade["countries"]) >= 180 and set(trade["countries"]) <= un
    for iso, c in trade["countries"].items():
        assert 2023 <= c["year"] <= 2026, iso
        assert 1 <= len(c["top"]) <= 10, iso
        for r in c["top"]:
            assert is_country_partner(r["iso3"]) and r["iso3"] != iso, (iso, r["iso3"])
            assert r["iso3"] in un or r["iso3"] in trade["partner_names"], (iso, r["iso3"])  # a known economy
            for k in ("exp_share", "imp_share", "trade_share"):
                assert r[k] is None or 0 <= r[k] <= 100, (iso, r["iso3"], k)
            assert r["exp_basis"] in (None, "reported", "mirror") and r["imp_basis"] in (None, "reported", "mirror")
            assert c["shares"][r["iso3"]] == pytest.approx(round(r["trade_share"], 2))  # list = map fill
        assert all(0 < v <= 100 for v in c["shares"].values()), iso


def test_known_partners(trade):
    top = lambda iso, n=3: [r["iso3"] for r in trade["countries"][iso]["top"][:n]]
    assert "DEU" in top("FRA") and {"MEX", "CAN"} <= set(top("USA"))
    assert "USA" in top("DEU", 5) and "FRA" in top("DEU", 5)
