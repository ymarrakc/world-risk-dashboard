"""Validation of the shipped P1 data: relations, alliances, conflict events (CLAUDE.md section 10)."""

from __future__ import annotations

import json
import re

import pytest

from pipeline.config import OUTPUT_DIR

ISO3 = re.compile(r"^[A-Z]{3}$")
TYPES = {"sanction", "embargo", "trade_dispute", "armed_conflict"}
STATUSES = {"active", "eased", "ended"}


def load(name):
    return json.loads((OUTPUT_DIR / name).read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def rel():
    return load("relations.json")


@pytest.fixture(scope="module")
def countries():
    return {c["iso3"]: c for c in load("countries.json")["countries"]}


@pytest.fixture(scope="module")
def alliances():
    return load("alliances.json")


# ---------- relations ----------

def test_every_relation_is_well_formed(rel):
    blocs = set(rel["blocs"])
    for r in rel["relations"]:
        for end in (r["from"], r["to"]):
            assert ISO3.match(end) or end in blocs, (r["id"], end)
        assert r["type"] in TYPES and r["status"] in STATUSES, r["id"]
        assert r["source_url"].startswith("https://"), r["id"]
        assert re.match(r"^\d{4}-\d{2}-\d{2}$", r["as_of"]), r["id"]
        assert r["title"] and r["subtype"]
        if r["start"] is not None:
            assert re.match(r"^\d{4}-\d{2}-\d{2}$", r["start"])
    ids = [r["id"] for r in rel["relations"]]
    assert len(ids) == len(set(ids)), "duplicate relation ids"


def test_sanction_senders_are_the_four_authorities(rel):
    senders = {r["from"] for r in rel["relations"] if r["type"] in ("sanction", "embargo")}
    assert senders <= {"UN", "EU", "USA", "GBR"}


def test_no_unclassified_programs_and_exclusions_have_reasons(rel):
    assert rel["unclassified"] == {"OFAC": [], "UK": []}, "new sanctions programs need review"
    assert rel["excluded"] and all(e["reason"] for e in rel["excluded"])


def test_injured_party_regimes_are_not_shown_as_sanctions_on_that_country(rel):
    # e.g. EU regimes on Ukraine's territorial integrity, the EU blocking statute (filed under US)
    to_ukr = [r for r in rel["relations"] if r["to"] == "UKR" and r["type"] == "sanction"]
    assert to_ukr == []
    assert not [r for r in rel["relations"] if r["from"] == "EU" and r["to"] == "USA" and r["type"] == "sanction"]


def test_eu_bloc_members_match_alliances(rel, alliances):
    eu = next(b for b in alliances["blocs"] if b["id"] == "EU")
    assert sorted(rel["blocs"]["EU"]["members"]) == sorted(m["iso3"] for m in eu["members"])


# ---------- alliances ----------

def test_shipped_blocs_are_verified_and_counts_match_official(alliances):
    report = {r["id"]: r for r in alliances["report"]}
    for b in alliances["blocs"]:
        r = report[b["id"]]
        assert r["shipped"] is True
        if r.get("stated_count"):
            assert len(b["members"]) == r["stated_count"], b["id"]  # e.g. NATO 32, AU 55
        assert b["source_url"].startswith("https://") and b["as_of"]


def test_expected_member_counts(alliances):
    counts = {b["id"]: len(b["members"]) for b in alliances["blocs"]}
    # Each number comes from the organization's own page at build time (see report).
    assert counts["EU"] == 27
    assert counts["NATO"] == 32
    assert counts["G7"] == 7
    assert counts["GCC"] == 6
    assert counts["AU"] == 55  # includes the Sahrawi Republic, as listed by the AU (not a UN member)


def test_unverifiable_blocs_are_not_shipped(alliances):
    shipped = {b["id"] for b in alliances["blocs"]}
    for r in alliances["report"]:
        if not r["shipped"]:
            assert r["id"] not in shipped and r.get("reason")


def test_bloc_members_are_valid_codes(alliances, countries):
    for b in alliances["blocs"]:
        for m in b["members"]:
            assert m["iso3"] in countries or m["iso3"] == "ESH", (b["id"], m)


def test_wikidata_disagreements_are_reported(alliances):
    """Wikidata alone would have dropped the Netherlands from the EU and NATO; the report keeps the evidence."""
    report = {r["id"]: r for r in alliances["report"]}
    assert "NLD" in report["EU"]["official_only"]


# ---------- conflict ----------

def test_conflict_cells_sum_to_country_totals(countries):
    cells = load("conflict_events.json")
    by_country = {}
    for c in cells["cells"]:
        assert c["fatalities"] > 0 and -90 <= c["lat"] <= 90 and -180 <= c["lng"] <= 180
        by_country[c["iso3"]] = by_country.get(c["iso3"], 0) + c["fatalities"]
    total_cells = sum(by_country.values())
    total_countries = sum(c["conflict"]["fatalities"] for c in countries.values())
    assert total_cells == total_countries


def test_conflict_indicators_exist_for_every_country(countries):
    for c in countries.values():
        for k in ("conflict_fatalities", "sanctions_senders", "arms_embargo_senders", "trade_disputes"):
            v = c["indicators"][k]
            assert v is not None and v["value"] >= 0 and v["source"] and v["as_of"], (c["iso3"], k)
        assert c["indicators"]["conflict_fatalities"]["value"] == c["conflict"]["fatalities"]


def test_sanction_counts_match_relations(rel, countries):
    for iso, c in countries.items():
        senders = {r["from"] for r in rel["relations"]
                   if r["type"] == "sanction" and r["status"] == "active" and r["to"] == iso}
        assert c["indicators"]["sanctions_senders"]["value"] == len(senders), iso


def test_interstate_armed_conflict_relations_come_from_ucdp(rel):
    wars = [r for r in rel["relations"] if r["type"] == "armed_conflict"]
    assert wars, "expected UCDP interstate dyads"
    for r in wars:
        assert r["source"].startswith("UCDP") and r["subtype"] == "interstate" and r["fatalities"] > 0
    assert {("RUS", "UKR")} <= {(r["from"], r["to"]) for r in wars}
