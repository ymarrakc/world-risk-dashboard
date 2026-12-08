"""Parsers for P1 sources: EU Sanctions Map, OFAC, UK, WTO, UCDP, alliances, leaders."""

from __future__ import annotations

import pandas as pd
import pytest

from pipeline.fetch.alliances import build_name_index, parse_au, parse_eu, parse_nato, resolve, scan_names
from pipeline.fetch.government import parse_leaders
from pipeline.fetch.sanctions import excluded_reason, parse_eu_map, parse_ofac, parse_uk
from pipeline.fetch.trade import parse_cases, parse_status_names
from pipeline.fetch.ucdp import summarize, ucdp_name_to_iso3
from pipeline.transform.conflict import conflict_records, expand

A2 = {"RU": "RUS", "UA": "UKR", "US": "USA", "IR": "IRN"}


def _reg(i, code, title, adopted, measures=()):
    return {"id": i, "specification": title, "country": {"data": {"code": code, "title": code}} if code else {"data": []},
            "adopted_by": {"data": {"title": adopted}},
            "measures": {"data": [{"type": {"data": {"title": m}}} for m in measures]},
            "legal_acts": {"data": [{"url": "https://eur-lex.europa.eu/x"}]}}


EU_DOC = {"data": [
    _reg(61, "RU", "Restrictive measures in view of the situation in Russia", "EU", ["Arms export", "Financial measures"]),
    _reg(36, "UA", "Restrictive measures in respect of actions undermining or threatening the territorial integrity of Ukraine", "EU"),
    _reg(38, "US", "Measures protecting against the effects of the extra-territorial application of legislation", "EU"),
    _reg(18, "IR", "Restrictive measures in relation to the non-proliferation of weapons of mass destruction", "UN and EU"),
    _reg(6, None, "Specific measures to combat terrorism", "EU"),
]}


def test_eu_map_senders_embargoes_and_exclusions():
    rel, exc = parse_eu_map(EU_DOC, A2, "2026-12-08")
    pairs = {(r["from"], r["to"], r["type"]) for r in rel}
    assert ("EU", "RUS", "sanction") in pairs
    assert ("EU", "RUS", "embargo") in pairs                       # arms measures -> embargo
    assert ("UN", "IRN", "sanction") in pairs and ("EU", "IRN", "sanction") in pairs  # "UN and EU"
    assert not any(r["to"] in ("UKR", "USA") for r in rel)          # injured party / blocking statute
    assert {e["id"] for e in exc} == {36, 38}                       # excluded with a reason, not silently
    assert all(e["reason"] for e in exc)
    assert all(r["source_url"].startswith("https://www.sanctionsmap.eu/") for r in rel)


@pytest.mark.parametrize("title,excluded", [
    ("Misappropriation of state funds of Tunisia", True),
    ("Prohibiting the satisfying of certain claims in relation to transactions", True),
    ("Restrictive measures in view of the situation in Belarus", False),
    ("Restrictive measures in view of Iran's military support to Russia's war", False),
])
def test_exclusion_rule_is_textual(title, excluded):
    assert (excluded_reason(title) is not None) == excluded


def test_ofac_maps_country_programs_and_flags_unknown():
    page = ('<a href="/sanctions-programs-and-country-information/iran-sanctions">Iran Sanctions</a>'
            '<a href="/sanctions-programs-and-country-information/counter-terrorism-sanctions">Counter Terrorism</a>'
            '<a href="/sanctions-programs-and-country-information/brand-new-program">New</a>')
    rel, exc, unc = parse_ofac(page, "2026-12-08")
    assert [(r["from"], r["to"]) for r in rel] == [("USA", "IRN")]
    assert [e["id"] for e in exc] == ["counter-terrorism-sanctions"]
    assert unc == ["brand-new-program"]  # a new program is surfaced for review, never guessed


def test_uk_regimes():
    page = ('<a href="/government/publications/russia-sanctions-guidance">Russia sanctions: guidance</a>'
            '<a href="/government/publications/cyber-sanctions-guidance">Cyber sanctions: guidance</a>'
            '<a href="/government/publications/x">Lebanon (Assassination of Rafiq Hariri and others) sanctions: guidance</a>')
    rel, exc, unc = parse_uk(page, "2026-12-08")
    assert [(r["from"], r["to"]) for r in rel] == [("GBR", "RUS")]
    assert len(exc) == 2 and unc == []


