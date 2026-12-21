"""Contagion backtests: pre-event exposure matrices and observed disruption, written to data/validation/ (not shipped).

Every backtest uses a W from BEFORE its event (the app's 2024 W already reflects later changes), built by the same code
as pipeline/contagion.py from BACI HS17 (2017–2024 in one classification). Every shock size and observed figure comes
from a named source (BACI, IMF PortWatch, UN Comtrade); nothing is typed by hand. A backtest whose data is missing is
written as "skipped" with the reason. The TypeScript model is run on this file by web/src/contagion.backtest.test.ts.

Events
  wheat_2022     shock RUS + UKR in wheat; severity = fall in their wheat exports, 2022 vs 2021, BACI tonnes;
                 W = wheat 2021 (import side, plus export side for the sensitivity sweep);
                 observed = per importer fall in total wheat imports, 2022 vs 2021, BACI tonnes
  gas_2022       shock RUS in natural gas (severity as above); W = natural gas 2021;
                 observed = per EU member fall in natural gas imports, 2022 vs 2021, BACI tonnes
  ever_given     chokepoint shock Suez 100% (the Disruption seed, 2024 route shares, applied in the test); W = Trade 2021;
                 observed = per country fall in port trade volume (PortWatch import + export), 23–29 Mar 2021 vs the
                 90 days before
  abqaiq_2019    shock SAU in crude oil; W = crude oil 2019; observed = per reporter fall in crude imported from Saudi
                 Arabia (UN Comtrade monthly, net weight), Sep–Nov 2019 vs Jun–Aug 2019

Run: python -m pipeline.contagion_backtests   (needs data/raw/baci/BACI_HS17_V202601.zip, ~795 MB, not committed)
"""
from __future__ import annotations

import json
import time
from datetime import date, timedelta
from pathlib import Path
from typing import Dict, List, Optional

import pandas as pd

from pipeline.config import RAW_DIR, REPO_ROOT
from pipeline.contagion import exposure_matrix, nodes_from_app, read_baci
from pipeline.fetch.migration import M49_URL, parse_m49
from pipeline.http import fetch_json, fetch_text

HS17_ZIP = RAW_DIR / "baci" / "BACI_HS17_V202601.zip"
OUT = REPO_ROOT / "data" / "validation" / "contagion_backtests_input.json"
BACI_SRC = {"source": "CEPII BACI V202601 (HS 2017), from UN Comtrade", "url": "https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37",
            "license": "Etalab Open Licence 2.0"}
PORTS = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Ports_Data/FeatureServer/0/query"
COMTRADE = "https://comtradeapi.un.org/public/v1/preview/C/M/HS"
EU = ["AUT", "BEL", "BGR", "CYP", "CZE", "DEU", "DNK", "EST", "GRC", "ESP", "FIN", "FRA", "HRV", "HUN", "IRL", "ITA", "LTU", "LUX",
      "LVA", "MLT", "NLD", "POL", "PRT", "ROU", "SWE", "SVN", "SVK"]
CODES = {"wheat": [100111, 100119, 100191, 100199], "natural_gas": [271111, 271121], "crude_oil": [270900]}
MIN_BASE_T = 10_000  # Assumption: importers with at least 10,000 t in the base year (smaller volumes swing on noise)


def sparse(W: dict) -> dict:
    return {"nodes": W["nodes"], "rows": W["rows"], "no_data": W["no_data"], "only_non_node_partners": W["only_non_node_partners"],
            "row_sum": W["row_sum"]}


def export_fall(sel: Dict[int, pd.DataFrame], c: str, iso: str, y0: int, y1: int) -> dict:
    a = sel[y0][(sel[y0]["c"] == c) & (sel[y0]["i"] == iso)]["q"].sum()
    b = sel[y1][(sel[y1]["c"] == c) & (sel[y1]["i"] == iso)]["q"].sum()
    return {"iso3": iso, "severity": round(max(0.0, (a - b) / a), 6) if a > 0 else 0.0, "base_t": round(float(a)), "event_t": round(float(b)),
            "source": f"{BACI_SRC['source']}: exports of {iso} ({c}), {y1} vs {y0}, tonnes"}


def import_falls(sel: Dict[int, pd.DataFrame], c: str, y0: int, y1: int, only: Optional[List[str]] = None) -> Dict[str, float]:
    """Per importer: (base - event) / base in tonnes (positive = imports fell), base at least MIN_BASE_T."""
    a = sel[y0][sel[y0]["c"] == c].groupby("j")["q"].sum()
    b = sel[y1][sel[y1]["c"] == c].groupby("j")["q"].sum()
    out = {}
    for iso, base in a.items():
        if only and iso not in only:
            continue
        if base >= MIN_BASE_T:
            out[iso] = round(float((base - b.get(iso, 0.0)) / base), 6)
    return out


