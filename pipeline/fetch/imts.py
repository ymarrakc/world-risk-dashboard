"""Stage 3.1: bilateral goods trade by partner from the IMF's International Trade in Goods by Partner Country
(IMTS, formerly Direction of Trade Statistics), dataset IMF.STA:IMTS, via the IMF SDMX 3.0 API used for WEO.

Rules (from the brief):
- annual goods exports (XG_FOB_USD) and imports (MG_CIF_USD) in US dollars, latest year with broad
  reporter coverage (2025; a reporter without 2025 World totals falls back to 2024, then 2023);
- country partners only: World, regional/analytical aggregates (codes G…, GX…), "not specified"
  (TX…), the EU, and dissolved entities are dropped;
- the reporter's own figure first; where it is missing, the partner's mirror figure (the partner's
  imports from / exports to the reporter), flagged "mirror"; IMF staff estimates (status "e") flagged;
- shares are computed against the dataset's own World total for the reporter; partner sums need not
  equal it (unallocated trade, confidentiality, re-exports).
- a mirror figure larger than the reporter's own World total cannot be a share of it (e.g. Thailand's
  reported imports from Kiribati are 8x Kiribati's reported exports): it is dropped, never capped, and
  counted per country (`mirror_dropped`).
The SDMX time filter returned empty series on 2026-12-08, so `lastNObservations=3` is used instead.
"""

from __future__ import annotations

from datetime import date
from typing import Dict, Iterable, List, Optional, Tuple

from pipeline.http import fetch_json

API = "https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.STA/IMTS/+/*.{ind}.*.A"
CODELIST = "https://api.imf.org/external/sdmx/3.0/structure/codelist/IMF/CL_COUNTRY/+"
PAGE = "https://data.imf.org/en/datasets/IMF.STA:IMTS"
SOURCE = "IMF, International Trade in Goods by Partner Country (IMTS, formerly DOTS)"
LICENSE = "IMF copyright; free reuse with attribution (imf.org/external/terms.htm)"
EXPORTS, IMPORTS = "XG_FOB_USD", "MG_CIF_USD"
WORLD = "G001"
YEARS = ("2025", "2024", "2023")
DISSOLVED = {"ANT", "SUN", "CSK", "DDR", "SCG", "YAR", "YMD", "YUG"}
RECODE = {"KOS": "XKX", "WBG": "PSE"}  # the project's codes for Kosovo and Palestine
TOP_N = 10

Flows = Dict[Tuple[str, str, str], Tuple[float, bool]]  # (reporter, partner, year) -> (US$, estimated)


def is_country_partner(code: str) -> bool:
    return len(code) == 3 and code.isalpha() and code.isupper() and code not in DISSOLVED


def parse(doc: dict) -> Flows:
    """SDMX-JSON (series key COUNTRY:INDICATOR:COUNTERPART:FREQ) -> {(reporter, partner, year): (value, estimated)}.
    Observation attributes are [PRECISION, DERIVATION_TYPE, STATUS]; STATUS 'e' = IMF staff estimate."""
    data = doc["data"]
    st = data["structures"][0]
    dims = st["dimensions"]["series"]
    ids = [d["id"] for d in dims]
    rep = [v["id"] for v in dims[ids.index("COUNTRY")]["values"]]
    par = [v["id"] for v in dims[ids.index("COUNTERPART_COUNTRY")]["values"]]
    years = [v["value"] for v in st["dimensions"]["observation"][0]["values"]]  # not sorted: map by index
    out: Flows = {}
    for key, s in data["dataSets"][0]["series"].items():
        k = [int(x) for x in key.split(":")]
        r, p = rep[k[ids.index("COUNTRY")]], par[k[ids.index("COUNTERPART_COUNTRY")]]
        for t, obs in (s.get("observations") or {}).items():
            if obs and obs[0] not in (None, ""):
                status = obs[3] if len(obs) > 3 else None
                out[(RECODE.get(r, r), RECODE.get(p, p), years[int(t)])] = (float(obs[0]), status == "e")
    return out


def pick_year(reporter: str, xg: Flows, mg: Flows, years: Iterable[str] = YEARS) -> Optional[str]:
    for y in years:
        if (reporter, WORLD, y) in xg and (reporter, WORLD, y) in mg:
            return y
    return None


def flow(reporter: str, partner: str, year: str, own: Flows, mirror: Flows) -> Optional[Tuple[float, str, bool]]:
    """Reporter's own figure, else the partner's mirror figure. Returns (value, basis, estimated)."""
    if (reporter, partner, year) in own:
        v, e = own[(reporter, partner, year)]
        return v, "reported", e
    if (partner, reporter, year) in mirror:
        v, e = mirror[(partner, reporter, year)]
        return v, "mirror", e
    return None