WTO_JS = '''var ds_array = new Array();
ds_array[1] = {
    code: "DS1",
    title: "Old case",
    origin: "SGP",
    destination: "MYS",
    start_date: "1995/01/10",
    short_title: "",
    status: "ST1#1995_01_10",
};
ds_array[640] = {
    code: "DS640",
    title: "Tariff Measures on Certain Products from Brazil",
    origin: "BRA",
    destination: "USA",
    start_date: "2025/08/05",
    short_title: "US &mdash; Tariff Measures (Brazil)",
    status: "ST1#2025_08_05",
};
ds_array[600] = {
    code: "DS600",
    title: "Settled",
    origin: "EEC",
    destination: "ROM",
    start_date: "2019/01/01",
    short_title: "Settled case",
    status: "ST31#2020_01_01",
};
'''
STATUS_JS = '''    status_code: "ST1",
    status_name: "In consultations",
    status_code: "ST31",
    status_name: "Mutually agreed solution notified",'''


def test_wto_cases_window_status_and_codes():
    rel = parse_cases(WTO_JS, parse_status_names(STATUS_JS), "2026-12-08")
    by = {r["id"]: r for r in rel}
    assert "wto-DS1-SGP-MYS" not in by                       # before the 2018 window
    ds640 = by["wto-DS640-BRA-USA"]
    assert ds640["status"] == "active" and ds640["start"] == "2025-08-05"
    assert "US — Tariff Measures (Brazil)" in ds640["title"]
    ds600 = by["wto-DS600-EEC-ROM"]
    assert (ds600["from"], ds600["to"], ds600["status"]) == ("EU", "ROU", "ended")  # WTO codes mapped


def test_ucdp_names_and_summary():
    names = {"ukraine": "UKR", "israel": "ISR", "myanmar": "MMR"}
    assert ucdp_name_to_iso3("Myanmar (Burma)", names) == "MMR"
    assert ucdp_name_to_iso3("DR Congo (Zaire)", names) == "COD"
    assert ucdp_name_to_iso3("Russia (Soviet Union)", names) == "RUS"
    ev = pd.DataFrame({
        "year": [2025, 2025, 2025, 2024], "type_of_violence": [1, 1, 3, 1],
        "conflict_name": ["Russia - Ukraine", "Russia - Ukraine", "Government of X - Civilians", "Old"],
        "country": ["Ukraine", "Ukraine", "Israel", "Ukraine"],
        "latitude": [48.2, 48.7, 31.5, 48.0], "longitude": [37.1, 37.9, 34.4, 37.0], "best": [10, 5, 3, 99]})
    s = summarize(ev, names, ["UKR", "ISR", "DEU"])
    assert s["year"] == 2025
    assert s["per_country"]["UKR"]["fatalities"] == 15 and s["per_country"]["UKR"]["events"] == 2
    assert s["per_country"]["DEU"] == {"year": 2025, "fatalities": 0, "events": 0, "conflicts": []}
    assert s["per_country"]["UKR"]["conflicts"][0] == {"name": "Russia - Ukraine", "type": "state-based conflict", "fatalities": 15}
    # both Ukrainian events fall in the same 1° cell; totals are preserved
    assert sum(c["fatalities"] for c in s["cells"]) == 18
    assert {(c["lat"], c["lng"]) for c in s["cells"]} == {(48.5, 37.5), (31.5, 34.5)}


def test_conflict_records_count_distinct_senders_and_expand_blocs():
    rel = [
        {"id": "a", "from": "EU", "to": "RUS", "type": "sanction", "status": "active"},
        {"id": "b", "from": "USA", "to": "RUS", "type": "sanction", "status": "active"},
        {"id": "c", "from": "USA", "to": "RUS", "type": "sanction", "status": "active"},  # 2nd US program
        {"id": "d", "from": "EU", "to": "RUS", "type": "embargo", "status": "active"},
        {"id": "wto-DS9-EU-USA", "from": "EU", "to": "USA", "type": "trade_dispute", "status": "active"},
        {"id": "wto-DS8-CHN-USA", "from": "CHN", "to": "USA", "type": "trade_dispute", "status": "ended"},
    ]
    summary = {"year": 2025, "per_country": {i: {"fatalities": 0} for i in ["RUS", "USA", "DEU"]}}
    out = conflict_records(["RUS", "USA", "DEU"], summary, {}, "2026-03-30", rel, {"EU": ["DEU", "FRA"]},
                           2026, "2026-12-08", "2026-12-08")
    assert out["sanctions_senders"]["RUS"]["value"] == 2.0          # EU + USA, not 3 programs
    assert out["sanctions_senders"]["RUS"]["detail"] == ["EU", "USA"]
    assert out["arms_embargo_senders"]["RUS"]["value"] == 1.0
    assert out["trade_disputes"]["USA"]["value"] == 1.0              # ended dispute not counted
    assert out["trade_disputes"]["DEU"]["value"] == 1.0              # via EU membership
    assert out["sanctions_senders"]["DEU"]["value"] == 0.0           # true zero, not missing
    assert expand("EU", {"EU": ["DEU"]}) == {"DEU"} and expand("USA", {}) == {"USA"}


