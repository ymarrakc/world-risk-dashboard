"""Phase 3: sub-national regions, cities, density, Western Sahara (shipped files + unit tests)."""

from __future__ import annotations

import json

import pytest

from pipeline.config import OUTPUT_DIR
from pipeline.fetch.admin1 import build_country, label_gap
from pipeline.fetch.density import SQMI_PER_KM2, parse_ca, parse_us
from pipeline.geo import MAR_ESH_BOUNDARY_LAT

A1 = OUTPUT_DIR / "admin1"


def load(name):
    return json.loads((A1 / f"{name}.json").read_text(encoding="utf-8"))


def all_points(geom):
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    return [p for poly in polys for ring in poly for p in ring]


@pytest.fixture(scope="module")
def index():
    return load("index")


@pytest.fixture(scope="module")
def countries():
    return json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]


def test_every_un_member_has_a_regions_file(index, countries):
    assert set(index["countries"]) == {c["iso3"] for c in countries}
    for iso, info in index["countries"].items():
        d = load(iso)
        assert len(d["regions"]["features"]) == info["regions"] >= 1, iso
        assert d["sources"]["regions"]["source_url"].startswith("https://")
        assert info["bytes"] < 300_000, iso  # lazy-loaded, but must stay light


def test_western_sahara_is_never_drawn_as_part_of_morocco(index):
    mar = load("MAR")
    for f in mar["regions"]["features"]:
        assert min(p[1] for p in all_points(f["geometry"])) >= MAR_ESH_BOUNDARY_LAT - 1e-6, f["properties"]["name"]
    assert all(c["lat"] >= MAR_ESH_BOUNDARY_LAT for c in mar["cities"])
    assert "Oued el Dahab" in index["reports"]["MAR"]["dropped_outside_boundary"]
    geo = json.loads((OUTPUT_DIR / "countries.geojson").read_text(encoding="utf-8"))["features"]
    by = {f["properties"]["iso3"]: f for f in geo}
    assert min(p[1] for p in all_points(by["MAR"]["geometry"])) >= MAR_ESH_BOUNDARY_LAT - 1e-6
    assert by["ESH"]["properties"]["un_member"] is False  # its own polygon, not scored


def test_us_and_canada_density_cover_every_region_and_match_the_official_figures():
    us, ca = load("USA"), load("CAN")
    assert len(us["regions"]["features"]) == 51 and len(ca["regions"]["features"]) == 13
    for f in us["regions"]["features"]:
        d = f["properties"]["density"]
        assert d and d["year"] == 2020, f["properties"]["name"]
        per_sqmi = float(d["published"].split()[0])
        assert abs(d["value"] * SQMI_PER_KM2 - per_sqmi) < 0.06  # unit conversion only
    for f in ca["regions"]["features"]:
        d = f["properties"]["density"]
        assert d and d["year"] == 2021, f["properties"]["name"]
        assert abs(d["value"] - float(d["published"].split()[0])) <= 0.051  # StatCan rounds to 0.1
    assert us["sources"]["density"]["source_url"].startswith("https://www.census.gov")
    assert ca["sources"]["density"]["source_url"].startswith("https://www150.statcan.gc.ca")


def test_no_density_is_shown_without_an_official_source(index):
    assert index["density_countries"] == ["CAN", "USA"]
    for iso, info in index["countries"].items():
        if iso in ("USA", "CAN"):
            continue
        d = load(iso)
        assert d["sources"]["density"] is None and not info["density"], iso
        assert all(f["properties"]["density"] is None for f in d["regions"]["features"]), iso


def test_cities_are_the_three_largest_and_labels_are_capped(index):
    for iso in index["countries"]:
        d = load(iso)
        pops = [c["pop_max"] for c in d["cities"]]
        assert len(pops) <= 3 and pops == sorted(pops, reverse=True), iso
        assert len(d["labels"]) <= 12
    assert {c["name"] for c in load("USA")["cities"]} >= {"New York"}


def test_south_sudan_code_is_mapped(index):
    assert index["countries"]["SSD"]["regions"] > 1


# ---------- unit tests on synthetic input ----------

def _sq(x0, y0, x1, y1):
    return {"type": "Polygon", "coordinates": [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]}


def test_build_country_clips_and_drops_regions_across_the_boundary():
    feats = [
        {"properties": {"name": "North", "latitude": 30, "longitude": -7}, "geometry": _sq(-8, 29, -6, 31)},
        {"properties": {"name": "Crossing", "latitude": 27, "longitude": -10}, "geometry": _sq(-11, 26, -9, 29)},
        {"properties": {"name": "South", "latitude": 23, "longitude": -14}, "geometry": _sq(-15, 22, -13, 24)},
    ]
    places = [{"adm0_a3": "MAR", "name": "Inside", "latitude": 33.5, "longitude": -7.6, "pop_max": 3_000_000},
              {"adm0_a3": "MAR", "name": "Beyond", "latitude": 27.1, "longitude": -13.2, "pop_max": 5_000_000}]
    out = build_country("MAR", feats, places, None, "2026-12-08")
    names = [f["properties"]["name"] for f in out["regions"]["features"]]
    assert names == ["North", "Crossing"]
    crossing = out["regions"]["features"][1]
    assert min(p[1] for p in all_points(crossing["geometry"])) >= MAR_ESH_BOUNDARY_LAT - 1e-9
    assert crossing["properties"]["lat"] is None  # label point was south of the line
    assert [c["name"] for c in out["cities"]] == ["Inside"]
    assert out["report"]["dropped_outside_boundary"] == ["South"]


