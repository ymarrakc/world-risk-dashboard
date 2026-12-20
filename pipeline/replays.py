"""Replays: real past disruptions, observed data next to the app's what-if estimate. Information only: never part of the
risk score, the pillars, the weights, the ranks or the Disruption math. Nothing here is a forecast.

Reads  data/curated/replays.json      (events: dates, one-sentence summaries, cited sources, the matching ?scn= scenario)
Writes web/public/data/replays/replays.json   (loaded by the app only when the Replays list is opened or ?replay= is set)

Observed data (free, no key):
  - IMF PortWatch Daily_Chokepoints_Data: daily transits (n_total) and capacity (deadweight tonnes) per chokepoint,
    from window_before_days before the start to window_after_days after the end (or to the latest PortWatch day).
    Missing days stay missing (null), never zero.
  - Eurostat nrg_ti_gasm: monthly natural gas imports (SIEC G3000, which includes LNG) in million m3, EU27 and each
    member, partner Russia, partner TOTAL and the 27 member partners. "Extra-EU imports" = TOTAL minus imports from
    the other EU members (the EU27 TOTAL partner counts intra-EU flows).

Descriptive figures (the only new numbers; METHODOLOGY "Replays: observed data, not a forecast") are defined once,
in `baseline`, `event_average`, `change_pct` and `russia_share`.

Run: python -m pipeline.replays
"""
from __future__ import annotations

import json
import math
from datetime import date, datetime, timedelta, timezone
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

from pipeline import config
from pipeline.chokepoints import ARC, CHOKEPOINTS, PW
from pipeline.http import fetch_json

CURATED = config.CURATED_DIR / "replays.json"
OUT = config.OUTPUT_DIR / "replays" / "replays.json"
DAILY = f"{ARC}/Daily_Chokepoints_Data/FeatureServer/0/query"
EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nrg_ti_gasm"
EUROSTAT_PAGE = "https://ec.europa.eu/eurostat/databrowser/view/nrg_ti_gasm/default/table"
EUROSTAT_LICENSE = ("Eurostat copyright notice: reuse \"for commercial or non-commercial purposes is authorised provided the "
                    "source is acknowledged\"; modifications must be stated (https://ec.europa.eu/eurostat/help/copyright-notice)")
PORTNAME = {cid: pn for cid, pn, _ in CHOKEPOINTS}
DISPLAY = {cid: nm for cid, _, nm in CHOKEPOINTS}

# Assumption: 90 days before and 180 days after an event (the curated file can override per replay).
DEFAULT_BEFORE, DEFAULT_AFTER = 90, 180
# For an ongoing event the event average is taken over the latest 90 days (labelled so in the app).
ONGOING_DAYS = 90

# Partners shown separately in the chart (recorded imports; the dataset does not give the country of production)
TRANSIT_REPORTED = ["UA", "BY"]
# Eurostat geo code -> ISO3 for the 27 EU members (Eurostat uses EL for Greece)
EU = {"AT": "AUT", "BE": "BEL", "BG": "BGR", "CY": "CYP", "CZ": "CZE", "DE": "DEU", "DK": "DNK", "EE": "EST", "EL": "GRC",
      "ES": "ESP", "FI": "FIN", "FR": "FRA", "HR": "HRV", "HU": "HUN", "IE": "IRL", "IT": "ITA", "LT": "LTU", "LU": "LUX",
      "LV": "LVA", "MT": "MLT", "NL": "NLD", "PL": "POL", "PT": "PRT", "RO": "ROU", "SE": "SWE", "SI": "SVN", "SK": "SVK"}


# ---------------------------------------------------------------------------------------------------------
# descriptive figures (pure; the tests check them on fixtures)
# ---------------------------------------------------------------------------------------------------------
def _mean(values: Iterable[Optional[float]]) -> Optional[float]:
    v = [x for x in values if x is not None and not (isinstance(x, float) and math.isnan(x))]
    return sum(v) / len(v) if v else None


def window_values(dates: Sequence[str], values: Sequence[Optional[float]], start: str, end: str) -> List[Optional[float]]:
    """Values with start <= date <= end (ISO strings compare in date order). Missing days are None."""
    return [v for d, v in zip(dates, values) if start <= d <= end]