def portwatch_falls(nodes: List[str], start: str, end: str, before_days: int = 90) -> dict:
    """Per country (ISO3): fall in mean daily port trade volume (import + export, metric tons) during the event vs before."""
    def window(lo: str, hi: str) -> Dict[str, float]:
        res = fetch_json(PORTS, {"where": f"date >= DATE '{lo}' AND date <= DATE '{hi}'", "groupByFieldsForStatistics": "ISO3",
                                 "outStatistics": json.dumps([{"statisticType": "sum", "onStatisticField": "import", "outStatisticFieldName": "imp"},
                                                              {"statisticType": "sum", "onStatisticField": "export", "outStatisticFieldName": "exp"}]),
                                 "f": "json"}, timeout=180)
        if "features" not in res.data:
            raise RuntimeError("PortWatch Daily_Ports_Data format changed (no features); stopping")
        days = (date.fromisoformat(hi) - date.fromisoformat(lo)).days + 1
        return {f["attributes"]["ISO3"]: ((f["attributes"]["imp"] or 0) + (f["attributes"]["exp"] or 0)) / days for f in res.data["features"] if f["attributes"].get("ISO3")}
    s = date.fromisoformat(start)
    base = window((s - timedelta(days=before_days)).isoformat(), (s - timedelta(days=1)).isoformat())
    ev = window(start, end)
    obs = {iso: round((b - ev.get(iso, 0.0)) / b, 6) for iso, b in base.items() if iso in nodes and b > 0}
    return {"observed": obs, "base_window": [(s - timedelta(days=before_days)).isoformat(), (s - timedelta(days=1)).isoformat()], "event_window": [start, end]}


def comtrade_saudi_crude(months: List[str], m49: Dict[int, str], pause: float = 3.0) -> Dict[str, Dict[str, float]]:
    """{iso3: {YYYYMM: net weight kg}} of HS 2709 imported from Saudi Arabia (partner 682), as reported by importers."""
    out: Dict[str, Dict[str, float]] = {}
    for m in months:
        for attempt in range(4):
            res = fetch_json(COMTRADE, {"period": m, "partnerCode": 682, "cmdCode": "2709", "flowCode": "M"}, timeout=120, use_cache=True)
            rows = res.data.get("data") if isinstance(res.data, dict) else None
            if rows:
                break
            time.sleep(pause * (attempt + 2))
            res = fetch_json(COMTRADE, {"period": m, "partnerCode": 682, "cmdCode": "2709", "flowCode": "M"}, timeout=120, refresh=True)
            rows = res.data.get("data") if isinstance(res.data, dict) else None
            if rows:
                break
        if not rows:
            raise RuntimeError(f"UN Comtrade returned no rows for {m} after retries (rate limit?); stopping")
        for r in rows:
            iso = m49.get(int(r["reporterCode"]))
            if iso and r.get("netWgt"):
                out.setdefault(iso, {})[m] = out.setdefault(iso, {}).get(m, 0.0) + float(r["netWgt"])
        time.sleep(pause)
    return out


