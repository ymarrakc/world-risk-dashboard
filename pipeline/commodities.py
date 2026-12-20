"""Commodities (informational only; NEVER part of the score, pillars or weights).

Writes new files only, under web/public/data/commodities/ (served by the app):
  <commodity>.json  production by country (share of world output, rank, year), top exporters / importers and
                    net trade status by value (where trade data exists)
  profiles.json     per-country profile: export composition (top 5 HS chapters, broad classes), commodity
                    share of exports + UNCTAD 60% flag, export concentration (HHI), resource rents (latest +
                    20-year history), commodities the country is a top-10 world producer of
Existing data files are not touched, so the composite score cannot change.

Sources (all open; licence checked 2026-12-20):
  World Bank WDI natural resource rents (CC BY 4.0)
  CEPII BACI V202601 (HS22, 2024; Etalab 2.0): export composition, exporters / importers. BACI reconciles UN
      Comtrade declarations; it is used instead of the Comtrade API (quota-limited) for reliable bulk access.
  Our World in Data energy dataset (Energy Institute Statistical Review; CC BY 4.0): oil, gas, coal production
  USGS Mineral Commodity Summaries 2026 data release (public domain): copper, lithium, cobalt, rare earths
  FAOSTAT QCL (CC BY 4.0): wheat, soybeans, maize
Run: python -m pipeline.commodities
"""

from __future__ import annotations

import csv
import io
import json
import zipfile
from collections import defaultdict
from datetime import date
from typing import Dict, List, Optional

import pandas as pd

from pipeline.config import CURATED_DIR, OUTPUT_DIR, RAW_DIR
from pipeline.fetch.migration import M49_URL, parse_m49
from pipeline.fetch.worldbank import fetch_indicator
from pipeline.http import download_file, fetch_text
from pipeline.transform.indicators import latest_records

OUT = OUTPUT_DIR / "commodities"
TODAY = date.today().isoformat()

BACI_ZIP = RAW_DIR / "baci" / "BACI_HS22_V202601.zip"
BACI = {"source": "CEPII BACI V202601 (HS 2022), from UN Comtrade", "source_url": "https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37",
        "license": "Etalab Open Licence 2.0", "year": 2024}
OWID = {"source": "Our World in Data energy dataset (Energy Institute Statistical Review of World Energy)",
        "source_url": "https://github.com/owid/energy-data", "license": "CC BY 4.0"}
OWID_CSV = RAW_DIR / "energy" / "owid-energy-data.csv"
OWID_URL = "https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv"
USGS = {"source": "USGS Mineral Commodity Summaries 2026, data release (world mine production)",
        "source_url": "https://www.sciencebase.gov/catalog/item/69837e43b66b01367d7ec7c7", "license": "Public domain (U.S. Government work)"}
USGS_CSV_URL = ("https://www.sciencebase.gov/catalog/file/get/69837e43b66b01367d7ec7c7?f=__disk__d3%2Fac%2F84%2F"
                "d3ac8466552946c5e8caa2c2c6338d9e1aff655d")
FAO = {"source": "FAOSTAT, Crops and livestock products (QCL), element Production",
       "source_url": "https://www.fao.org/faostat/en/#data/QCL", "license": "CC BY 4.0 (FAO statistical database terms of use)"}
FAO_ZIP_URL = "https://bulks-faostat.fao.org/production/Production_Crops_Livestock_E_All_Data_(Normalized).zip"
WB_RENTS = {"total": "NY.GDP.TOTL.RT.ZS", "oil": "NY.GDP.PETR.RT.ZS", "gas": "NY.GDP.NGAS.RT.ZS",
            "coal": "NY.GDP.COAL.RT.ZS", "minerals": "NY.GDP.MINR.RT.ZS", "forest": "NY.GDP.FRST.RT.ZS"}

COMMODITIES = [
    {"id": "crude_oil", "label": "Crude oil", "src": "owid", "col": "oil_production", "unit": "TWh",
     "hs": [270900]},
    {"id": "natural_gas", "label": "Natural gas", "src": "owid", "col": "gas_production", "unit": "TWh",
     "hs": [271111, 271121]},
    {"id": "coal", "label": "Coal", "src": "owid", "col": "coal_production", "unit": "TWh",
     "hs": [270111, 270112, 270119, 270120]},
    {"id": "copper", "label": "Copper", "src": "usgs", "name": "Copper", "unit": "t (copper content)",
     "hs": [260300, 740200, 740311, 740312, 740313, 740319]},
    {"id": "lithium", "label": "Lithium", "src": "usgs", "name": "Lithium", "unit": "t (lithium content)",
     "hs": [282520, 283691]},
    {"id": "cobalt", "label": "Cobalt", "src": "usgs", "name": "Cobalt", "unit": "t (cobalt content)",
     "hs": [260500, 810520, 282200]},
    {"id": "rare_earths", "label": "Rare earths", "src": "usgs", "name": "Rare Earths", "unit": "t (rare-earth-oxide equivalent)",
     "hs": [280530, 284610, 284690]},
    {"id": "wheat", "label": "Wheat", "src": "fao", "item": "15", "unit": "t", "hs": [100111, 100119, 100191, 100199]},
    {"id": "soybeans", "label": "Soybeans", "src": "fao", "item": "236", "unit": "t", "hs": [120110, 120190]},
    {"id": "maize", "label": "Maize", "src": "fao", "item": "56", "unit": "t", "hs": [100510, 100590]},
]

