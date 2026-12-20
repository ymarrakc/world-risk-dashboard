"""Currencies panel data (information only: never part of the risk score, the pillars, the weights or any composite).

Writes web/public/data/fx/fx.json, loaded by the app only when the Currencies panel is opened.

Sources (all free, no key):
  - ECB euro foreign exchange reference rates, end of day, through the Frankfurter API v2 pinned to the ECB provider
    (`?providers=ECB`). Frankfurter's code is MIT; the data belongs to the ECB (cite the ECB, state modifications).
  - BIS effective exchange rates (dataflow WS_EER), monthly real broad index (REER), 64 economies.
  - IMF COFER, currency composition of official foreign exchange reserves: world totals only (country data is confidential).

How a change is defined (the one place; METHODOLOGY.md repeats it):
  rate  q(t)   = units of currency X per 1 unit of the base currency B (market quote, e.g. USD/JPY = 150: 150 yen per dollar)
  change       = (q(then) / q(now) - 1) * 100
  A positive change means X gained against B (one unit of B buys fewer units of X). A weaker X gives a negative change.
  The ECB publishes against the euro, so with E = EUR/X (units of X per euro):
      q_usd = EUR/X divided by EUR/USD      (the USD cross, derived)
      q_eur = EUR/X                          (as published)

Run: python -m pipeline.fx
"""
from __future__ import annotations

import csv
import io
import json
import math
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

import pandas as pd

from pipeline import config
from pipeline.http import fetch_json, fetch_text

OUT = config.OUTPUT_DIR / "fx" / "fx.json"

FRANKFURTER = "https://api.frankfurter.dev/v2"
PROVIDER = "ECB"
ECB_PAGE = "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html"
ECB_TERMS = "https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html"
BIS_URL = "https://stats.bis.org/api/v2/data/dataflow/BIS/WS_EER/1.0/M.R.B.*"
BIS_PAGE = "https://data.bis.org/topics/EER"
BIS_TERMS = "https://www.bis.org/terms_conditions.htm"
BIS_HEADERS = {"Accept": "application/vnd.sdmx.data+csv;version=1.0.0"}
COFER_URL = "https://api.imf.org/external/sdmx/2.1/data/IMF.STA,COFER/all"
COFER_PAGE = "https://data.imf.org/en/datasets/IMF.STA:COFER"

# staleness thresholds (CLAUDE.md-style: flagged, never hidden or filled)
RATE_STALE_DAYS = 7
REER_STALE_MONTHS = 3
COFER_STALE_QUARTERS = 2

# BIS economies that are not UN members in the app's universe, so they have no ISO3 in the app. Documented in
# METHODOLOGY.md and asserted exactly by the tests. XM is the euro area aggregate (the euro's members are in the app
# individually); HK (Hong Kong SAR) and TW (Taiwan) are not UN members, so the app has no polygon for them.
BIS_UNMAPPED = {"XM": "Euro area (aggregate)", "HK": "Hong Kong SAR (not a UN member)", "TW": "Taiwan (not a UN member)"}

# Wikidata currency label (the app's countries.json facts.currency) for each ECB currency. Reference mapping only,
# no numbers. "peso" is Mexico's label; the Philippines uses "Philippine peso". Hong Kong has no UN-member country.
LABELS = {
    "AUD": "Australian dollar", "BRL": "Brazilian real", "CAD": "Canadian dollar", "CHF": "Swiss franc",
    "CNY": "renminbi", "CZK": "Czech koruna", "DKK": "Danish krone", "EUR": "euro", "GBP": "pound sterling",
    "HUF": "forint", "IDR": "rupiah", "ILS": "new shekel", "INR": "Indian rupee", "ISK": "Icelandic króna",
    "JPY": "yen", "KRW": "won", "MXN": "peso", "MYR": "Malaysian ringgit", "NOK": "Norwegian krone",
    "NZD": "New Zealand dollar", "PHP": "Philippine peso", "PLN": "złoty", "RON": "Romanian leu",
    "SEK": "Swedish krona", "SGD": "Singapore dollar", "THB": "baht", "TRY": "Turkish lira",
    "USD": "United States dollar", "ZAR": "rand",
}
# The issuing country that the globe flies to. The euro has no single issuer: it flies to Germany and the panel
# lists every country that uses it. HKD has none (Hong Kong is not a UN member).
MAIN = {
    "AUD": "AUS", "BRL": "BRA", "CAD": "CAN", "CHF": "CHE", "CNY": "CHN", "CZK": "CZE", "DKK": "DNK", "EUR": "DEU",
    "GBP": "GBR", "HUF": "HUN", "IDR": "IDN", "ILS": "ISR", "INR": "IND", "ISK": "ISL", "JPY": "JPN", "KRW": "KOR",
    "MXN": "MEX", "MYR": "MYS", "NOK": "NOR", "NZD": "NZL", "PHP": "PHL", "PLN": "POL", "RON": "ROU", "SEK": "SWE",
    "SGD": "SGP", "THB": "THA", "TRY": "TUR", "USD": "USA", "ZAR": "ZAF",
}
# Zimbabwe lists seven currencies in Wikidata (a multi-currency economy): no single one is "its currency".
MULTI_CURRENCY = {"ZWE"}