def build() -> dict:
    if not HS17_ZIP.exists():
        raise RuntimeError(f"{HS17_ZIP} is missing (BACI HS17, ~795 MB); download it first")
    nodes = nodes_from_app()
    tot, sel = {}, {}
    for y in (2019, 2021, 2022):
        tot[y], sel[y] = read_baci(HS17_ZIP, y, CODES, with_q=True)
    events = []

    # 1. Russia and Ukraine wheat, 2022
    wf = sel[2021][sel[2021]["c"] == "wheat"]
    events.append({"id": "wheat_2022", "title": "Russia and Ukraine wheat, 2022", "status": "ok", "network": "commodity_wheat", "W_year": 2021,
                   "shock": {"type": "countries", "origins": [export_fall(sel, "wheat", "RUS", 2021, 2022), export_fall(sel, "wheat", "UKR", 2021, 2022)]},
                   "W": sparse(exposure_matrix(wf, nodes, "import")), "W_export": sparse(exposure_matrix(wf, nodes, "export")),
                   "observed": import_falls(sel, "wheat", 2021, 2022),
                   "observed_def": "Per importer: fall in total wheat imports, 2022 vs 2021, tonnes (positive = fell); importers with at least 10,000 t in 2021",
                   "sources": [BACI_SRC], "caveats": "Annual data; many causes (prices, harvests, the Black Sea Grain Initiative, other suppliers)."})

    # 2. Russia gas to the EU, 2022 (BACI records the producing partner: RUS is 22.9% of EU27 gas imports in 2021, transit partners do not appear)
    gf = sel[2021][sel[2021]["c"] == "natural_gas"]
    events.append({"id": "gas_2022", "title": "Russia gas to the EU, 2022", "status": "ok", "network": "commodity_natural_gas", "W_year": 2021,
                   "shock": {"type": "countries", "origins": [export_fall(sel, "natural_gas", "RUS", 2021, 2022)]},
                   "W": sparse(exposure_matrix(gf, nodes, "import")),
                   "observed": import_falls(sel, "natural_gas", 2021, 2022, only=EU),
                   "observed_def": "Per EU member: fall in natural gas imports (LNG and gaseous), 2022 vs 2021, tonnes (positive = fell)",
                   "sources": [BACI_SRC], "caveats": "EU members only (n is small). LNG imports rose in 2022, so many members show a rise; storage refill and demand cuts also move these numbers."})

    # 3. Ever Given, Suez, 23–29 March 2021
    pw = portwatch_falls(nodes, "2021-03-23", "2021-03-29")
    events.append({"id": "ever_given", "title": "Ever Given, Suez Canal, 23–29 March 2021", "status": "ok", "network": "trade", "W_year": 2021,
                   "shock": {"type": "chokepoint", "cp": {"suez": 1}, "seed": "Disruption exposure (2024 route shares, the only route data the app has)"},
                   "W": sparse(exposure_matrix(tot[2021], nodes, "import")), "observed": pw["observed"],
                   "observed_def": f"Per country: fall in mean daily port trade volume (PortWatch import + export, metric tons), {pw['event_window'][0]} to {pw['event_window'][1]} vs {pw['base_window'][0]} to {pw['base_window'][1]} (positive = fell)",
                   "sources": [BACI_SRC, {"source": "IMF PortWatch, Daily_Ports_Data (AIS-based estimates)", "url": "https://portwatch.imf.org/pages/data-and-methodology",
                                          "license": "IMF terms of use (free, with attribution)"}],
                   "caveats": "Seven days is short and effects reach ports later; the seed uses 2024 route shares; port volume has many daily causes."})

    # 4. Abqaiq, September 2019
    m49 = parse_m49(fetch_text(M49_URL).data)
    months = ["201906", "201907", "201908", "201909", "201910", "201911"]
    try:
        ct = comtrade_saudi_crude(months, m49)
        obs = {}
        for iso, mm in ct.items():
            if not all(m in mm for m in months):
                continue  # a reporter with a missing month is left out, not filled
            pre, post = sum(mm[m] for m in months[:3]), sum(mm[m] for m in months[3:])
            if pre > 0:
                obs[iso] = round((pre - post) / pre, 6)
        cf = sel[2019][sel[2019]["c"] == "crude_oil"]
        events.append({"id": "abqaiq_2019", "title": "Abqaiq, September 2019", "status": "ok" if len(obs) >= 5 else "skipped",
                       "reason": None if len(obs) >= 5 else f"only {len(obs)} Comtrade reporters with all six months",
                       "network": "commodity_crude_oil", "W_year": 2019,
                       "shock": {"type": "countries", "origins": [{"iso3": "SAU", "severity": 1.0,
                                                                   "source": "Not needed for ranks: with one origin the linear model's impacts scale with the severity, so ranks and the top 10 do not depend on it"}]},
                       "W": sparse(exposure_matrix(cf, nodes, "import")), "observed": obs,
                       "observed_def": "Per reporter: fall in crude oil (HS 2709) imported from Saudi Arabia, net weight, Sep–Nov 2019 vs Jun–Aug 2019 (UN Comtrade monthly, importer-reported; reporters with all six months)",
                       "sources": [BACI_SRC, {"source": "UN Comtrade public preview API (monthly, HS 2709, partner Saudi Arabia)", "url": "https://comtradeplus.un.org/",
                                              "license": "UN Comtrade terms of use (free public data, attribution)"}],
                       "caveats": "Few monthly reporters; Saudi exports were partly kept up from storage, so a weeks-long output loss need not show in monthly imports."})
    except RuntimeError as e:
        events.append({"id": "abqaiq_2019", "title": "Abqaiq, September 2019", "status": "skipped", "reason": f"UN Comtrade monthly data not available: {e}"})

    doc = {"note": "Contagion backtests input (pre-event W and observed disruption). Not shipped to the app; information only.",
           "min_base_tonnes": MIN_BASE_T, "events": events}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    return doc


def main() -> None:
    doc = build()
    for e in doc["events"]:
        print(e["id"], e["status"], e.get("reason") or "", "observed n =", len(e.get("observed", {})),
              "origins:", [(o["iso3"], o["severity"]) for o in e.get("shock", {}).get("origins", [])])
    print(f"wrote {OUT} ({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