# Broad export classes by HS chapter (an HS-chapter approximation of UNCTAD's commodity groups, SITC 0+1+2+3+4+68+667+971):
ENERGY = {27}
METALS = {25, 26, 71, 74, 75, 76, 78, 79, 80, 81}
AGRI = set(range(1, 25)) | {41, 44, 45, 47, 50, 51, 52, 53}
OTHER = {97, 98, 99}


def hs_class(ch: int) -> str:
    if ch in ENERGY:
        return "Energy"
    if ch in METALS:
        return "Metals and minerals"
    if ch in AGRI:
        return "Agriculture"
    if ch in OTHER:
        return "Other"
    return "Manufactures"


def hhi(shares: List[float]) -> float:
    """Herfindahl-Hirschman Index: sum of squared shares (shares as fractions), 0..1."""
    return float(sum(s * s for s in shares))


def hhi_label(h: Optional[float]) -> Optional[str]:
    if h is None:
        return None
    return "diversified" if h < 0.15 else "moderate" if h <= 0.25 else "concentrated"


DEPENDENCE_THRESHOLD = 0.60  # UNCTAD: commodity-dependent when commodities exceed 60% of merchandise exports


def ranked(values: Dict[str, float], world: Optional[float] = None) -> List[dict]:
    """[{iso3, value, share, rank}] sorted by value; share = value / world (or of the sum when no world total)."""
    tot = world if world and world > 0 else sum(v for v in values.values() if v > 0)
    rows = sorted(((k, v) for k, v in values.items() if v is not None and v > 0), key=lambda x: -x[1])
    return [{"iso3": k, "value": v, "share": float(f"{v / tot:.4g}") if tot else None, "rank": i + 1} for i, (k, v) in enumerate(rows)]


# ---------------------------------------------------------------------------------------------------------
def un_members() -> Dict[str, str]:
    m = json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))["members"]
    return {x["iso3"]: x.get("name", x["iso3"]) for x in m} if isinstance(m[0], dict) else {x: x for x in m}


def name_index() -> Dict[str, str]:
    """Country name -> ISO3 from the shipped country list, plus the spellings USGS uses."""
    cs = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    idx = {c["name"].lower(): c["iso3"] for c in cs}
    idx.update({"united states": "USA", "russia": "RUS", "china": "CHN", "congo (kinshasa)": "COD", "burma": "MMR",
                "korea, republic of": "KOR", "vietnam": "VNM", "turkey": "TUR", "iran": "IRN", "tanzania": "TZA",
                "bolivia": "BOL", "laos": "LAO", "united kingdom": "GBR", "netherlands": "NLD", "greenland": "GRL",
                "congo (brazzaville)": "COG", "venezuela": "VEN", "syria": "SYR", "moldova": "MDA"})
    return idx


def owid_production(c: dict) -> dict:
    path = download_file(OWID_URL, OWID_CSV)
    rows = list(csv.DictReader(path.open(encoding="utf-8")))
    world = {int(r["year"]): float(r[c["col"]]) for r in rows if r["country"] == "World" and r[c["col"]]}
    year = max(world)
    vals = {r["iso_code"]: float(r[c["col"]]) for r in rows
            if int(r["year"]) == year and r[c["col"]] and len(r["iso_code"]) == 3 and not r["iso_code"].startswith("OWID")}
    return {**OWID, "year": year, "world_total": world[year], "rows": ranked(vals, world[year]), "withheld": []}


