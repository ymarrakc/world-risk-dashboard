"""Regime-type (V-Dem via OWID) and Wikipedia parsers."""

from __future__ import annotations

import pytest

from pipeline.fetch.regime import parse_regime_csv
from pipeline.fetch.wikipedia import parse_summary, parse_titles

CSV = """entity,code,year,regime_row_owid
Brazil,BRA,2024,Electoral democracy
Brazil,BRA,2025,Electoral democracy
Brazil,BRA,1900,Closed autocracy
Kosovo,OWID_KOS,2025,Electoral democracy
Denmark,DNK,2025,Liberal democracy
Nowhere,NWH,2025,
"""


def test_regime_takes_latest_year_and_skips_owid_entities():
    r = parse_regime_csv(CSV)
    assert r["BRA"] == {"regime": "Electoral democracy", "year": 2025}
    assert r["DNK"]["regime"] == "Liberal democracy"
    assert "NWH" not in r          # missing value stays missing
    assert len(r) == 2             # OWID_KOS is not an ISO3 code


def test_regime_rejects_unknown_labels():
    with pytest.raises(ValueError, match="Unexpected regime label"):
        parse_regime_csv("entity,code,year,regime_row_owid\nX,XXX,2025,Benevolent dictatorship\n")


def _b(iso, url):
    return {"iso": {"value": iso}, "article": {"value": url}}


def test_parse_titles_filters_and_decodes():
    doc = {"results": {"bindings": [
        _b("COG", "https://en.wikipedia.org/wiki/Republic_of_the_Congo"),
        _b("CIV", "https://en.wikipedia.org/wiki/C%C3%B4te_d%27Ivoire"),
        _b("ZZZ", "https://en.wikipedia.org/wiki/Elsewhere"),
    ]}}
    assert parse_titles(doc, ["COG", "CIV"]) == {"COG": "Republic_of_the_Congo",
                                                 "CIV": "Côte_d'Ivoire"}


def test_parse_titles_raises_on_ambiguity():
    doc = {"results": {"bindings": [_b("DNK", "https://en.wikipedia.org/wiki/Denmark"),
                                    _b("DNK", "https://en.wikipedia.org/wiki/Kingdom_of_Denmark")]}}
    with pytest.raises(ValueError, match="several Wikipedia articles"):
        parse_titles(doc, ["DNK"])


def test_parse_summary_keeps_source_link_and_revision_date():
    doc = {"title": "Brazil", "extract": "Brazil is a country.", "timestamp": "2026-12-01T10:00:00Z",
           "content_urls": {"desktop": {"page": "https://en.wikipedia.org/wiki/Brazil"}}}
    s = parse_summary(doc)
    assert s == {"title": "Brazil", "extract": "Brazil is a country.",
                 "url": "https://en.wikipedia.org/wiki/Brazil", "as_of": "2026-12-01",
                 "source": "Wikipedia (CC BY-SA 4.0)"}
