"""US states: information only (never part of the risk score, the pillars, the weights or any composite).

Writes web/public/data/us_states.json, loaded by the app only when the United States is opened.

Sources (all free, no API key, public domain as works of the U.S. Government):
  - U.S. Census Bureau, Population Estimates Program, Vintage 2024 (state totals 2020-2024)
  - U.S. Bureau of Economic Analysis (BEA), SAGDP (GDP by state, current dollars; GDP by industry: oil and gas extraction)
    and SAINC (per capita personal income), annual
  - U.S. Bureau of Labor Statistics (BLS), Local Area Unemployment Statistics, seasonally adjusted monthly unemployment rate
    (public API v1, no key: up to 25 series per request, 3 years)
  - USDA Economic Research Service (ERS), Farm Income and Wealth Statistics: cash receipts by state (all commodities, corn,
    soybeans, wheat)
Not used: EIA state energy production (downloads refuse automated access, HTTP 403; the EIA API needs a key) and USDA NASS
QuickStats (needs a key). Oil and gas: BEA value added of "Oil and gas extraction" (NAICS 211) is shown instead, labelled as
value added (dollars), not production volumes.

Run: python -m pipeline.us_states
"""
from __future__ import annotations

import csv
import io
import json
import zipfile
from datetime import date
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import requests

from pipeline.config import OUTPUT_DIR, RAW_DIR
from pipeline.http import USER_AGENT, download_file, fetch_text

RAW = RAW_DIR / "us_states"
OUT = OUTPUT_DIR / "us_states.json"

# FIPS -> USPS code for the 50 states and DC (fixed codes, not data)
FIPS = {"01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL",
        "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME",
        "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH",
        "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI",
        "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI",
        "56": "WY"}
USPS = {v: k for k, v in FIPS.items()}

CENSUS_URL = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/state/totals/NST-EST2024-ALLDATA.csv"
BEA_GDP_URL = "https://apps.bea.gov/regional/zip/SAGDP.zip"
BEA_INC_URL = "https://apps.bea.gov/regional/zip/SAINC.zip"
BLS_URL = "https://api.bls.gov/publicAPI/v1/timeseries/data/"
ERS_PAGE = "https://www.ers.usda.gov/data-products/farm-income-and-wealth-statistics/data-files-us-and-state-level-farm-income-and-wealth-statistics"
PD = "Public domain (work of the U.S. Government)"

SOURCES = {
    "census": {"source": "U.S. Census Bureau, Population Estimates Program (Vintage 2024)", "url": CENSUS_URL, "license": PD},
    "bea_gdp": {"source": "U.S. Bureau of Economic Analysis, GDP by state (SAGDP)", "url": "https://apps.bea.gov/regional/downloadzip.htm", "license": PD},
    "bea_inc": {"source": "U.S. Bureau of Economic Analysis, personal income by state (SAINC1)", "url": "https://apps.bea.gov/regional/downloadzip.htm", "license": PD},
    "bls": {"source": "U.S. Bureau of Labor Statistics, Local Area Unemployment Statistics (seasonally adjusted)", "url": "https://www.bls.gov/lau/", "license": PD},
    "ers": {"source": "USDA Economic Research Service, Farm Income and Wealth Statistics (cash receipts by state)", "url": ERS_PAGE, "license": PD},
}

# id, label, unit, source key, short help
MEASURES = [
    ("population", "Population", "people", "census", "Resident population, 1 July estimate"),
    ("gdp", "GDP", "US$ million", "bea_gdp", "Gross domestic product by state, current dollars"),
    ("income_pc", "Per capita personal income", "US$", "bea_inc", "Personal income divided by population"),
    ("unemployment", "Unemployment rate", "%", "bls", "Seasonally adjusted, latest month"),
    ("oil_gas_va", "Oil and gas extraction (value added)", "US$ million", "bea_gdp",
     "Value added of NAICS 211, current dollars: where the oil and gas industry's output is produced, in dollars, not barrels"),
    ("farm_receipts", "Farm cash receipts", "US$ million", "ers", "Cash receipts from all farm commodities"),
]
# US commodities in the app -> state-level measure that locates them (value, not volume)
COMMODITY_LINK = {
    "crude_oil": ("oil_gas_va", "Oil and gas extraction value added (BEA; dollars, not barrels)"),
    "natural_gas": ("oil_gas_va", "Oil and gas extraction value added (BEA; dollars, not cubic metres)"),
    "maize": ("corn_receipts", "Corn cash receipts (USDA ERS)"),
    "soybeans": ("soy_receipts", "Soybean cash receipts (USDA ERS)"),
    "wheat": ("wheat_receipts", "Wheat cash receipts (USDA ERS)"),
}