def usgs_production(c: dict, names: Dict[str, str]) -> dict:
    path = download_file(USGS_CSV_URL, RAW_DIR / "usgs" / "MCS2026_Commodities_Data.csv")
    rows = list(csv.DictReader(io.StringIO(path.read_bytes().decode("utf-8-sig", errors="replace"))))
    prod = [r for r in rows if r["Commodity"] == c["name"] and r["Section"].startswith("World")
            and r["Statistics"] == "Production" and r["Statistics_detail"].startswith("Mine production")]
    year = max(int(r["Year"]) for r in prod)
    num = lambda s: float(s.replace(",", "")) if s and s.replace(",", "").replace(".", "").isdigit() else None
    world = next((num(r["Value"]) for r in prod if r["Country"] == "World total" and int(r["Year"]) == year), None)
    vals, withheld, unmatched, none_reported = {}, [], [], []
    for r in prod:
        if int(r["Year"]) != year or r["Country"] in ("World total", "Other countries") or r["Statistics_detail"] != "Mine production":
            continue
        iso = names.get(r["Country"].lower())
        v = num(r["Value"])
        if iso is None:
            unmatched.append(r["Country"])
        elif v is None and r["Value"].strip() == "W":
            withheld.append({"iso3": iso, "value_text": "W"})  # "W" = withheld to avoid disclosing company proprietary data
        elif v is None:
            none_reported.append(iso)  # "—" in the USGS table (mis-decoded dash): no mine production reported
        else:
            vals[iso] = v
    return {**USGS, "year": year, "world_total": world, "rows": ranked(vals, world), "withheld": withheld,
            "none_reported": none_reported, "unmatched": unmatched, "note": "Mine production; USGS estimates for the latest year. 'Other countries' are not itemized."}


def fao_production(c: dict, m49: Dict[int, str], cache: dict) -> dict:
    if "rows" not in cache:
        path = download_file(FAO_ZIP_URL, RAW_DIR / "faostat" / "QCL.zip")
        keep = []
        with zipfile.ZipFile(path) as z, z.open("Production_Crops_Livestock_E_All_Data_(Normalized).csv") as f:
            for r in csv.DictReader(io.TextIOWrapper(f, encoding="latin-1")):
                if r["Element"] == "Production" and r["Item Code"] in ("15", "236", "56") and r["Value"]:
                    keep.append(r)
        cache["rows"] = keep
    rows = [r for r in cache["rows"] if r["Item Code"] == c["item"]]
    world = {int(r["Year"]): float(r["Value"]) for r in rows if r["Area Code (M49)"].strip("'") == "001"}
    year = max(world)
    vals = {}
    for r in rows:
        if int(r["Year"]) != year:
            continue
        code = r["Area Code (M49)"].strip("'")
        iso = m49.get(int(code)) if code.isdigit() else None
        if iso:
            vals[iso] = float(r["Value"])
    return {**FAO, "year": year, "world_total": world[year], "rows": ranked(vals, world[year]), "withheld": []}


def baci_tables(codes: Dict[str, List[int]]):
    """One pass over BACI 2024: exporter x HS chapter values, and exports / imports per commodity (US$ thousand)."""
    want = {k: cid for cid, ks in codes.items() for k in ks}
    with zipfile.ZipFile(BACI_ZIP) as z:
        cc = pd.read_csv(io.BytesIO(z.read(next(n for n in z.namelist() if n.startswith("country_codes")))))
        iso = dict(zip(cc["country_code"], cc["country_iso3"]))
        chap, exp, imp = [], [], []
        with z.open(next(n for n in z.namelist() if "_Y2024_" in n)) as f:
            for ch in pd.read_csv(f, usecols=["i", "j", "k", "v"], chunksize=2_000_000):
                ch["ch"] = ch["k"] // 10000
                chap.append(ch.groupby(["i", "ch"], as_index=False)["v"].sum())
                sel = ch[ch["k"].isin(want)].copy()
                sel["c"] = sel["k"].map(want)
                exp.append(sel.groupby(["c", "i"], as_index=False)["v"].sum())
                imp.append(sel.groupby(["c", "j"], as_index=False)["v"].sum())
    chap = pd.concat(chap).groupby(["i", "ch"], as_index=False)["v"].sum()
    exp = pd.concat(exp).groupby(["c", "i"], as_index=False)["v"].sum()
    imp = pd.concat(imp).groupby(["c", "j"], as_index=False)["v"].sum()
    for df, col in ((chap, "i"), (exp, "i"), (imp, "j")):
        df[col] = df[col].map(iso)
    return chap.dropna(), exp.dropna(), imp.dropna()