def baseline(dates: Sequence[str], values: Sequence[Optional[float]], event_start: str, days: int = 90) -> dict:
    """Mean daily value over the `days` days before the event start; missing days are excluded, not counted as zero."""
    s = date.fromisoformat(event_start)
    lo, hi = (s - timedelta(days=days)).isoformat(), (s - timedelta(days=1)).isoformat()
    w = window_values(dates, values, lo, hi)
    return {"from": lo, "to": hi, "mean": _mean(w), "days_with_data": sum(1 for x in w if x is not None), "days": days}


def event_average(dates: Sequence[str], values: Sequence[Optional[float]], event_start: str, event_end: Optional[str]) -> dict:
    """Mean daily value from start to end; for an ongoing event (end None) over the latest ONGOING_DAYS days of data."""
    if event_end:
        lo, hi, label = event_start, event_end, "event period"
    else:
        last = max((d for d, v in zip(dates, values) if v is not None), default=None)
        if last is None:
            return {"from": None, "to": None, "mean": None, "days_with_data": 0, "label": "ongoing: latest 90 days"}
        hi = last
        lo = max(event_start, (date.fromisoformat(last) - timedelta(days=ONGOING_DAYS - 1)).isoformat())
        label = "ongoing: latest 90 days"
    w = window_values(dates, values, lo, hi)
    return {"from": lo, "to": hi, "mean": _mean(w), "days_with_data": sum(1 for x in w if x is not None), "label": label}


def change_pct(event_mean: Optional[float], base_mean: Optional[float]) -> Optional[float]:
    """(event average - baseline) / baseline x 100. Describes the traffic seen, not its cause."""
    if event_mean is None or base_mean is None or base_mean <= 0:
        return None
    return (event_mean - base_mean) / base_mean * 100


def russia_share(russia: Optional[float], extra_eu: Optional[float]) -> Optional[float]:
    """Russia's share of extra-EU natural gas imports, in %. None when either value is missing or the total is not positive."""
    if russia is None or extra_eu is None or extra_eu <= 0 or russia < 0:
        return None
    return russia / extra_eu * 100


def shipping_figures(obs: dict, start: str, end: Optional[str], before_days: int = 90) -> Dict[str, dict]:
    """Baseline, event average and change for each chokepoint series (transits per day)."""
    out = {}
    for cid, s in obs["series"].items():
        b = baseline(obs["dates"], s["n_total"], start, before_days)
        e = event_average(obs["dates"], s["n_total"], start, end)
        ch = change_pct(e["mean"], b["mean"])
        out[cid] = {"baseline": {**b, "mean": None if b["mean"] is None else round(b["mean"], 3)},
                    "event": {**e, "mean": None if e["mean"] is None else round(e["mean"], 3)},
                    "change_pct": None if ch is None else round(ch, 2)}
    return out


def gas_figures(gas: dict) -> dict:
    """Russia's share of extra-EU imports for each month of 2021, 2022 and 2023 (EU27), the same month compared across years.
    (A per-member map was cut: member data record the country the gas arrived from, e.g. Italy from Austria, not Russia.)"""
    by = {r["month"]: r for r in gas["eu27"]}
    same_month = []
    for mm in range(1, 13):
        row = {"month": f"{mm:02d}"}
        for y in (2021, 2022, 2023):
            r = by.get(f"{y}-{mm:02d}")
            sh = russia_share(r["russia"], r["extra_eu"]) if r else None
            row[str(y)] = None if sh is None or sh > 100 else round(sh, 2)
        same_month.append(row)
    return {"same_month": same_month}


# ---------------------------------------------------------------------------------------------------------
# IMF PortWatch daily
# ---------------------------------------------------------------------------------------------------------
def daily_range(start: str, end: str) -> List[str]:
    a, b = date.fromisoformat(start), date.fromisoformat(end)
    return [(a + timedelta(days=i)).isoformat() for i in range((b - a).days + 1)]


