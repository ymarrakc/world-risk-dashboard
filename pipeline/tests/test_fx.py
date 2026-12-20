"""Currencies panel: ECB rates, BIS REER, IMF COFER. Fixtures give hand-computed answers; the generated file is
checked for schema, mapping, staleness and for never touching the score."""

from __future__ import annotations

import ast
import json
import math
from datetime import date
from pathlib import Path

import pandas as pd
import pytest

from pipeline import fx
from pipeline.config import CURATED_DIR, OUTPUT_DIR

FX_FILE = OUTPUT_DIR / "fx" / "fx.json"


@pytest.fixture(scope="module")
def doc() -> dict:
    return json.loads(FX_FILE.read_text(encoding="utf-8"))


def _series(pairs):
    return pd.Series([v for _, v in pairs], index=[d for d, _ in pairs], dtype=float)


# ---- cross rates and the sign convention (fixtures, hand-computed) ------------------------------------------------
def test_cross_rate_matches_a_hand_computed_example():
    # 1 EUR = 1.25 USD = 150 JPY  ->  1 USD = 150 / 1.25 = 120 JPY, and 1 USD = 0.8 EUR
    q = fx.cross_rates({"EUR": 1.0, "USD": 1.25, "JPY": 150.0}, "USD")
    assert q["JPY"] == pytest.approx(120.0)
    assert q["EUR"] == pytest.approx(0.8)
    assert q["USD"] == pytest.approx(1.0)


def test_weaker_currency_gives_a_negative_change():
    # yen per dollar rises from 100 to 125: the yen weakened by 20% in value terms ((100/125 - 1) = -20%)
    assert fx.pct_change(now=125.0, then=100.0) == pytest.approx(-20.0)
    # and a stronger currency (units per dollar fall 100 -> 80) gains 25%
    assert fx.pct_change(now=80.0, then=100.0) == pytest.approx(25.0)


def test_changes_for_uses_the_documented_reference_dates():
    as_of = date(2026, 12, 18)
    s = _series([(date(2025, 12, 17), 200.0), (date(2025, 12, 31), 160.0), (date(2026, 11, 17), 125.0),
                 (date(2026, 12, 17), 110.0), (as_of, 100.0)])
    ch, why = fx.changes_for(s, as_of)
    assert ch["d1"] == pytest.approx((110 / 100 - 1) * 100)      # previous business day
    assert ch["m1"] == pytest.approx((125 / 100 - 1) * 100)      # 2026-11-18 -> latest on or before: 2026-11-17
    assert ch["ytd"] == pytest.approx((160 / 100 - 1) * 100)     # end of the previous year
    assert ch["y1"] == pytest.approx((200 / 100 - 1) * 100)      # 2025-12-18 -> latest on or before: 2025-12-17
    assert why == {}


def test_a_missing_reference_is_null_with_a_reason_never_filled():
    as_of = date(2026, 12, 18)
    s = _series([(date(2026, 12, 17), 110.0), (as_of, 100.0)])   # no history older than a day
    ch, why = fx.changes_for(s, as_of)
    assert ch["d1"] is not None and ch["m1"] is None and ch["ytd"] is None and ch["y1"] is None
    assert set(why) == {"m1", "ytd", "y1"} and all("no ECB rate" in w for w in why.values())


def test_no_rate_on_the_latest_date_gives_all_null():
    s = _series([(date(2026, 12, 10), 100.0)])
    ch, why = fx.changes_for(s, date(2026, 12, 18))
    assert all(v is None for v in ch.values()) and len(why) == 4


def test_pct_change_rejects_unusable_input():
    assert fx.pct_change(None, 1.0) is None and fx.pct_change(1.0, None) is None
    assert fx.pct_change(0.0, 1.0) is None and fx.pct_change(1.0, float("nan")) is None


def test_weekly_series_keeps_the_last_rate_of_each_week_and_ends_on_the_latest():
    end = date(2026, 12, 18)  # a Friday
    s = _series([(date(2026, 12, 14), 1.0), (date(2026, 12, 15), 2.0), (end, 3.0), (date(2026, 12, 7), 9.0)])
    dates, vals = fx.weekly(s.sort_index(), end, weeks=4)
    assert dates[-1] == "2026-12-18" and vals[-1] == 3.0 and vals[-2] == 9.0 and len(vals) == 2


