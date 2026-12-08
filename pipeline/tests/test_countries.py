"""ISO3 normalization, the UN member universe, and Natural Earth join logic."""

from __future__ import annotations

import json

import pytest

from pipeline.config import CURATED_DIR
from pipeline.countries import load_un_members, normalize_iso3, resolve_natural_earth_iso3
from pipeline.fetch.naturalearth import build_geometry
from pipeline.fetch.un_members import match_iso3, parse_un_page


# ---------- normalize_iso3 ----------

@pytest.mark.parametrize("code,name,expected", [
    ("BRA", None, "BRA"),
    ("bra", None, "BRA"),
    ("KOS", None, "XKX"),       # Natural Earth / IMF Kosovo -> World Bank code
    ("UVK", None, "XKX"),
    ("-99", None, None),        # Natural Earth "no code"
    ("", "Taiwan, China", "TWN"),  # WGI publishes Taiwan with a blank ISO3
    ("", "Somewhere Else", None),
    (None, None, None),
    ("ZH", None, None),         # World Bank 2-letter aggregate ids are not ISO3
])
def test_normalize_iso3(code, name, expected):
    assert normalize_iso3(code, name) == expected


# ---------- Natural Earth -99 handling ----------

@pytest.mark.parametrize("props,expected", [
    ({"ISO_A3": "-99", "ISO_A3_EH": "FRA", "ADM0_A3": "FRA", "NAME": "France"}, "FRA"),
    ({"ISO_A3": "-99", "ISO_A3_EH": "NOR", "ADM0_A3": "NOR", "NAME": "Norway"}, "NOR"),
    ({"ISO_A3": "-99", "ISO_A3_EH": "-99", "ADM0_A3": "KOS", "NAME": "Kosovo"}, "XKX"),
    ({"ISO_A3": "-99", "ISO_A3_EH": "-99", "ADM0_A3": "SOL", "NAME": "Somaliland"}, "SOL"),
    ({"ISO_A3": "DEU", "ISO_A3_EH": "DEU", "ADM0_A3": "DEU", "NAME": "Germany"}, "DEU"),
])
def test_resolve_natural_earth_iso3(props, expected):
    assert resolve_natural_earth_iso3(props) == expected


def _feat(name, iso_a3, eh, adm0, label=(0.0, 0.0)):
    return {"type": "Feature",
            "properties": {"NAME": name, "ISO_A3": iso_a3, "ISO_A3_EH": eh, "ADM0_A3": adm0,
                           "LABEL_X": label[0], "LABEL_Y": label[1]},
            "geometry": {"type": "Polygon", "coordinates": [[[0.12345, 1.0], [1.0, 1.0], [0.0, 0.0]]]}}


def test_build_geometry_join_report():
    fc110 = {"features": [_feat("France", "-99", "FRA", "FRA"), _feat("Kosovo", "-99", "-99", "KOS"),
                          _feat("Brazil", "BRA", "BRA", "BRA")]}
    fc50 = {"features": [_feat("Singapore", "SGP", "SGP", "SGP", label=(103.8, 1.35))]}
    un = {"FRA": "France", "BRA": "Brazil", "SGP": "Singapore", "TUV": "Tuvalu"}
    geo, points, report = build_geometry(fc110, fc50, un)
    isos = [f["properties"]["iso3"] for f in geo["features"]]
    assert isos == ["FRA", "XKX", "BRA"]
    assert report["ne_iso_a3_minus99_resolved"] == [("France", "FRA"), ("Kosovo", "XKX")]
    assert report["polygons_not_un_member"] == [("XKX", "Kosovo")]
    assert points == [{"iso3": "SGP", "name": "Singapore", "lat": 1.35, "lng": 103.8}]
    assert report["un_members_without_geometry"] == ["TUV"]
    # coordinates are rounded to keep the file small
    assert geo["features"][0]["geometry"]["coordinates"][0][0] == [0.123, 1.0]


# ---------- UN member list ----------

UN_SNIPPET = """
<div class="card flex-md-row mb-4 box-shadow h-md-250 country"><h2 class="mb-0">Brazil</h2>
<div>Date of Admission: 24-10-1945</div></div>
<div class="card flex-md-row mb-4 box-shadow h-md-250 country">
<h2><a href="https://www.un.org/en/about-us/member-states/turkiye">T&uuml;rkiye</a></h2>
<div>Date of Admission: 24-10-1945</div></div>
<div class="card flex-md-row mb-4 box-shadow h-md-250 country"><h2 class="mb-0">Republic of Korea</h2>
<div>Date of Admission: 17-09-1991</div></div>
"""

WB_SNIPPET = [
    {"id": "BRA", "name": "Brazil", "region": {"id": "LCN"}},
    {"id": "TUR", "name": "Turkiye", "region": {"id": "ECS"}},
    {"id": "KOR", "name": "Korea, Rep.", "region": {"id": "EAS"}},
    {"id": "WLD", "name": "World", "region": {"id": "NA"}},
]


def test_parse_un_page_handles_links_entities_and_dates():
    members = parse_un_page(UN_SNIPPET)
    assert [m["name"] for m in members] == ["Brazil", "Türkiye", "Republic of Korea"]
    assert members[2]["admitted"] == "1991-09-17"


def test_match_iso3_uses_normalized_names_and_explicit_map():
    out = match_iso3(parse_un_page(UN_SNIPPET), WB_SNIPPET)
    assert [m["iso3"] for m in out] == ["BRA", "TUR", "KOR"]


def test_match_iso3_raises_on_unknown_name():
    with pytest.raises(ValueError, match="no ISO3 match"):
        match_iso3([{"name": "Atlantis", "admitted": None}], WB_SNIPPET)


def test_curated_un_member_file():
    data = json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))
    isos = [m["iso3"] for m in data["members"]]
    assert data["count"] == 193 == len(isos) == len(set(isos))
    assert data["source"].startswith("https://www.un.org/")
    assert data["as_of"]
    assert all(len(i) == 3 and i.isupper() for i in isos)
    assert all(m["admitted"] for m in data["members"])
    # partially recognized / observer entities are deliberately not in the scored universe
    un = load_un_members()
    for not_member in ("TWN", "XKX", "PSE", "VAT", "ESH"):
        assert not_member not in un
