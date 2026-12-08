"""Phase 4: Overview context: UN DESA migration, Wikidata facts, extra World Bank context."""

from __future__ import annotations

import json
import zipfile

import pytest

from pipeline.config import CONTEXT_INDICATORS, OUTPUT_DIR
from pipeline.fetch.facts import parse_facts
from pipeline.fetch.migration import clean_name, parse_m49, parse_table1, summarize
from pipeline.xlsx import col_index, iter_rows


@pytest.fixture(scope="module")
def countries():
    return {c["iso3"]: c for c in json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]}


# ---------- unit tests ----------

def test_xlsx_reader_handles_shared_and_inline_strings(tmp_path):
    p = tmp_path / "t.xlsx"
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("xl/workbook.xml", f'<workbook {ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                   '<sheets><sheet name="Table 1" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr("xl/sharedStrings.xml", f'<sst {ns}><si><t>Brazil</t></si></sst>')
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet {ns}><sheetData><row r="1">'
                   '<c r="B1" t="s"><v>0</v></c><c r="E1"><v>76</v></c><c r="AA1" t="inlineStr"><is><t>x</t></is></c>'
                   '</row></sheetData></worksheet>')
    assert list(iter_rows(p, "Table 1")) == [{1: "Brazil", 4: "76", 26: "x"}]
    assert col_index("A1") == 0 and col_index("AA7") == 26


def test_m49_parser_reads_the_english_table():
    page = ('<table id = "downloadTableEN"><thead><tr><td>Global Code</td></tr></thead><tbody>'
            '<tr><td>001</td><td>World</td><td>002</td><td>Africa</td><td>015</td><td>N</td><td></td><td></td>'
            '<td>Algeria</td><td>012</td><td>DZ</td><td>DZA</td></tr></tbody></table>'
            '<table id = "downloadTableFR"><tr><td>x</td></tr></table>')
    assert parse_m49(page) == {12: "DZA"}


def test_migration_summary_skips_regions_and_ranks_counterparts():
    m49 = {76: "BRA", 840: "USA", 392: "JPN", 862: "VEN"}
    rows = [
        {1: "World", 4: "900", 5: "Brazil", 6: "76", 14: "2194325"},
        {1: "Brazil", 4: "76", 5: "World", 6: "900", 14: "1500000"},
        {1: "United States of America*", 4: "840", 5: "Brazil", 6: "76", 14: "738994"},
        {1: "Japan", 4: "392", 5: "Brazil", 6: "76", 14: "207220"},
        {1: "Europe and Northern America", 4: "1829", 5: "Brazil", 6: "76", 14: "1570464"},  # a region: skipped
        {1: "Brazil", 4: "76", 5: "Venezuela (Bolivarian Republic of)", 6: "862", 14: "571919"},
    ]
    s = summarize(parse_table1(rows, m49), m49, ["BRA"], "2025-01-15")["BRA"]
    assert s["emigrants_total"] == 2194325 and s["immigrants_total"] == 1500000
    assert [d["iso3"] for d in s["top_destinations"]] == ["USA", "JPN"]
    assert s["top_destinations"][0]["name"] == "United States of America"  # footnote '*' removed
    assert s["top_origins"] == [{"name": "Venezuela (Bolivarian Republic of)", "iso3": "VEN", "value": 571919}]
    assert clean_name(" Spain* ") == "Spain"


def test_facts_parser_dedupes_and_skips_unlabelled_items():
    def doc(rows):
        return {"results": {"bindings": [{"iso": {"value": i}, "c": {"value": "http://www.wikidata.org/entity/Q1"},
                                          "vLabel": {"value": v}} for i, v in rows]}}
    f = parse_facts({"capital": doc([("BOL", "Sucre"), ("BOL", "La Paz"), ("BOL", "Sucre")]),
                     "languages": doc([("BOL", "Q123456")]), "currency": doc([("XXX", "nope")])},
                    ["BOL"], "2026-12-08")
    assert f["BOL"]["capital"] == ["La Paz", "Sucre"] and f["BOL"]["languages"] == []
    assert f["BOL"]["source_url"].startswith("https://") and "XXX" not in f


# ---------- shipped data ----------

def test_every_country_has_migration_with_provenance(countries):
    for iso, c in countries.items():
        m = c["migration"]
        assert m and m["year"] == 2024 and m["source_url"].startswith("https://") and m["as_of"], iso
        for lst in (m["top_destinations"], m["top_origins"]):
            vals = [x["value"] for x in lst]
            assert len(lst) <= 5 and vals == sorted(vals, reverse=True) and all(v > 0 for v in vals), iso
            assert all(x["iso3"] != iso for x in lst), iso  # never the country itself
        if m["emigrants_total"] is not None and m["top_destinations"]:
            assert sum(x["value"] for x in m["top_destinations"]) <= m["emigrants_total"], iso