def fetch_daily(cid: str, start: str, end: str, refresh: bool = False) -> Tuple[Dict[str, dict], str, str]:
    """{date: {n_total, capacity}} for one chokepoint, paged (resultOffset) so no rows are cut off."""
    rows: Dict[str, dict] = {}
    offset, url, fetched = 0, DAILY, ""
    while True:
        res = fetch_json(DAILY, {"where": f"portname='{PORTNAME[cid]}' AND date >= DATE '{start}' AND date <= DATE '{end}'",
                                 "outFields": "date,n_total,capacity", "orderByFields": "date", "returnGeometry": "false",
                                 "resultOffset": offset, "resultRecordCount": 2000, "f": "json"}, refresh=refresh)
        if "features" not in res.data:
            raise RuntimeError(f"PortWatch response format changed (no features) for {cid}; stopping")
        feats = res.data["features"]
        url, fetched = (res.url if offset == 0 else url), res.fetched_at
        for f in feats:
            a = f["attributes"]
            d = a["date"][:10] if isinstance(a["date"], str) else datetime.fromtimestamp(a["date"] / 1000, timezone.utc).date().isoformat()
            rows[d] = {"n_total": a["n_total"], "capacity": a["capacity"]}
        if len(feats) < 2000 and not res.data.get("exceededTransferLimit"):
            break
        offset += len(feats)
    return rows, url, fetched


def latest_portwatch_day(refresh: bool = False) -> str:
    res = fetch_json(DAILY, {"where": "1=1", "outStatistics": json.dumps(
        [{"statisticType": "max", "onStatisticField": "date", "outStatisticFieldName": "mx"}]), "f": "json"}, refresh=refresh)
    mx = res.data["features"][0]["attributes"]["mx"]
    return mx[:10] if isinstance(mx, str) else datetime.fromtimestamp(mx / 1000, timezone.utc).date().isoformat()


def shipping_series(r: dict, latest: str, refresh: bool = False) -> dict:
    before = r.get("window_before_days") or DEFAULT_BEFORE
    after = r.get("window_after_days") or DEFAULT_AFTER
    lo = (date.fromisoformat(r["start"]) - timedelta(days=before)).isoformat()
    hi = latest if r["end"] is None else min(latest, (date.fromisoformat(r["end"]) + timedelta(days=after)).isoformat())
    dates = daily_range(lo, hi)
    series, api = {}, None
    for cid in r["observed"]["chokepoints"]:
        rows, url, fetched = fetch_daily(cid, lo, hi, refresh)
        api = api or url
        n = [rows[d]["n_total"] if d in rows and rows[d]["n_total"] is not None else None for d in dates]
        cap = [rows[d]["capacity"] if d in rows and rows[d]["capacity"] is not None else None for d in dates]
        series[cid] = {"name": DISPLAY[cid], "portname": PORTNAME[cid], "n_total": n, "capacity_dwt": cap,
                       "gaps": [d for d, v in zip(dates, n) if v is None], "fetched_at": fetched}
    return {"kind": "portwatch", "from": lo, "to": hi, "dates": dates, "series": series,
            "source": PW["source"], "source_url": PW["source_url"], "license": PW["license"], "api_url": DAILY,
            "dataset": "Daily_Chokepoints_Data", "unit": "vessel transits per day (n_total); capacity in deadweight tonnes",
            "window_before_days": before, "window_after_days": after}


# ---------------------------------------------------------------------------------------------------------
# Eurostat nrg_ti_gasm
# ---------------------------------------------------------------------------------------------------------
def parse_jsonstat(doc: dict) -> Dict[Tuple[str, ...], float]:
    """JSON-stat 2.0 (Eurostat) -> {(code per dimension, in doc['id'] order): value}. Missing cells are simply absent."""
    ids, size = doc["id"], doc["size"]
    cats = []
    for dim in ids:
        idx = doc["dimension"][dim]["category"]["index"]
        inv = {v: k for k, v in idx.items()} if isinstance(idx, dict) else dict(enumerate(idx))
        cats.append(inv)
    out = {}
    for k, v in doc["value"].items():
        if v is None:
            continue
        i, key = int(k), []
        for n in reversed(size):
            key.append(i % n)
            i //= n
        key.reverse()
        out[tuple(cats[d][key[d]] for d in range(len(ids)))] = float(v)
    return out