UN = {"FRA": "France", "DEU": "Germany", "NLD": "Netherlands (Kingdom of the)", "MKD": "North Macedonia",
      "GIN": "Guinea", "GNQ": "Equatorial Guinea", "SDN": "Sudan", "SSD": "South Sudan"}


def test_alliance_parsers():
    idx = build_name_index(UN)
    eu = parse_eu(['<a href="/eu-countries/france_en">', '<a href="/eu-countries/netherlands_en">'], idx)
    assert eu == {"FRA", "NLD"}
    nato, stated = parse_nato('<a href="/x/member-country-representatives/north-macedonia-permanent-representatives">'
                              '<p>At present, NATO has 32 member countries</p>', idx)
    assert nato == {"MKD"} and stated == 32
    au, stated, unmatched = parse_au('<p>The AU is made up of 55 Member States</p><table>'
                                     '<tr><td>Republic of Guinea</td><td>Guinea</td><td>25 May 1963</td></tr>'
                                     '<tr><td>Republic of Equatorial Guinea</td><td>Equatorial Guinea</td><td>1968</td></tr></table>', idx)
    assert au == {"GIN", "GNQ"} and stated == 55 and unmatched == []


def test_scan_names_does_not_double_count_substrings():
    found = scan_names("Members: Equatorial Guinea and South Sudan.", UN)
    assert found == {"GNQ", "SSD"}  # not Guinea, not Sudan


def test_resolve_verification_rules():
    r = resolve({"check": "official_count"}, {"FRA"}, 3, {"DEU", "NLD"})
    assert r["verified"] and r["members"] == {"FRA", "DEU", "NLD"}
    r = resolve({"check": "official_count"}, {"FRA"}, 4, {"DEU"})
    assert not r["verified"]  # union doesn't reach the official count -> not shipped
    r = resolve({"check": "official"}, {"FRA", "DEU"}, None, {"FRA"})
    assert r["verified"] and r["official_only"] == ["DEU"]


def test_leaders_parse():
    def b(iso, name, start=None):
        x = {"iso": {"value": iso}, "c": {"value": "http://www.wikidata.org/entity/Q142"}, "personLabel": {"value": name}}
        if start:
            x["start"] = {"value": start + "T00:00:00Z"}
        return x
    docs = {"Head of state": {"results": {"bindings": [b("FRA", "A", "2017-05-14"), b("FRA", "A", "2017-05-14"), b("ZZZ", "Z")]}},
            "Head of government": {"results": {"bindings": [b("FRA", "Q12345")]}}}
    out = parse_leaders(docs, ["FRA"], "2026-12-08")
    assert out == {"FRA": [{"role": "Head of state", "name": "A", "since": "2017-05-14",
                            "source_url": "https://www.wikidata.org/entity/Q142", "as_of": "2026-12-08"}]}


# ---------- Phase 5: interstate armed conflict from UCDP GED ----------

def test_split_governments_only_for_state_sides():
    from pipeline.fetch.ucdp import split_governments
    assert split_governments("Government of United Kingdom, Government of United States of America") == [
        "United Kingdom", "United States of America"]
    assert split_governments("Government of Russia (Soviet Union)") == ["Russia (Soviet Union)"]
    assert split_governments("IS") == []
    assert split_governments("Government of Mali, Wagner") == []


def test_interstate_dyads_from_events():
    import pandas as pd
    from pipeline.fetch.ucdp import interstate_dyads
    ev = pd.DataFrame([
        dict(year=2025, type_of_violence=1, conflict_new_id=1, conflict_name="Russia - Ukraine",
             side_a="Government of Russia (Soviet Union)", side_b="Government of Ukraine", best=100),
        dict(year=2025, type_of_violence=1, conflict_new_id=1, conflict_name="Russia - Ukraine",
             side_a="Government of Russia (Soviet Union)", side_b="Government of Ukraine", best=50),
        dict(year=2025, type_of_violence=1, conflict_new_id=2, conflict_name="Mali: Government",
             side_a="Government of Mali", side_b="JNIM", best=10),            # intrastate: excluded
        dict(year=2024, type_of_violence=1, conflict_new_id=3, conflict_name="Old",
             side_a="Government of India", side_b="Government of Pakistan", best=5),  # other year
    ])
    names = {"russia": "RUS", "ukraine": "UKR", "mali": "MLI", "india": "IND", "pakistan": "PAK"}
    out, unmatched = interstate_dyads(ev, names, 2025, "2026-03-30")
    assert unmatched == [] and len(out) == 1
    r = out[0]
    assert (r["from"], r["to"], r["type"], r["subtype"], r["fatalities"]) == ("RUS", "UKR", "armed_conflict", "interstate", 150)
    assert r["source_url"].startswith("https://") and "Russia - Ukraine" in r["title"]