def num(s: str) -> Optional[float]:
    s = (s or "").strip().replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None  # BEA "(D)" suppressed, "(NA)", "(L)": shown as missing, never filled in


NAMES: Dict[str, str] = {}


def census() -> Dict[str, Dict[int, float]]:
    text = fetch_text(CENSUS_URL).data
    out: Dict[str, Dict[int, float]] = {}
    for row in csv.DictReader(io.StringIO(text)):
        st = FIPS.get(row["STATE"].zfill(2))
        if row["SUMLEV"] == "040" and st:
            out[st] = {y: float(row[f"POPESTIMATE{y}"]) for y in range(2020, 2025)}
            NAMES[st] = row["NAME"]
    return out


def bea_lines(zip_path: Path, prefix: str, lines: Dict[str, str], first_year: int) -> Dict[str, Dict[str, Dict[int, Optional[float]]]]:
    """{measure: {USPS: {year: value}}} for the given LineCodes of a BEA all-areas CSV."""
    out: Dict[str, Dict[str, Dict[int, Optional[float]]]] = {m: {} for m in lines.values()}
    with zipfile.ZipFile(zip_path) as z:
        name = next(n for n in z.namelist() if n.startswith(prefix) and "ALL_AREAS" in n)
        rows = csv.reader(io.TextIOWrapper(z.open(name), encoding="latin-1"))
        head = next(rows)
        years = [(i, int(h)) for i, h in enumerate(head) if h.strip().isdigit() and int(h) >= first_year]
        for r in rows:
            if len(r) < len(head):
                continue
            fips = r[0].strip().strip('"').strip()
            st = FIPS.get(fips[:2]) if fips.endswith("000") else None
            m = lines.get(r[4].strip())
            if st and m:
                out[m][st] = {y: num(r[i]) for i, y in years}
    return out


def bls() -> Tuple[Dict[str, List[Tuple[str, float]]], str]:
    """Monthly seasonally adjusted unemployment rate per state (3 POST requests of <= 25 series), cached in data/raw."""
    cache = RAW / "bls_laus.json"
    if cache.exists():
        data = json.loads(cache.read_text())
    else:
        ids = [f"LASST{f}0000000000003" for f in sorted(FIPS)]
        series = []
        for i in range(0, len(ids), 25):
            r = requests.post(BLS_URL, json={"seriesid": ids[i:i + 25]}, headers={"User-Agent": USER_AGENT}, timeout=60)
            r.raise_for_status()
            j = r.json()
            if j.get("status") != "REQUEST_SUCCEEDED":
                raise RuntimeError(f"BLS: {j.get('status')} {j.get('message')}")
            series += j["Results"]["series"]
        data = {"fetched": date.today().isoformat(), "series": series}
        RAW.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(data))
    out = {}
    for s in data["series"]:
        st = FIPS[s["seriesID"][5:7]]
        # months BLS publishes as "-" (not available) are skipped, never filled in
        pts = sorted((f"{d['year']}-{d['period'][1:]}", num(d["value"])) for d in s["data"] if d["period"].startswith("M") and d["period"] != "M13")
        pts = [(p, v) for p, v in pts if v is not None]
        out[st] = pts
    return out, data["fetched"]


def ers() -> Tuple[Dict[str, Dict[str, Dict[int, float]]], str]:
    """Cash receipts ($ thousand in the file) by state: all commodities, corn, soybeans, wheat, from the latest ERS release."""
    page = fetch_text(ERS_PAGE).data
    import re
    href = re.search(r'href="(/media/\d+/[a-z]+-\d+-\d{4}-release\.zip)"', page)
    if not href:
        raise RuntimeError("ERS: release zip not found on the data files page")
    url = "https://www.ers.usda.gov" + href.group(1)
    path = download_file(url, RAW / Path(href.group(1)).name)
    want = {"Cash receipts value, all commodities , all": "farm_receipts", "Cash receipts value, corn , all": "corn_receipts",
            "Cash receipts value, soybeans , all": "soy_receipts", "Cash receipts value, wheat , all": "wheat_receipts"}
    out: Dict[str, Dict[str, Dict[int, float]]] = {m: {} for m in want.values()}
    with zipfile.ZipFile(path) as z:
        for row in csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0]), encoding="latin-1")):
            m = want.get(row["VariableDescriptionTotal"])
            st = row["State"]
            if m and st in USPS:
                v = num(row["Amount"])
                if v is not None:
                    out[m].setdefault(st, {})[int(row["Year"])] = v / 1000.0  # $ thousand -> $ million
    return out, url


def latest(series: Dict[int, Optional[float]]) -> Optional[Tuple[int, float]]:
    ys = [y for y, v in series.items() if v is not None]
    return (max(ys), series[max(ys)]) if ys else None