def partner_table(reporter: str, xg: Flows, mg: Flows, partners: Iterable[str], years: Iterable[str] = YEARS) -> Optional[dict]:
    """Shares of the reporter's exports and imports by partner, against the dataset's World totals."""
    y = pick_year(reporter, xg, mg, years)
    if y is None:
        return None
    wx, wm = xg[(reporter, WORLD, y)][0], mg[(reporter, WORLD, y)][0]
    rows = []
    dropped = 0
    for p in partners:
        if p == reporter or not is_country_partner(p):
            continue
        ex = flow(reporter, p, y, xg, mg)   # exports: mirror = partner's imports from the reporter
        im = flow(reporter, p, y, mg, xg)   # imports: mirror = partner's exports to the reporter
        if ex and ex[1] == "mirror" and ex[0] > wx:
            ex, dropped = None, dropped + 1
        if im and im[1] == "mirror" and im[0] > wm:
            im, dropped = None, dropped + 1
        if not ex and not im:
            continue
        rows.append({
            "iso3": p,
            "exp_share": round(100 * ex[0] / wx, 3) if ex and wx > 0 else None,
            "imp_share": round(100 * im[0] / wm, 3) if im and wm > 0 else None,
            "exp_basis": ex[1] if ex else None, "imp_basis": im[1] if im else None,
            "estimated": bool((ex and ex[2]) or (im and im[2])),
            "trade_share": round(100 * ((ex[0] if ex else 0) + (im[0] if im else 0)) / (wx + wm), 3) if wx + wm > 0 else None,
        })
    rows.sort(key=lambda r: -(r["trade_share"] or 0))
    for i, r in enumerate(rows):
        r["rank"] = i + 1
    exp_rank = {r["iso3"]: i + 1 for i, r in enumerate(sorted((r for r in rows if r["exp_share"]), key=lambda r: -r["exp_share"]))}
    imp_rank = {r["iso3"]: i + 1 for i, r in enumerate(sorted((r for r in rows if r["imp_share"]), key=lambda r: -r["imp_share"]))}
    for r in rows:
        r["exp_rank"], r["imp_rank"] = exp_rank.get(r["iso3"]), imp_rank.get(r["iso3"])
    return {"year": int(y), "exports_world_usd": wx, "imports_world_usd": wm, "rows": rows, "mirror_dropped": dropped,
            "partner_sum_exp_pct": round(sum(r["exp_share"] or 0 for r in rows), 1),
            "partner_sum_imp_pct": round(sum(r["imp_share"] or 0 for r in rows), 1)}


def load_flows(refresh: bool = False) -> Tuple[Flows, Flows]:
    hdr = {"Accept": "application/vnd.sdmx.data+json"}
    res_x = fetch_json(API.format(ind=EXPORTS), {"lastNObservations": 3}, headers=hdr, refresh=refresh, timeout=600)
    res_m = fetch_json(API.format(ind=IMPORTS), {"lastNObservations": 3}, headers=hdr, refresh=refresh, timeout=600)
    return parse(res_x.data), parse(res_m.data)


def fetch_trade_partners(universe: List[str], refresh: bool = False) -> dict:
    hdr = {"Accept": "application/vnd.sdmx.data+json"}
    res_x = fetch_json(API.format(ind=EXPORTS), {"lastNObservations": 3}, headers=hdr, refresh=refresh, timeout=600)
    res_m = fetch_json(API.format(ind=IMPORTS), {"lastNObservations": 3}, headers=hdr, refresh=refresh, timeout=600)
    names = {}
    try:
        cl = fetch_json(CODELIST, headers={"Accept": "application/json"}, refresh=refresh).data
        names = {RECODE.get(c["id"], c["id"]): c.get("name") for c in cl["data"]["codelists"][0]["codes"]}
    except Exception:  # names are cosmetic (non-UN partners); the app falls back to its own names
        pass
    xg, mg = parse(res_x.data), parse(res_m.data)
    partners = sorted({p for (_, p, _) in list(xg) + list(mg) if is_country_partner(p)})
    countries = {}
    for iso in universe:
        t = partner_table(iso, xg, mg, partners)
        if t:
            countries[iso] = t
    as_of = min(res_x.fetched_at, res_m.fetched_at)[:10]
    return {"source": SOURCE, "source_url": PAGE, "api_url": API.format(ind=f"{EXPORTS}+{IMPORTS}"), "license": LICENSE,
            "as_of": as_of, "dataset": "IMF.STA:IMTS", "partner_names": {p: names.get(p) for p in partners if names.get(p)},
            "countries": countries, "built": date.today().isoformat()}


def shipped(full: dict, top_n: int = TOP_N) -> dict:
    """The static snapshot: top 10 partners in full, plus each partner's share of total goods trade
    (exports + imports) for the map fill, rounded to 0.01 percentage points."""
    out = {k: full[k] for k in ("source", "source_url", "api_url", "license", "as_of", "dataset")}
    out["note"] = ("Shares are of the reporter's goods exports / imports to and from the World as published in IMTS; partner sums "
                   "need not equal 100% (unallocated trade, confidentiality). 'mirror' = the partner's reported figure was used "
                   "because the reporter's own was missing; a mirror figure larger than the reporter's World total is dropped. Hub economies (e.g. the Netherlands, Singapore, Hong Kong SAR, the UAE) "
                   "record large re-exports, so their partner shares mix domestic and re-exported goods.")
    out["countries"] = {}
    for iso, t in full["countries"].items():
        out["countries"][iso] = {
            "year": t["year"], "partner_sum_exp_pct": t["partner_sum_exp_pct"], "partner_sum_imp_pct": t["partner_sum_imp_pct"],
            "mirror_dropped": t["mirror_dropped"],
            "top": [{k: r[k] for k in ("iso3", "rank", "trade_share", "exp_share", "imp_share", "exp_rank", "imp_rank",
                                         "exp_basis", "imp_basis", "estimated")} for r in t["rows"][:top_n]],
            "shares": {r["iso3"]: round(r["trade_share"], 2) for r in t["rows"] if r["trade_share"] and r["trade_share"] >= 0.01},
        }
    out["partner_names"] = full["partner_names"]
    return out