def build() -> dict:
    OUT.mkdir(parents=True, exist_ok=True)
    un = un_members()
    names = name_index()
    m49 = parse_m49(fetch_text(M49_URL).data)
    fao_cache: dict = {}
    chap, exp, imp = baci_tables({c["id"]: c["hs"] for c in COMMODITIES})

    summary = []
    top10: Dict[str, List[dict]] = defaultdict(list)
    for c in COMMODITIES:
        prod = owid_production(c) if c["src"] == "owid" else usgs_production(c, names) if c["src"] == "usgs" else fao_production(c, m49, fao_cache)
        e = exp[exp["c"] == c["id"]].set_index("i")["v"].to_dict()
        m = imp[imp["c"] == c["id"]].set_index("j")["v"].to_dict()
        net = {k: ("net exporter" if e.get(k, 0) > m.get(k, 0) else "net importer") for k in sorted(set(e) | set(m)) if e.get(k, 0) != m.get(k, 0)}
        doc = {"id": c["id"], "label": c["label"], "unit": c["unit"], "informational_only": True,
               "production": prod,
               "trade": {**BACI, "hs6": c["hs"], "basis": "export / import value, US$ thousand",
                         "exporters": ranked(e)[:20], "importers": ranked(m)[:20], "net_status": net}}
        (OUT / f"{c['id']}.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        for r in prod["rows"][:10]:
            top10[r["iso3"]].append({"commodity": c["id"], "label": c["label"], "rank": r["rank"], "share": r["share"], "year": prod["year"],
                                     "source": prod["source"]})
        summary.append({"id": c["id"], "label": c["label"], "unit": c["unit"], "year": prod["year"], "source": prod["source"],
                        "source_url": prod["source_url"], "license": prod["license"], "producers": len(prod["rows"])})

    # export composition and concentration (BACI 2024, HS chapters)
    exports: Dict[str, dict] = {}
    for i, g in chap.groupby("i"):
        tot = float(g["v"].sum())
        if tot <= 0:
            continue
        g = g.assign(share=g["v"] / tot).sort_values("share", ascending=False)
        cls = defaultdict(float)
        for ch, s in zip(g["ch"], g["share"]):
            cls[hs_class(int(ch))] += float(s)
        commodity = cls["Energy"] + cls["Metals and minerals"] + cls["Agriculture"]
        h = hhi(list(g["share"]))
        exports[i] = {"year": BACI["year"], "total_usd_thousand": round(tot), "hs_level": "HS chapter (2-digit)",
                      "top5": [{"hs": f"{int(ch):02d}", "class": hs_class(int(ch)), "share": round(float(s), 5)} for ch, s in zip(g["ch"][:5], g["share"][:5])],
                      "classes": {k: round(v, 5) for k, v in sorted(cls.items())},
                      "commodity_share": round(commodity, 5), "dependent": commodity > DEPENDENCE_THRESHOLD,
                      "hhi": round(h, 5), "hhi_label": hhi_label(h)}

    # resource rents (World Bank WDI; latest + 2005–2025 history)
    rents: Dict[str, dict] = defaultdict(dict)
    rent_meta = {}
    for key, code in WB_RENTS.items():
        s = fetch_indicator(code)
        rent_meta[key] = {"code": code, "source": s["source"], "source_url": s["source_url"], "as_of": s["as_of"]}
        for iso, rec in latest_records(s, list(un), date.today().year).items():
            rents[iso][key] = {"value": rec["value"], "year": rec["year"], "stale": rec["stale"], "history": rec["history"]}

    profiles = {}
    for iso in sorted(un):
        profiles[iso] = {"exports": exports.get(iso), "rents": rents.get(iso) or None, "top10_producer": sorted(top10.get(iso, []), key=lambda x: x["rank"])}
    out = {"informational_only": True,
           "note": ("Commodity metrics are informational and excluded from the risk score on purpose, to avoid double-counting "
                    "with the Fiscal & external and Geopolitical exposure pillars."),
           "built": TODAY,
           "sources": {"exports": {**BACI, "classes": "HS-chapter approximation of UNCTAD commodity groups", "dependence_threshold": DEPENDENCE_THRESHOLD,
                                   "hhi": "sum of squared HS-chapter export shares (0–1); < 0.15 diversified, 0.15–0.25 moderate, > 0.25 concentrated"},
                       "rents": {"source": "World Bank, World Development Indicators", "license": "CC BY 4.0", "codes": rent_meta,
                                 "source_url": "https://data.worldbank.org/indicator/NY.GDP.TOTL.RT.ZS"},
                       "production": summary},
           "commodities": summary,
           "countries": profiles}
    (OUT / "profiles.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return out


def main() -> None:
    out = build()
    ok = sum(1 for p in out["countries"].values() if p["exports"])
    print(f"profiles: {len(out['countries'])} countries, export composition for {ok}")
    for c in out["commodities"]:
        doc = json.loads((OUT / f"{c['id']}.json").read_text(encoding="utf-8"))
        print(c["id"], c["year"], [(r["iso3"], round(r["share"] or 0, 3)) for r in doc["production"]["rows"][:5]], doc["production"].get("unmatched"))


if __name__ == "__main__":
    main()