# ---- the generated file --------------------------------------------------------------------------------------------
def test_schema_every_currency_has_code_rate_asof_source_and_finite_changes(doc):
    assert doc["provider"] == "ECB" and doc["as_of"] and doc["source_url"] and doc["terms_url"]
    assert len(doc["currencies"]) >= 25
    for c in doc["currencies"]:
        assert len(c["code"]) == 3 and c["code"].isupper()
        assert c["rate_usd"] > 0 and c["rate_eur"] > 0 and c["as_of"] and c["source"]
        for key in ("changes_usd", "changes_eur"):
            assert set(c[key]) == {"d1", "m1", "ytd", "y1"}
            for v in c[key].values():
                assert v is None or (isinstance(v, (int, float)) and math.isfinite(v))
        assert len(c["spark_usd"]) == len(c["spark_eur"]) == len(c["spark_dates"]) >= 40
    raw = FX_FILE.read_text(encoding="utf-8")
    assert "NaN" not in raw and "Infinity" not in raw


def test_usd_cross_in_the_file_is_the_ecb_quote_divided_by_eur_usd(doc):
    by = {c["code"]: c for c in doc["currencies"]}
    for code, c in by.items():
        assert c["rate_usd"] == pytest.approx(c["rate_eur"] / doc["eur_usd"], rel=1e-4)
    assert by["EUR"]["rate_eur"] == 1.0 and by["USD"]["rate_usd"] == 1.0
    assert by["USD"]["rate_eur"] == pytest.approx(doc["eur_usd"], rel=1e-9)


def test_the_currency_list_is_the_provider_list_nothing_added(doc):
    codes = {c["code"] for c in doc["currencies"]}
    assert {"EUR", "USD", "JPY", "GBP", "CHF", "CNY"} <= codes
    assert "RUB" not in codes and "BGN" not in codes  # no longer published by the ECB


# ---- ISO3 mapping ------------------------------------------------------------------------------------------------
def test_iso3_mapping_only_uses_un_member_codes(doc):
    un = {m["iso3"] for m in json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))["members"]}
    for c in doc["currencies"]:
        assert set(c["countries"]) <= un, c["code"]
        assert c["main"] is None or c["main"] in un
        if c["main"]:
            assert c["main"] in c["countries"] or c["code"] == "EUR"
    assert set(doc["currencies"][0]["countries"]) <= un


def test_the_euro_maps_to_the_euro_area_members_in_the_app_data(doc):
    eur = next(c for c in doc["currencies"] if c["code"] == "EUR")
    eu = fx.load_eu_members()
    assert set(eur["countries"]) <= eu                       # members only
    assert {"DEU", "FRA", "ITA", "ESP", "NLD", "IRL"} <= set(eur["countries"])
    assert not ({"DNK", "SWE", "POL", "CZE", "HUN", "ROU"} & set(eur["countries"]))  # EU but not euro users
    assert set(eur["other_users"]).isdisjoint(eu) and "ZWE" not in eur["countries"] + eur["other_users"]
    labels = fx.load_country_currencies()
    assert all("euro" in labels[i] for i in eur["countries"] + eur["other_users"])


def test_a_label_maps_to_one_currency_only_and_zimbabwe_is_excluded(doc):
    seen = {}
    for c in doc["currencies"]:
        for i in c["countries"]:
            seen.setdefault(i, []).append(c["code"])
    assert "ZWE" not in seen
    assert all(len(v) == 1 for v in seen.values()), {k: v for k, v in seen.items() if len(v) > 1}
    assert seen["MEX"] == ["MXN"] and seen["PHL"] == ["PHP"] and seen["KOR"] == ["KRW"] and "PRK" not in seen


def test_hong_kong_has_no_country_so_its_row_cannot_fly(doc):
    hkd = next(c for c in doc["currencies"] if c["code"] == "HKD")
    assert hkd["countries"] == [] and hkd["main"] is None


# ---- BIS ---------------------------------------------------------------------------------------------------------
BIS_CSV = """DATAFLOW,FREQ,EER_TYPE,EER_BASKET,REF_AREA,TIME_PERIOD,OBS_VALUE,TITLE_TS
BIS:WS_EER(1.0),M,R,B,US,2025-11,100.0,United States - Real - Broad (64 economies)
BIS:WS_EER(1.0),M,R,B,US,2026-11,110.0,United States - Real - Broad (64 economies)
BIS:WS_EER(1.0),M,R,B,JP,2026-11,70.0,Japan - Real - Broad (64 economies)
BIS:WS_EER(1.0),M,R,B,XM,2026-11,98.0,Euro area - Real - Broad (64 economies)
BIS:WS_EER(1.0),M,R,B,TW,2026-11,99.0,Chinese Taipei - Real - Broad (64 economies)
"""


def test_bis_parser_change_month_and_unmapped_codes():
    out = fx.parse_bis(BIS_CSV, {"US": "USA", "JP": "JPN"}, {"USA", "JPN"})
    us = out["economies"]["USA"]
    assert us["value"] == 110.0 and us["month"] == "2026-11" and us["change_1y_pct"] == pytest.approx(10.0)
    assert out["economies"]["JPN"]["change_1y_pct"] is None and "2025-11" in out["economies"]["JPN"]["na_reason"]
    assert set(out["unmapped"]) == {"XM", "TW"}