COFER_CODES = {"CI_USD": "USD", "CI_EUR": "EUR", "CI_JPY": "JPY", "CI_GBP": "GBP", "CI_CNY": "CNY", "CI_AUD": "AUD",
               "CI_CAD": "CAD", "CI_CHF": "CHF", "CI_OTHC": "OTHER"}


# ---------------------------------------------------------------------------------------------------------
# changes (pure functions; the tests use them with fixtures)
# ---------------------------------------------------------------------------------------------------------
def cross_rates(eur_quotes: Dict[str, float], base: str) -> Dict[str, float]:
    """Units of each currency per 1 unit of `base`, from ECB quotes (units per 1 EUR; EUR itself = 1.0)."""
    b = eur_quotes[base]
    return {k: v / b for k, v in eur_quotes.items()}


def pct_change(now: Optional[float], then: Optional[float]) -> Optional[float]:
    """(q(then) / q(now) - 1) * 100 for quotes in units of X per base: positive = X gained against the base."""
    if now is None or then is None or not (now > 0) or not (then > 0):
        return None
    out = (then / now - 1.0) * 100.0
    return out if math.isfinite(out) else None


def on_or_before(series: pd.Series, when: date) -> Optional[Tuple[date, float]]:
    """Latest observation on or before `when` (rates exist on ECB business days only). None if nothing earlier."""
    s = series.dropna()
    s = s[[d <= when for d in s.index]]
    if s.empty:
        return None
    return s.index[-1], float(s.iloc[-1])


def reference_dates(as_of: date) -> Dict[str, date]:
    """Comparison dates: 1M and 1Y are calendar offsets; YTD compares with the end of the previous year."""
    return {"m1": (pd.Timestamp(as_of) - pd.DateOffset(months=1)).date(),
            "ytd": date(as_of.year - 1, 12, 31),
            "y1": (pd.Timestamp(as_of) - pd.DateOffset(years=1)).date()}


def changes_for(series: pd.Series, as_of: date) -> Tuple[Dict[str, Optional[float]], Dict[str, str]]:
    """The four changes and, for each one that is null, the reason."""
    now = on_or_before(series, as_of)
    out: Dict[str, Optional[float]] = {"d1": None, "m1": None, "ytd": None, "y1": None}
    why: Dict[str, str] = {}
    if now is None or now[0] != as_of:
        return out, {k: f"no ECB rate for {as_of}" for k in out}
    prev = [d for d in series.dropna().index if d < as_of]
    ref = {"d1": (prev[-1] if prev else None)}
    ref.update(reference_dates(as_of))
    for k, when in ref.items():
        if when is None:
            why[k] = "no earlier ECB rate"
            continue
        then = on_or_before(series, when) if k != "d1" else (when, float(series.loc[when]))
        if then is None:
            why[k] = f"no ECB rate on or before {when}"
            continue
        out[k] = pct_change(now[1], then[1])
        if out[k] is None:
            why[k] = "rate not usable"
    return out, why


def weekly(series: pd.Series, end: date, weeks: int = 52) -> Tuple[List[str], List[Optional[float]]]:
    """Last rate of each ISO week over the last `weeks` weeks; the final point is the latest rate itself."""
    s = series.dropna()
    s = s[[d > end - timedelta(weeks=weeks + 1) for d in s.index]]
    wk = {}
    for d, v in s.items():
        wk[d.isocalendar()[:2]] = (d, float(v))
    pts = sorted(wk.values())[-(weeks + 1):]
    return [d.isoformat() for d, _ in pts], [round(v, 6) for _, v in pts]


# ---------------------------------------------------------------------------------------------------------
# staleness (flags only)
# ---------------------------------------------------------------------------------------------------------
def rate_is_stale(as_of: str, today: date) -> bool:
    return (today - date.fromisoformat(as_of)).days > RATE_STALE_DAYS