def test_known_corridors_are_present(countries):
    assert countries["MEX"]["migration"]["top_destinations"][0]["iso3"] == "USA"
    assert "VEN" in {x["iso3"] for x in countries["COL"]["migration"]["top_origins"][:2]}


def test_facts_are_attributed_and_never_typed_by_hand(countries):
    for iso, c in countries.items():
        f = c["facts"]
        assert f and f["source"] == "Wikidata" and f["source_url"].startswith("https://www.wikidata.org/"), iso
        assert f["capital"], iso
    assert countries["DNK"]["facts"]["capital"] == ["Copenhagen"]  # Denmark is matched on its ISO code


def test_new_context_indicators_have_short_labels_and_values(countries):
    ids = {d["id"] for d in CONTEXT_INDICATORS}
    assert {"life_expectancy", "urban_population", "area_km2", "pop_density"} <= ids
    assert "unemployment" not in ids and "gdp_per_capita" in ids  # final iteration: GDP per capita is context again
    for d in CONTEXT_INDICATORS:
        assert d["short"] and len(d["short"]) <= 18, d["id"]
    have = sum(1 for c in countries.values() if c["indicators"]["life_expectancy"])
    assert have >= 180


def test_national_languages_drop_regional_statements_and_prefer_preferred_rank():
    from pipeline.fetch.facts import national_languages
    def b(iso, l, rank="NormalRank"):
        return {"iso": {"value": iso}, "vLabel": {"value": l}, "rank": {"value": "http://wikiba.se/ontology#" + rank}}
    doc = {"results": {"bindings": [b("CAN", "English"), b("CAN", "French"), b("XXX", "A", "PreferredRank"), b("XXX", "B")]}}
    assert national_languages(doc) == {"CAN": ["English", "French"], "XXX": ["A"]}


def test_shipped_languages_are_national_level(countries):
    usa = countries["USA"]["facts"]["languages"]
    assert not {"Hawaiian", "Chamorro", "Carolinian", "Samoan"} & set(usa)
    assert "Catalan" not in countries["ESP"]["facts"]["languages"]
    assert countries["RUS"]["facts"]["languages"] == ["Russian"]


# ---------- Steps 3–5: economic profile, currency, treaties ----------

def test_military_spending_ships_latest_value_only_with_sipri_terms(countries):
    import json
    from pipeline.config import OUTPUT_DIR
    meta = json.loads((OUTPUT_DIR / "meta.json").read_text(encoding="utf-8"))
    for k in ("mil_gdp", "mil_usd"):
        assert any(s["indicator"] == k and "SIPRI" in (s["license"] or "") for s in meta["sources"]), k
        for c in countries.values():
            assert c["history"].get(k, []) == [], (c["iso3"], k)  # SIPRI fair use: no time series
    assert "mil_gdp" not in {i["id"] for i in meta["scored_indicators"]}


def test_main_exports_are_top_chapters_with_valid_shares(countries):
    have = [c for c in countries.values() if c.get("exports")]
    if not have:
        pytest.skip("main exports not fetched yet (run python -m pipeline.fetch.exports)")
    for c in have:
        e = c["exports"]
        shares = [x["share"] for x in e["items"]]
        assert 1 <= len(shares) <= 5 and shares == sorted(shares, reverse=True) and sum(shares) <= 100.01, c["iso3"]
        assert e["source_url"].startswith("https://") and e["as_of"] and 2015 <= e["year"] <= 2026
    if countries["SAU"].get("exports"):
        assert countries["SAU"]["exports"]["items"][0]["hs"] == "27"  # mineral fuels


def test_treaties_have_primary_source_and_verified_clause():
    import json
    from pipeline.config import OUTPUT_DIR
    t = json.loads((OUTPUT_DIR / "treaties.json").read_text(encoding="utf-8"))
    for x in t["treaties"]:
        assert x["source_url"].startswith("https://") and x["as_of"] and x["quote"] and x["article"].startswith("Article")
    assert {n["pair"] for n in t["not_added"]} >= {"China–Russia", "Russia–DPRK", "China–DPRK"}


def test_currency_is_the_metropolitan_one(countries):
    cur = lambda i: countries[i]["facts"]["currency"]
    assert cur("FRA") == ["euro"] and cur("NLD") == ["euro"]          # no CFP franc / Caribbean currencies
    assert cur("GBR") == ["pound sterling"] and cur("USA") == ["United States dollar"] and cur("DNK") == ["Danish krone"]
