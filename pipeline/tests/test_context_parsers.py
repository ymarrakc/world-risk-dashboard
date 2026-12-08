"""Regime-type (V-Dem via OWID) parser."""

from __future__ import annotations

import pytest

from pipeline.fetch.regime import parse_regime_csv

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