def reer_is_stale(month: str, today: date) -> bool:
    y, m = int(month[:4]), int(month[5:7])
    return (today.year * 12 + today.month) - (y * 12 + m) > REER_STALE_MONTHS


def cofer_is_stale(quarter: str, today: date) -> bool:
    y, q = int(quarter[:4]), int(quarter[-1])
    return (today.year * 4 + (today.month - 1) // 3 + 1) - (y * 4 + q) > COFER_STALE_QUARTERS


# ---------------------------------------------------------------------------------------------------------
# ECB through Frankfurter
# ---------------------------------------------------------------------------------------------------------
def fetch_ecb(today: date, refresh: bool = False) -> Tuple[pd.DataFrame, Dict[str, str], str, str]:
    """(date x currency table of units per 1 EUR, names, url, fetched_at). The currency list is exactly the ECB's
    list on the latest date; nothing is added."""
    start = today - timedelta(days=400)
    res = fetch_json(f"{FRANKFURTER}/rates", {"providers": PROVIDER, "from": start.isoformat(), "to": today.isoformat()},
                     refresh=refresh)
    rows = res.data
    if not isinstance(rows, list) or not rows:
        raise RuntimeError("Frankfurter returned no ECB rates (an unknown provider returns an empty list); stopping")
    df = pd.DataFrame(rows)
    if not {"date", "base", "quote", "rate"} <= set(df.columns) or set(df["base"]) != {"EUR"}:
        raise RuntimeError("Frankfurter v2 response format changed (expected date/base/quote/rate with base EUR); stopping")
    df["date"] = pd.to_datetime(df["date"]).dt.date
    table = df.pivot(index="date", columns="quote", values="rate").sort_index()
    latest = table.index[-1]
    cols = [c for c in table.columns if pd.notna(table.loc[latest, c])]
    table = table[cols]
    cur = fetch_json(f"{FRANKFURTER}/currencies", {"providers": PROVIDER}, refresh=refresh).data
    names = {c["iso_code"]: c["name"] for c in cur}
    return table, names, res.url, res.fetched_at


# ---------------------------------------------------------------------------------------------------------
# countries that use each currency (from the app's own facts.currency)
# ---------------------------------------------------------------------------------------------------------
def load_country_currencies() -> Dict[str, List[str]]:
    doc = json.loads((config.OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))
    return {c["iso3"]: list((c.get("facts") or {}).get("currency") or []) for c in doc["countries"]}


def load_eu_members() -> set:
    doc = json.loads((config.OUTPUT_DIR / "alliances.json").read_text(encoding="utf-8"))
    return {m["iso3"] for b in doc["blocs"] if b["id"] == "EU" for m in b["members"]}


def countries_by_code(country_labels: Dict[str, List[str]], codes, eu_members: Optional[set] = None) -> Dict[str, List[str]]:
    """ISO3 of the countries using each currency (Wikidata label in the app's facts). The euro maps to its users that
    are EU members, i.e. the euro-area members; countries that use the euro without being EU members (Andorra, Monaco,
    Montenegro, San Marino) are listed separately by `other_euro_users`."""
    by_label: Dict[str, List[str]] = {}
    for iso3, labels in country_labels.items():
        if iso3 in MULTI_CURRENCY:
            continue
        for lab in labels:
            by_label.setdefault(lab, []).append(iso3)
    out = {c: sorted(by_label.get(LABELS[c], [])) if c in LABELS else [] for c in codes}
    if eu_members is not None and "EUR" in out:
        out["EUR"] = [i for i in out["EUR"] if i in eu_members]
    return out


def other_euro_users(country_labels: Dict[str, List[str]], eu_members: set) -> List[str]:
    return sorted(i for i, labs in country_labels.items() if LABELS["EUR"] in labs and i not in eu_members and i not in MULTI_CURRENCY)


def build_currencies(table: pd.DataFrame, names: Dict[str, str], by_code: Dict[str, List[str]], url: str,
                     fetched_at: str, today: date) -> dict:
    as_of = table.index[-1]
    usd = table["USD"]
    rows = []
    for code in sorted(table.columns):
        eur_x = table[code]
        usd_x = eur_x / usd  # units of X per USD (EUR/X divided by EUR/USD)
        ch_u, why_u = changes_for(usd_x, as_of) if code != "USD" else ({k: None for k in ("d1", "m1", "ytd", "y1")}, {k: "base currency" for k in ("d1", "m1", "ytd", "y1")})
        ch_e, why_e = changes_for(eur_x, as_of) if code != "EUR" else ({k: None for k in ("d1", "m1", "ytd", "y1")}, {k: "base currency" for k in ("d1", "m1", "ytd", "y1")})
        dates, sp_u = weekly(usd_x, as_of)
        _, sp_e = weekly(eur_x, as_of)
        rows.append({
            "code": code, "name": names.get(code, code),
            "countries": by_code.get(code, []), "main": MAIN.get(code) if by_code.get(code) else None,
            "rate_usd": round(float(usd_x.iloc[-1]), 6), "rate_eur": round(float(eur_x.iloc[-1]), 6),
            "changes_usd": {k: (None if v is None else round(v, 4)) for k, v in ch_u.items()},
            "changes_eur": {k: (None if v is None else round(v, 4)) for k, v in ch_e.items()},
            "na_usd": why_u, "na_eur": why_e,
            "spark_dates": dates, "spark_usd": sp_u, "spark_eur": sp_e,
            "as_of": as_of.isoformat(), "source": f"ECB euro foreign exchange reference rate via Frankfurter (provider {PROVIDER})",
            "stale": rate_is_stale(as_of.isoformat(), today),
        })
    return {"as_of": as_of.isoformat(), "eur_usd": round(float(usd.iloc[-1]), 6), "currencies": rows, "url": url,
            "fetched_at": fetched_at}


# ---------------------------------------------------------------------------------------------------------
# BIS real effective exchange rates
# ---------------------------------------------------------------------------------------------------------
def month_minus(month: str, n: int) -> str:
    y, m = int(month[:4]), int(month[5:7])
    t = y * 12 + (m - 1) - n
    return f"{t // 12:04d}-{t % 12 + 1:02d}"


def parse_bis(text: str, a2map: Dict[str, str], universe: set) -> dict:
    """Latest REER, its month and the 12-month % change per economy. Economies with no ISO3 in the app are listed
    in `unmapped` (code and name), never dropped silently."""
    by_area: Dict[str, Dict[str, float]] = {}
    title: Dict[str, str] = {}
    for r in csv.DictReader(io.StringIO(text)):
        if not r.get("OBS_VALUE"):
            continue
        by_area.setdefault(r["REF_AREA"], {})[r["TIME_PERIOD"]] = float(r["OBS_VALUE"])
        title[r["REF_AREA"]] = r["TITLE_TS"].split(" - ")[0]
    economies, unmapped = {}, {}
    for area, obs in sorted(by_area.items()):
        iso3 = a2map.get(area)
        latest = max(obs)
        if iso3 not in universe:
            unmapped[area] = title[area]
            continue
        back = obs.get(month_minus(latest, 12))
        economies[iso3] = {"economy": title[area], "ref_area": area, "value": round(obs[latest], 4), "month": latest,
                           "change_1y_pct": None if back is None else round((obs[latest] / back - 1) * 100, 4),
                           "base_month": month_minus(latest, 12),
                           "na_reason": None if back is not None else f"no BIS value for {month_minus(latest, 12)}"}
    return {"economies": economies, "unmapped": unmapped}


def fetch_bis(a2map: Dict[str, str], universe: set, today: date, refresh: bool = False) -> dict:
    start = (pd.Timestamp(today) - pd.DateOffset(months=16)).strftime("%Y-%m")
    res = fetch_text(BIS_URL, {"startPeriod": start}, headers=BIS_HEADERS, refresh=refresh)
    out = parse_bis(res.data, a2map, universe)
    months = [e["month"] for e in out["economies"].values()]
    latest = max(months)
    out.update({
        "source": "Bank for International Settlements, effective exchange rates (WS_EER), real, broad basket (64 economies), monthly, 2020 = 100",
        "source_url": BIS_PAGE, "api_url": res.url, "terms_url": BIS_TERMS, "as_of": latest, "fetched_at": res.fetched_at,
        "stale": reer_is_stale(latest, today),
        "meaning": "A real effective exchange rate (REER) is a currency's value against a basket of its trading partners' currencies, adjusted for price differences.",
    })
    return out


# ---------------------------------------------------------------------------------------------------------
# IMF COFER (world totals)
# ---------------------------------------------------------------------------------------------------------
def parse_cofer(xml_text: str) -> dict:
    """World (G001) quarterly shares of allocated reserves by currency, plus the unallocated share separately."""
    root = ET.fromstring(xml_text)
    shares: Dict[str, Tuple[str, float]] = {}
    unalloc: Optional[Tuple[str, float]] = None
    for s in root.iter("Series"):
        a = s.attrib
        if a.get("COUNTRY") != "G001" or a.get("FREQUENCY") != "Q" or a.get("TYPE_OF_TRANSFORMATION") != "SHRO_PT":
            continue
        obs = [(o.attrib["TIME_PERIOD"], float(o.attrib["OBS_VALUE"])) for o in s.iter("Obs") if o.attrib.get("OBS_VALUE")]
        if not obs:
            continue
        q, v = max(obs)
        if a["INDICATOR"] == "AFXRA" and a["FXR_CURRENCY"] in COFER_CODES:
            shares[COFER_CODES[a["FXR_CURRENCY"]]] = (q, v)
        elif a["INDICATOR"] == "UFXRA" and a["FXR_CURRENCY"] == "CI_T":
            unalloc = (q, v)
    if not shares:
        raise RuntimeError("IMF COFER response format changed (no world quarterly share series found); stopping")
    quarter = max(q for q, _ in shares.values())
    return {"quarter": quarter, "shares": {k: round(v, 4) for k, (q, v) in sorted(shares.items()) if q == quarter},
            "unallocated": None if unalloc is None else {"quarter": unalloc[0], "value": round(unalloc[1], 4)}}


def fetch_cofer(today: date, refresh: bool = False) -> dict:
    res = fetch_text(COFER_URL, {"lastNObservations": 1}, refresh=refresh, timeout=120)
    out = parse_cofer(res.data)
    out.update({"source": "International Monetary Fund, Currency Composition of Official Foreign Exchange Reserves (COFER), world total",
                "source_url": COFER_PAGE, "api_url": res.url, "as_of": out["quarter"], "fetched_at": res.fetched_at,
                "stale": cofer_is_stale(out["quarter"], today),
                "meaning": "Shares of the world's allocated official foreign exchange reserves held in each currency (percent). Country data is confidential."})
    return out


# ---------------------------------------------------------------------------------------------------------
def build(today: Optional[date] = None, refresh: bool = False) -> dict:
    today = today or datetime.now(timezone.utc).date()
    table, names, url, fetched_at = fetch_ecb(today, refresh)
    labels = load_country_currencies()
    eu = load_eu_members()
    by_code = countries_by_code(labels, table.columns, eu)
    ecb = build_currencies(table, names, by_code, url, fetched_at, today)
    for c in ecb["currencies"]:
        if c["code"] == "EUR":
            c["other_users"] = other_euro_users(labels, eu)

    wb = fetch_json("https://api.worldbank.org/v2/country", {"format": "json", "per_page": 400}, refresh=refresh).data[1]
    a2map = {c["iso2Code"]: c["id"] for c in wb if c.get("iso2Code")}
    bis = fetch_bis(a2map, set(labels), today, refresh)
    cofer = fetch_cofer(today, refresh)
    doc = {
        "generated_at": fetched_at, "as_of": ecb["as_of"], "fetched_at": fetched_at,
        "provider": PROVIDER,
        "source": "ECB euro foreign exchange reference rates, end of day, via Frankfurter API v2 (provider ECB)",
        "source_url": ECB_PAGE, "terms_url": ECB_TERMS, "api_url": ecb["url"],
        "note": "End-of-day reference rates, not live prices. USD crosses are derived from the ECB's euro quotes; changes are computed by this project.",
        "eur_usd": ecb["eur_usd"], "stale": rate_is_stale(ecb["as_of"], today),
        "currencies": ecb["currencies"], "bis_reer": bis, "cofer": cofer,
    }
    return doc


def validate(doc: dict) -> None:
    """Stop (do not publish) on anything that would show a wrong or non-finite number."""
    for c in doc["currencies"]:
        assert c["rate_usd"] > 0 and c["rate_eur"] > 0, c["code"]
        for k in ("changes_usd", "changes_eur"):
            for v in c[k].values():
                assert v is None or (isinstance(v, float) and math.isfinite(v)), (c["code"], k)


def main() -> None:
    doc = build()
    validate(doc)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    b, c = doc["bis_reer"], doc["cofer"]
    print(f"fx: {len(doc['currencies'])} ECB currencies as of {doc['as_of']}; BIS REER {len(b['economies'])} economies "
          f"({b['as_of']}), unmapped {sorted(b['unmapped'])}; COFER {c['quarter']}; wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
