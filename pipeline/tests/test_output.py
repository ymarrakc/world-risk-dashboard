"""Validation of the pipeline OUTPUT actually shipped to the web app (web/public/data/).

These tests read the committed JSON, so they validate the real data, not a toy example:
schema + provenance, join integrity, score consistency, staleness, coverage.
"""

from __future__ import annotations

import json
import math

import pytest

from pipeline.config import OUTPUT_DIR

DATA = OUTPUT_DIR


@pytest.fixture(scope="module")
def meta():
    return json.loads((DATA / "meta.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def countries():
    return json.loads((DATA / "countries.json").read_text(encoding="utf-8"))["countries"]


@pytest.fixture(scope="module")
def geo():
    return json.loads((DATA / "countries.geojson").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def small_states():
    return json.loads((DATA / "small_states.json").read_text(encoding="utf-8"))["points"]


# Polygons on the 110m map that are deliberately NOT scored (not UN member states).
# Any new mismatch makes the join test fail until it is reviewed and listed here.
EXPECTED_NON_UN_POLYGONS = {
    "ATA": "Antarctica", "ATF": "French Southern and Antarctic Lands (France)",
    "CYN": "Northern Cyprus (partially recognized)", "ESH": "Western Sahara (disputed)",
    "FLK": "Falkland Islands (UK overseas territory; sovereignty disputed)",
    "GRL": "Greenland (Kingdom of Denmark)", "NCL": "New Caledonia (France)",
    "PRI": "Puerto Rico (United States)", "PSE": "Palestine (UN observer state)",
    "SOL": "Somaliland (partially recognized)", "TWN": "Taiwan (not a UN member)",
    "XKX": "Kosovo (not a UN member)",
}


# ---------- universe + join integrity ----------

def test_one_record_per_un_member(countries, meta):
    isos = [c["iso3"] for c in countries]
    assert len(isos) == len(set(isos)) == meta["universe"]["count"] == 193


def test_every_polygon_matches_a_record_or_is_explicitly_unscored(geo, countries):
    records = {c["iso3"] for c in countries}
    poly_isos = [f["properties"]["iso3"] for f in geo["features"]]
    assert all(poly_isos), "a polygon has no resolved ISO3"
    assert len(poly_isos) == len(set(poly_isos)), "duplicate polygon ISO3"
    unmatched = {i for i in poly_isos if i not in records}
    assert unmatched == set(EXPECTED_NON_UN_POLYGONS), (
        f"unexpected: {sorted(unmatched - set(EXPECTED_NON_UN_POLYGONS))}, "
        f"missing: {sorted(set(EXPECTED_NON_UN_POLYGONS) - unmatched)}")
    for f in geo["features"]:
        assert f["properties"]["un_member"] == (f["properties"]["iso3"] in records)


def test_every_record_has_geometry(geo, small_states, countries):
    shapes = {f["properties"]["iso3"] for f in geo["features"]} | {p["iso3"] for p in small_states}
    missing = sorted(c["iso3"] for c in countries if c["iso3"] not in shapes)
    assert missing == [], f"UN members with no polygon or point: {missing}"
    # points are only for countries that really lack a 110m polygon
    assert not ({p["iso3"] for p in small_states} & {f["properties"]["iso3"] for f in geo["features"]})


def test_natural_earth_minus99_cases_are_caught_and_resolved(meta, geo):
    """France and Norway have ISO_A3 = -99 in Natural Earth: without the fallback to
    ISO_A3_EH they would silently drop off the map."""
    resolved = dict(map(tuple, meta["join_report"]["ne_iso_a3_minus99_resolved"]))
    assert resolved["France"] == "FRA"
    assert resolved["Norway"] == "NOR"
    assert resolved["Kosovo"] == "XKX"
    by_iso = {f["properties"]["iso3"]: f["properties"] for f in geo["features"]}
    assert by_iso["FRA"]["un_member"] and by_iso["NOR"]["un_member"]
    assert meta["join_report"]["polygons_unresolved_iso3"] == []


# ---------- schema + provenance ----------

def test_every_value_has_provenance(countries, meta):
    ids = [i["id"] for i in meta["scored_indicators"] + meta["context_indicators"]]
    for c in countries:
        assert set(ids) <= set(c["indicators"]), c["iso3"]
        for ind_id in ids:
            v = c["indicators"][ind_id]
            if v is None:
                continue  # explicit missing
            for field in ("value", "year", "source", "source_url", "as_of"):
                assert v.get(field) not in (None, ""), f"{c['iso3']}.{ind_id} lacks {field}"
            assert isinstance(v["value"], (int, float)) and math.isfinite(v["value"])
            assert v["source_url"].startswith("https://")
            assert len(v["as_of"]) == 10  # YYYY-MM-DD


def test_fallback_values_are_labelled_as_imf(countries):
    for c in countries:
        for ind_id, v in c["indicators"].items():
            if v and v["fallback"]:
                assert v["source"].startswith("IMF"), (c["iso3"], ind_id)


def test_context_carries_provenance(countries):
    for c in countries:
        if c["regime"]:
            assert c["regime"]["source"] and c["regime"]["as_of"] and c["regime"]["year"]
        assert "wikipedia" not in c  # the Wikipedia summary was removed (declutter pass)


def test_sources_list_has_license_and_date(meta):
    for s in meta["sources"]:
        assert s["source"] and s["source_url"] and s["as_of"] and s["license"], s


# ---------- score consistency ----------

def test_scores_in_range(countries):
    for c in countries:
        vals = [c["overall"], *c["pillars"].values()] + [
            v["score"] for v in c["indicators"].values() if v and "score" in v]
        for x in vals:
            assert x is None or 0.0 <= x <= 100.0, c["iso3"]


def test_overall_equals_weighted_mean_of_pillars(countries, meta):
    """The front end recomputes the overall score from the pillars when sliders move;
    this pins the formula both sides must share."""
    w = meta["default_weights"]
    assert sum(w.values()) == pytest.approx(1.0)
    for c in countries:
        avail = {p: s for p, s in c["pillars"].items() if s is not None}
        if c["insufficient"] or not avail:  # fewer than 3 of 4 pillars: no overall score at all
            assert c["overall"] is None
            continue
        expected = sum(w[p] * s for p, s in avail.items()) / sum(w[p] for p in avail)
        assert c["overall"] == pytest.approx(expected), c["iso3"]


def test_pillar_raw_scores_follow_the_method(countries, meta):
    """A–C raw = mean of available indicator scores (optional ones included when present), if at
    least half of the CORE indicators exist; geopolitical raw = 50/50 of the sub-scores, unavailable
    when dependency is missing (Stage 2.3); security = the HIGHEST component."""
    import math
    for c in countries:
        for p in meta["pillars"]:
            raw = c["pillars_raw"][p]
            defs = [i for i in meta["scored_indicators"] if i["pillar"] == p]
            if p == "geopolitical":
                sec = [c["indicators"][i["id"]]["score"] for i in defs if i.get("subscore") == "security"]
                assert c["subscores"]["security"] == pytest.approx(max(sec)), c["iso3"]
                dep = c["subscores"]["dependency"]
                if dep is None:
                    assert raw is None and c["pillars"][p] is None, c["iso3"]
                else:
                    assert raw == pytest.approx((c["subscores"]["security"] + dep) / 2), c["iso3"]
                continue
            scores = [c["indicators"][i["id"]]["score"] for i in defs if c["indicators"][i["id"]] is not None]
            core = [i for i in defs if not i.get("optional")]
            n_core = sum(1 for i in core if c["indicators"][i["id"]] is not None)
            if n_core >= math.ceil(len(core) * 0.5):
                assert raw == pytest.approx(sum(scores) / len(scores)), (c["iso3"], p)
            else:
                assert raw is None and c["pillars"][p] is None, (c["iso3"], p)


def test_pillars_are_percentiles_of_raw_scores(countries, meta):
    for p in meta["pillars"]:
        have = [c for c in countries if c["pillars_raw"][p] is not None]
        n = len(have)
        for c in have:
            below = sum(1 for d in have if d["pillars_raw"][p] < c["pillars_raw"][p])
            ties = sum(1 for d in have if d["pillars_raw"][p] == c["pillars_raw"][p])
            expected = (below + (ties + 1) / 2 - 1) / (n - 1) * 100  # average rank
            assert c["pillars"][p] == pytest.approx(expected), (c["iso3"], p)


def test_coverage_and_min_pillars_rule(countries, meta):
    ids = [i["id"] for i in meta["scored_indicators"] if not i.get("always_available") and not i.get("optional")]
    for c in countries:
        present = sum(1 for i in ids if c["indicators"][i] is not None)
        assert c["coverage"] == pytest.approx(present / len(ids))
        n = sum(1 for v in c["pillars"].values() if v is not None)
        assert c["n_pillars"] == n
        assert c["insufficient"] == (n < meta["min_pillars"] or c["coverage"] < meta["coverage_threshold"])
        assert (c["rank"] is None) == (c["insufficient"] or c["overall"] is None)
    assert meta["coverage_threshold"] == 0.8


# ---------- Step 2: war is not diluted, peace maps to zero, spillover, dependency ----------

def by(countries, iso):
    return next(c for c in countries if c["iso3"] == iso)


def test_war_is_not_diluted(countries):
    assert by(countries, "UKR")["subscores"]["security"] >= 90


def test_peaceful_country_without_sanctions_scores_about_zero_on_security(countries):
    isl = by(countries, "ISL")  # no land neighbours, no conflict, no sanctions
    assert isl["subscores"]["security"] == pytest.approx(0.0, abs=1e-9)


def test_bordering_an_active_conflict_gives_spillover(countries):
    pol = by(countries, "POL")
    assert "UKR" in pol["neighbours"]
    assert pol["indicators"]["neighbor_fatalities"]["value"] > 0 and pol["indicators"]["neighbor_fatalities"]["score"] > 0
    assert pol["indicators"]["neighbor_fatalities"]["score"] <= 50  # spillover never equals a war at home


def test_missing_dependency_is_not_zero(countries):
    """Stage 2.3: with fewer than 2 of the 3 dependency indicators the pillar is unavailable (not
    "security alone", which made small states with missing trade data look safe)."""
    missing = [c for c in countries if c["subscores"]["dependency"] is None]
    assert missing  # the rule is exercised by real countries
    for c in missing:
        assert c["pillars_raw"]["geopolitical"] is None and c["pillars"]["geopolitical"] is None, c["iso3"]


def test_wto_disputes_are_not_scored(meta):
    assert "trade_disputes" not in {i["id"] for i in meta["scored_indicators"]}


def test_ranks_are_ordered_by_overall(countries):
    ranked = sorted((c for c in countries if c["rank"]), key=lambda c: c["rank"])
    overall = [c["overall"] for c in ranked]
    assert overall == sorted(overall)          # rank 1 = least risky (final iteration, phase 2)
    assert ranked[0]["rank"] == 1


# ---------- staleness ----------

def test_stale_flag_matches_year(countries, meta):
    for c in countries:
        for v in c["indicators"].values():
            if v:
                assert v["stale"] == (meta["run_year"] - v["year"] > meta["stale_after_years"])


def test_stale_series_are_reported(countries, meta):
    stale = [(c["iso3"], k) for c in countries for k, v in c["indicators"].items() if v and v["stale"]]
    assert meta["counts"]["stale_values"] == len(stale)


# ---------- Phase 1: 20-year history, regions, WGI margins of error ----------

def test_scored_values_come_from_the_latest_window_and_history_is_20_years(countries, meta):
    start, end = meta["history_window"]
    assert (start, end) == (2005, 2025)
    for c in countries:
        for ind_id, v in c["indicators"].items():
            if v is None:
                continue
            if ind_id in {i["id"] for i in meta["scored_indicators"]}:
                assert v["year"] >= meta["latest_window_start"], (c["iso3"], ind_id)
            for y, x in c["history"].get(ind_id, []):
                assert start <= y <= end and math.isfinite(x)
    # a long series really reaches back to 2005 (no interpolation: years are only those reported)
    usa = next(c for c in countries if c["iso3"] == "USA")
    assert usa["history"]["inflation"][0][0] == 2005


def test_every_country_has_a_world_bank_region(countries):
    for c in countries:
        r = c["region"]
        assert r and r["id"] and r["name"] and r["source_url"].startswith("https://") and r["as_of"], c["iso3"]


def test_wgi_values_carry_their_standard_error(countries):
    for c in countries:
        for k, v in c["indicators"].items():
            if k.startswith("wgi_") and v is not None:
                assert v["se"] is None or 0 < v["se"] < 1, (c["iso3"], k)


def test_meta_ships_help_and_benchmarks_for_every_indicator(meta):
    for d in meta["scored_indicators"] + meta["context_indicators"]:
        assert d["help"]["scale"] and d["help"]["measures"] and d["help"]["why"], d["id"]
        assert isinstance(d["benchmarks"], list)


# ---------- final iteration, Phase 1 ----------

def test_pillar_composition_as_specified(meta):
    pil = {p: sorted(i["id"] for i in meta["scored_indicators"] if i["pillar"] == p) for p in meta["pillars"]}
    assert pil["economic"] == sorted(["inflation", "gdp_growth", "unemployment", "hdi", "gdp_volatility"])  # Stage 2.1
    optional = sorted(i["id"] for i in meta["scored_indicators"] if i.get("optional"))
    assert optional == sorted(["external_debt_gni", "short_term_debt_reserves", "debt_service_exports"])   # Stage 2.2
    assert all(i["pillar"] == "fiscal" for i in meta["scored_indicators"] if i.get("optional"))
    assert {"gov_debt", "current_account", "reserves_months"} <= set(pil["fiscal"])
    dep = sorted(i["id"] for i in meta["scored_indicators"] if i.get("subscore") == "dependency")
    assert dep == sorted(["trade_openness", "partner_concentration", "energy_imports"])


def test_zero_fatality_country_scores_at_the_bottom_and_war_at_the_top(countries):
    esp = by(countries, "ESP")
    assert esp["indicators"]["conflict_fatalities"]["value"] == 0
    assert esp["indicators"]["conflict_fatalities"]["score"] == 0.0     # zero risk, not a tie midpoint
    assert esp["subscores"]["security"] <= 5                             # Spain: near 0
    assert by(countries, "UKR")["subscores"]["security"] >= 95           # Ukraine: near 100
    assert by(countries, "SDN")["indicators"]["conflict_fatalities"]["score"] >= 80