def test_density_parsers():
    us = parse_us("Name,Geography Type,Year,Resident Population,Percent Change in Resident Population,"
                  "Resident Population Density,Resident Population Density Rank\n"
                  'Alaska,State,2020,"733,391",3.3,1.3,52\nAlaska,State,2010,"710,231",13.3,1.2,52\n'
                  'West,Region,2020,"1",1,1,1\n')
    assert list(us) == ["alaska"] and us["alaska"]["density_km2"] == round(1.3 / SQMI_PER_KM2, 2)
    head = ('"REF_DATE","GEO","DGUID","Coordinate","Population and dwelling counts (11): Population, 2021 [1]",'
            '"Symbols","Population and dwelling counts (11): Land area in square kilometres, 2021 [10]","Symbols",'
            '"Population and dwelling counts (11): Population density per square kilometre, 2021 [11]","Symbols"')
    ca = parse_ca(head + '\n"2021","Canada","x","1","36991981",,"8788702.80",,"4.2",\n'
                  '"2021","Quebec","x","2","8501833",,"1298599.75",,"6.5",\n')
    assert list(ca) == ["quebec"] and ca["quebec"]["density_km2"] == round(8501833 / 1298599.75, 2)


def test_labels_do_not_crowd_each_other_or_the_cities():
    import math
    for iso in ("MAR", "USA", "FRA", "GBR", "BRA"):
        d = load(iso)
        pts = [(c["lng"], c["lat"]) for c in d["cities"]] + [(l["lng"], l["lat"]) for l in d["labels"]]
        gap = label_gap(d["regions"]["features"])
        n_c = len(d["cities"])
        for i, a in enumerate(pts):
            for j, b in enumerate(pts):
                if j > i and j >= n_c:  # every label is far from cities and earlier labels
                    assert math.hypot(a[0] - b[0], a[1] - b[1]) >= gap * 0.999, (iso, i, j)


# ---------- final iteration, phase 3: disputed areas overlay ----------

def test_disputed_overlay_has_the_listed_areas_with_attribution():
    d = json.loads((OUTPUT_DIR / "disputed.json").read_text(encoding="utf-8"))
    groups = {f["properties"]["group"] for f in d["features"]}
    assert groups == {"Western Sahara", "Somaliland", "Palestinian territories", "Kashmir region", "Crimea", "Northern Cyprus"}
    for f in d["features"]:
        p = f["properties"]
        assert p["source"].startswith("Natural Earth") and p["source_url"].startswith("https://") and p["as_of"]
        assert p["note"].startswith("Natural Earth classifies")
    ws = [f for f in d["features"] if f["properties"]["group"] == "Western Sahara"][0]["properties"]
    assert "Non-Self-Governing" in ws["un_note"]


# ---------- final iteration, phase 5: energy ----------

def test_energy_sites_are_valid_capped_and_attributed():
    import math
    idx = json.loads((OUTPUT_DIR / "energy_sites" / "index.json").read_text(encoding="utf-8"))
    assert idx["license"] == "CC BY 4.0" and idx["year"] == 2021
    assert len(idx["countries"]) > 100
    for iso in idx["countries"]:
        d = json.loads((OUTPUT_DIR / "energy_sites" / f"{iso}.json").read_text(encoding="utf-8"))
        assert d["source"] and d["year"] and d["license"] and d["shown"] <= 300 and d["shown"] <= d["total"]
        caps = [s["capacity_mw"] for s in d["sites"]]
        assert all(c >= 0 for c in caps) and caps == sorted(caps, reverse=True)
        for s in d["sites"]:
            assert -90 <= s["lat"] <= 90 and -180 <= s["lng"] <= 180 and math.isfinite(s["lat"])


def test_sites_outside_their_country_are_not_plotted():
    from pipeline.fetch.energy import valid_site
    box = (-10.0, 35.0, 5.0, 44.0)  # roughly Spain
    assert valid_site(40.4, -3.7, box) and not valid_site(48.8, 2.3, box) and not valid_site(None, 2, box)
    assert not valid_site(float("nan"), 0, box) and not valid_site(95, 0, box)


def test_energy_mix_shares_are_percentages_with_year(countries):
    have = [c for c in countries if c.get("energy")]
    assert len(have) > 60
    for c in have:
        for k in ("primary", "electricity"):
            m = c["energy"][k]
            if m:
                assert 1965 <= m["year"] <= 2025 and all(0 < v <= 100.5 for v in m["shares"].values()), c["iso3"]
