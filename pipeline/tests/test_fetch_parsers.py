"""Parsers for World Bank, WGI and IMF responses, tested on trimmed real API responses
saved in pipeline/tests/fixtures/ (captured 2026-12-08)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from pipeline.fetch.imf import parse_sdmx
from pipeline.fetch.worldbank import WorldBankAPIError, parse_pages

FX = Path(__file__).parent / "fixtures"


def load(name):
    return json.loads((FX / name).read_text(encoding="utf-8"))


def test_worldbank_parse_keeps_values_drops_nulls_and_blank_codes():
    s = parse_pages("FI.RES.TOTL.MO", [load("wb_reserves_sample.json")])
    by = {(r["iso3"], r["year"]): r["value"] for r in s["rows"]}
    assert by[("BRA", 2025)] == pytest.approx(8.4209144130353)  # exact source value
    assert by[("DEU", 2023)] == pytest.approx(1.84235967804866)
    assert ("FCV", 2025) not in by            # null value dropped (missing stays missing)
    assert all(r["iso3"] for r in s["rows"])  # income groups with blank ISO3 are not rows...
    assert s["unmatched"]                     # ...they are reported instead
    assert s["as_of"] == "2026-11-11"         # source's own last-updated date


def test_worldbank_api_error_message_raises():
    with pytest.raises(WorldBankAPIError, match="Invalid value"):
        parse_pages("PV.EST", [[{"message": [{"id": "120", "key": "Invalid value"}]}]])


def test_wgi_blank_iso3_taiwan_is_mapped_by_name():
    s = parse_pages("GOV_WGI_PV.EST", [load("wgi_pv_sample.json")])
    by = {r["iso3"]: r["value"] for r in s["rows"]}
    assert by["TWN"] == pytest.approx(0.9986707)
    assert by["BRA"] == pytest.approx(-0.3845996)
    assert s["unmatched"] == ["Anguilla"]  # non-sovereign territory, reported not dropped silently


def test_imf_sdmx_parse_maps_unsorted_time_index_and_drops_projections():
    s = parse_sdmx("GGXWDG_NGDP", load("imf_debt_sample.json"))
    by = {(r["iso3"], r["year"]): r for r in s["rows"]}
    assert by[("BRA", 2025)]["value"] == pytest.approx(93.329176)
    assert by[("BRA", 2024)]["value"] == pytest.approx(87.027887)
    assert ("BRA", 2026) not in by   # projection year excluded
    assert ("BRA", 2014) in by       # inside the 2005–2025 history window
    assert ("BRA", 2004) not in by   # before history window (changed in Phase 1: window was 2015–2025)
    assert ("XKX", 2025) in by       # IMF "KOS" normalized to the World Bank code
    assert "G110" in s["unmatched"]  # IMF aggregate group is not a country
    assert by[("BRA", 2025)]["as_of"] == "2026-09-24"
    assert s["as_of"] == "2026-09-24"