def rank_desc(values: Dict[str, Optional[float]]) -> Dict[str, int]:
    """Rank among the 50 states (1 = largest); DC is shown but not ranked; missing values get no rank."""
    vals = sorted(((v, s) for s, v in values.items() if v is not None and s not in ("DC", "US-DC")), reverse=True)
    return {s: i + 1 for i, (v, s) in enumerate(vals)}


def build() -> dict:
    pop = census()
    gdp = bea_lines(download_file(BEA_GDP_URL, RAW / "SAGDP.zip"), "SAGDP1_", {"3": "gdp"}, 2015)["gdp"]
    oil = bea_lines(download_file(BEA_GDP_URL, RAW / "SAGDP.zip"), "SAGDP2_", {"7": "oil_gas_va"}, 2015)["oil_gas_va"]
    inc = bea_lines(download_file(BEA_INC_URL, RAW / "SAINC.zip"), "SAINC1_", {"3": "income_pc"}, 2015)["income_pc"]
    unemp, bls_fetched = bls()
    farm, ers_url = ers()
    annual = {"population": pop, "gdp": gdp, "income_pc": inc, "oil_gas_va": oil, **farm}
    states = {}
    for st in sorted(USPS):
        vals, series = {}, {}
        for m, src in annual.items():
            s = src.get(st)
            if not s:
                vals[m] = None
                continue
            series[m] = [[y, v] for y, v in sorted(s.items()) if v is not None]
            lt = latest(s)
            vals[m] = {"value": lt[1], "year": lt[0]} if lt else None
        u = unemp.get(st) or []
        vals["unemployment"] = {"value": u[-1][1], "period": u[-1][0]} if u else None
        series["unemployment"] = [[p, v] for p, v in u]
        series = {m: [[p, round(v, 3)] for p, v in pts] for m, pts in series.items()}
        states[f"US-{st}"] = {"name": NAMES.get(st, st), "usps": st, "fips": USPS[st], "values": vals, "series": series}
    # ranks, map bins and shares use ONE common period per measure (the latest one), so years never mix;
    # a state whose latest value is older shows that value with its year, but gets no rank or share
    def common(m: str) -> Tuple[Optional[object], Dict[str, Optional[float]]]:
        key = "period" if m == "unemployment" else "year"
        per = [(v["values"].get(m) or {}).get(key) for v in states.values()]
        per = [x for x in per if x is not None]
        if not per:
            return None, {}
        p = max(per)
        return p, {k: (v["values"][m]["value"] if v["values"].get(m) and v["values"][m].get(key) == p else None) for k, v in states.items()}
    ranks, periods = {}, {}
    for m in [x[0] for x in MEASURES] + ["corn_receipts", "soy_receipts", "wheat_receipts"]:
        periods[m], cur = common(m)
        ranks[m] = rank_desc(cur)
    for k, v in states.items():
        v["ranks"] = {m: r[k] for m, r in ranks.items() if k in r}
    shares = {}
    for m in ["oil_gas_va", "corn_receipts", "soy_receipts", "wheat_receipts"]:
        _, cur = common(m)
        tot = sum(x for x in cur.values() if x and x > 0)
        shares[m] = {"year": periods[m], "total_of_states": round(tot, 1),
                     "top": [{"id": k, "share": round(x / tot, 4)} for k, x in sorted(cur.items(), key=lambda kv: -(kv[1] or 0)) if x and x > 0][:10]}
    today = date.today().isoformat()
    srcs = {k: {**v, "as_of": today} for k, v in SOURCES.items()}
    srcs["bls"]["as_of"] = bls_fetched
    srcs["ers"]["url"] = ers_url
    doc = {
        "informational_only": True, "built": today,
        "note": "Information only: never part of the country risk score, its pillars or weights. Values as published; missing (suppressed) values are shown as missing.",
        "sources": srcs,
        "measures": [{"id": i, "label": l, "unit": u, "source": s, "help": h, "period": periods[i]} for i, l, u, s, h in MEASURES],
        "commodity_link": {c: {"measure": m, "label": l} for c, (m, l) in COMMODITY_LINK.items()},
        "shares": shares,
        "ranking_note": "Ranks are among the 50 states (1 = largest value); the District of Columbia is shown but not ranked.",
        "not_available": [
            "EIA state energy production (crude oil, natural gas, coal, electricity): EIA downloads refuse automated access (HTTP 403) and the EIA API needs a key",
            "USDA NASS crop production volumes: QuickStats needs an API key (cash receipts from USDA ERS are shown instead)",
        ],
        "states": states,
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {"states": len(states), "sizeKB": round(OUT.stat().st_size / 1024)}


if __name__ == "__main__":
    print(build())