def test_bis_unmapped_list_is_exactly_the_documented_list(doc):
    assert set(doc["bis_reer"]["unmapped"]) == set(fx.BIS_UNMAPPED) == {"XM", "HK", "TW"}
    assert len(doc["bis_reer"]["economies"]) + len(doc["bis_reer"]["unmapped"]) == 64
    un = {m["iso3"] for m in json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))["members"]}
    assert set(doc["bis_reer"]["economies"]) <= un


def test_month_arithmetic():
    assert fx.month_minus("2026-11", 12) == "2025-11" and fx.month_minus("2026-02", 3) == "2025-11"


# ---- COFER -------------------------------------------------------------------------------------------------------
def _cofer_xml(shares, unalloc="0"):
    series = "".join(f'<Series COUNTRY="G001" INDICATOR="AFXRA" FXR_CURRENCY="{k}" TYPE_OF_TRANSFORMATION="SHRO_PT" FREQUENCY="Q">'
                     f'<Obs TIME_PERIOD="2026-Q2" OBS_VALUE="1"/><Obs TIME_PERIOD="2026-Q3" OBS_VALUE="{v}"/></Series>'
                     for k, v in shares.items())
    series += ('<Series COUNTRY="G001" INDICATOR="UFXRA" FXR_CURRENCY="CI_T" TYPE_OF_TRANSFORMATION="SHRO_PT" FREQUENCY="Q">'
               f'<Obs TIME_PERIOD="2026-Q3" OBS_VALUE="{unalloc}"/></Series>')
    series += '<Series COUNTRY="G110" INDICATOR="AFXRA" FXR_CURRENCY="CI_USD" TYPE_OF_TRANSFORMATION="SHRO_PT" FREQUENCY="Q"><Obs TIME_PERIOD="2026-Q3" OBS_VALUE="99"/></Series>'
    return f"<root>{series}</root>"


def test_cofer_parser_takes_world_latest_quarter_and_keeps_unallocated_apart():
    out = fx.parse_cofer(_cofer_xml({"CI_USD": 60.0, "CI_EUR": 25.0, "CI_OTHC": 15.0}, unalloc="3.5"))
    assert out["quarter"] == "2026-Q3" and out["shares"] == {"EUR": 25.0, "OTHER": 15.0, "USD": 60.0}
    assert out["unallocated"] == {"quarter": "2026-Q3", "value": 3.5}


def test_cofer_format_change_stops_instead_of_guessing():
    with pytest.raises(RuntimeError):
        fx.parse_cofer("<root></root>")


def test_cofer_shares_sum_to_100(doc):
    c = doc["cofer"]
    assert abs(sum(c["shares"].values()) - 100) <= 0.5
    assert c["unallocated"] is not None and "unallocated" not in c["shares"]


# ---- staleness (flags only) ------------------------------------------------------------------------------------------
def test_staleness_thresholds():
    today = date(2026, 12, 20)
    assert not fx.rate_is_stale("2026-12-13", today) and fx.rate_is_stale("2026-12-12", today)      # > 7 days
    assert not fx.reer_is_stale("2026-09", today) and fx.reer_is_stale("2026-08", today)             # > 3 months
    assert not fx.cofer_is_stale("2026-Q2", today) and fx.cofer_is_stale("2026-Q1", today)           # > 2 quarters


def test_stale_flags_in_the_file_follow_the_rules(doc):
    gen = date.fromisoformat(doc["fetched_at"][:10])
    assert doc["stale"] == fx.rate_is_stale(doc["as_of"], gen)
    assert doc["bis_reer"]["stale"] == fx.reer_is_stale(doc["bis_reer"]["as_of"], gen)
    assert doc["cofer"]["stale"] == fx.cofer_is_stale(doc["cofer"]["quarter"], gen)


# ---- never part of the score -----------------------------------------------------------------------------------------
def test_fx_never_touches_the_score_or_the_country_file():
    tree = ast.parse(Path(fx.__file__).read_text(encoding="utf-8"))
    imported = {n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module} | \
               {a.name for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names}
    assert not any("score" in m or "indicators" in m for m in imported), imported
    assert fx.OUT == OUTPUT_DIR / "fx" / "fx.json"       # the only file it writes
    score_cfg = Path(fx.config.__file__).read_text(encoding="utf-8")
    assert "fx.json" not in score_cfg and "pipeline.fx" not in score_cfg
    countries = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    assert not any("fx" in k.lower().split("_") and "rate" not in k for c in countries for k in c["indicators"])