def months(a: str, b: str) -> List[str]:
    y, m = int(a[:4]), int(a[5:7])
    out = []
    while f"{y:04d}-{m:02d}" <= b:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def gas_tables(cells: Dict[Tuple[str, ...], float], ids: List[str], geos: List[str], ms: List[str]) -> dict:
    """For each geo and month: imports from Russia, TOTAL, intra-EU (sum over the other members) and extra-EU."""
    gi, pi, ti = ids.index("geo"), ids.index("partner"), ids.index("time")
    get = {}
    for key, v in cells.items():
        get[(key[gi], key[pi], key[ti])] = v
    out = {}
    for g in geos:
        rows = []
        for m in ms:
            ru, tot = get.get((g, "RU", m)), get.get((g, "TOTAL", m))
            uaby_vals = [get.get((g, p, m)) for p in TRANSIT_REPORTED]
            uaby = None if all(x is None for x in uaby_vals) else sum(x for x in uaby_vals if x is not None)
            partners = [p for p in EU if p != g] if g in EU else list(EU)
            intra_vals = [get.get((g, p, m)) for p in partners]
            # a partner with no published value contributes nothing; we record how many were missing
            intra = sum(x for x in intra_vals if x is not None)
            extra = None if tot is None else tot - intra
            rows.append({"month": m, "russia": ru, "ukraine_belarus": None if uaby is None else round(uaby, 3), "total": tot, "intra_eu": round(intra, 3), "extra_eu": None if extra is None else round(extra, 3),
                         "intra_missing": sum(1 for x in intra_vals if x is None)})
        out[g] = rows
    return out


def fetch_gas(r: dict, refresh: bool = False) -> dict:
    ms = months(r["observed"]["from"], r["observed"]["to"])
    geos = ["EU27_2020"]
    params = {"unit": "MIO_M3", "siec": "G3000", "freq": "M", "geo": geos, "partner": ["RU", "TOTAL"] + TRANSIT_REPORTED + list(EU),
              "sinceTimePeriod": ms[0], "untilTimePeriod": ms[-1]}
    res = fetch_json(EUROSTAT, params, refresh=refresh, timeout=120)
    doc = res.data
    if "value" not in doc or "dimension" not in doc:
        raise RuntimeError("Eurostat response format changed (no JSON-stat value/dimension); stopping")
    cells = parse_jsonstat(doc)
    tables = gas_tables(cells, doc["id"], geos, ms)
    eu = tables.pop("EU27_2020")
    return {"kind": "eurostat_gas", "months": ms, "eu27": eu,
            "partner_note": "Partner = the country each member reports the gas as coming from. Large volumes are recorded from Ukraine and Belarus; this dataset does not say where that gas was produced, so it is shown separately and not added to Russia.",
            "source": "Eurostat, natural gas imports - monthly data (nrg_ti_gasm), SIEC G3000 natural gas (includes LNG)",
            "source_url": EUROSTAT_PAGE, "api_url": res.url, "license": EUROSTAT_LICENSE, "fetched_at": res.fetched_at,
            "eurostat_updated": doc.get("updated"), "unit": "million cubic metres",
            "denominator": "extra-EU imports = imports from all partners (TOTAL) minus imports from the other EU members"}


# ---------------------------------------------------------------------------------------------------------
def load_curated() -> dict:
    return json.loads(CURATED.read_text(encoding="utf-8"))


def build(refresh: bool = False) -> dict:
    cur = load_curated()
    latest = latest_portwatch_day(refresh)
    out = []
    for r in cur["replays"]:
        rec = {k: v for k, v in r.items()}
        if r["observed"]["kind"] == "portwatch":
            rec["observed_data"] = shipping_series(r, latest, refresh)
            rec["figures"] = shipping_figures(rec["observed_data"], r["start"], r["end"], r.get("window_before_days") or DEFAULT_BEFORE)
        else:
            rec["observed_data"] = fetch_gas(r, refresh)
            rec["figures"] = gas_figures(rec["observed_data"])
        out.append(rec)
    return {"informational_only": True, "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "portwatch_latest": latest, "curated_as_of": cur["as_of"], "note": cur["note"], "replays": out}


def main() -> None:
    doc = build()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
    for r in doc["replays"]:
        o = r["observed_data"]
        f = r["figures"]
        if o["kind"] == "portwatch":
            print(f"{r['id']}: {o['from']} to {o['to']}, " + ", ".join(
                f"{c} gaps={len(s['gaps'])} base={f[c]['baseline']['mean']} event={f[c]['event']['mean']} ({f[c]['event']['label']}) change={f[c]['change_pct']}%"
                for c, s in o["series"].items()))
        else:
            dec = f["same_month"][11]
            print(f"{r['id']}: {o['months'][0]} to {o['months'][-1]}; Russia share of extra-EU imports, December: {dec}")
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
