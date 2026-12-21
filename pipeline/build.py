"""Run the full data pipeline: fetch -> transform -> write JSON for the web app.

Usage (from the repo root):  python -m pipeline.build [--refresh]
Output goes to web/public/data/:
  countries.json       one record per UN member: values, provenance, history, scores, context
  meta.json            indicator definitions, weights, sources, join report, run date
  countries.geojson    Natural Earth 110m polygons with a resolved iso3 property
  small_states.json    UN members too small for 110m, as label points
"""

from __future__ import annotations

import argparse
import json
import math
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional

import pandas as pd

from pipeline import config
from pipeline.countries import former_names, load_un_members, un_members_meta
from pipeline.fetch.admin1 import build_admin1
from pipeline.fetch.alliances import fetch_alliances
from pipeline.fetch.density import fetch_density
from pipeline.fetch.energy import GPPD_PAGE, GPPD_SOURCE, OWID_PAGE, OWID_SOURCE, energy_mix, fetch_energy_sites
from pipeline.fetch.disputed import SOURCE as DISPUTED_SOURCE, PAGE as DISPUTED_PAGE, fetch_disputed
from pipeline.fetch.facts import fetch_facts
from pipeline.fetch.migration import LICENSE as DESA_LICENSE, PAGE as DESA_PAGE, SOURCE as DESA_SOURCE, fetch_migration
from pipeline.fetch.government import fetch_leaders
from pipeline.fetch.imf import fetch_weo
from pipeline.fetch.naturalearth import fetch_geometry
from pipeline.fetch.regime import fetch_regimes
from pipeline.fetch.sanctions import fetch_sanctions
from pipeline.fetch.trade import fetch_trade_disputes
from pipeline.fetch.ucdp import SOURCE as UCDP_SOURCE, SOURCE_URL as UCDP_URL, download as ucdp_download, interstate_dyads, load_events, summarize
from pipeline.fetch.un_members import norm_name
from pipeline.fetch.wgi import fetch_wgi
from pipeline.fetch.comtrade import LICENSE as COMTRADE_LICENSE, fetch_partner_concentration
from pipeline.fetch.exports import SOURCE as EXPORTS_SOURCE, PAGE as EXPORTS_PAGE, load_cached as load_exports
from pipeline.fetch.unctad import LICENSE as UNCTAD_LICENSE, fetch_export_concentration
from pipeline.fetch.migration import M49_URL, parse_m49
from pipeline.http import fetch_text as _fetch_text
from pipeline.transform.neighbors import land_neighbours, neighbour_fatalities
from pipeline.fetch.worldbank import fetch_indicator
from pipeline.http import fetch_json as _fetch_json
from pipeline.transform.conflict import conflict_records, yearly_fatalities
from pipeline.transform.indicators import latest_records, volatility_records
from pipeline.fetch.hdr import LICENSE as HDR_LICENSE, fetch_hdi
from pipeline.fetch.imts import fetch_trade_partners, shipped as trade_snapshot
from pipeline.transform.score import compute

_M49: Dict[int, str] = {}


def m49_table() -> Dict[int, str]:
    if not _M49:
        _M49.update(parse_m49(_fetch_text(M49_URL).data))
    return _M49


LICENSES = {
    config.WB_SOURCE: "CC BY 4.0",
    config.WGI_SOURCE: "CC BY 4.0",
    config.IMF_SOURCE: "IMF copyright; free reuse with attribution (imf.org/external/terms.htm)",
}


def clean(obj: Any) -> Any:
    """JSON-safe: NaN/inf -> None, numpy scalars -> Python."""
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if hasattr(obj, "item") and not isinstance(obj, (str, bytes)):
        obj = obj.item()
    if isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
        return None
    return obj


def fetch_series(ind: dict, refresh: bool, universe: List[str] = ()) -> dict:
    if ind["source"] == "unctad":
        return fetch_export_concentration(m49_table(), refresh=refresh)
    if ind["source"] == "comtrade":
        return fetch_partner_concentration(universe, m49_table())
    if ind["source"] == "worldbank":
        return fetch_indicator(ind["code"], refresh=refresh)
    if ind["source"] == "wgi":
        return fetch_wgi(ind["code"], refresh=refresh)
    if ind["source"] == "imf":
        return fetch_weo(ind["code"], refresh=refresh)
    if ind["source"] == "undp":
        return fetch_hdi(refresh=refresh)
    raise ValueError(f"unknown source {ind['source']}")


def gather_indicators(universe: List[str], run_year: int, refresh: bool = False):
    """Return ({indicator_id: {iso3: record}}, [series metadata for the sources list])."""
    records: Dict[str, Dict[str, dict]] = {}
    sources: List[dict] = []
    for ind in config.SCORED_INDICATORS + config.CONTEXT_INDICATORS:
        if ind["source"] == "derived":
            continue  # conflict pillar: computed by gather_conflict
        if ind["source"] == "derived_volatility":  # Stage 2.1: from the GDP growth history already fetched
            g = records["gdp_growth"]
            records[ind["id"]] = volatility_records(g, config.HISTORY_END, run_year, ind["code"])
            src = next(s for s in sources if s["indicator"] == "gdp_growth" and s["role"] == "primary")
            sources.append(dict(src, indicator=ind["id"], code=ind["code"],
                                source=f"Derived from {src['source']} (real GDP growth), sample std. dev. over 10 years"))
            continue
        primary = fetch_series(ind, refresh, universe)
        fallback = fetch_weo(ind["fallback"], refresh=refresh) if ind.get("fallback") else None
        records[ind["id"]] = latest_records(primary, universe, run_year, fallback=fallback)
        if ind.get("history") is False:  # e.g. SIPRI fair use: ship only the latest value
            for rec in records[ind["id"]].values():
                rec["history"] = []
        if ind["source"] == "comtrade":  # name the top partner (ISO3 or Comtrade partner code)
            partner = {(r["iso3"], r["year"]): r["partner"] for r in primary["rows"]}
            for iso, rec in records[ind["id"]].items():
                rec["detail"] = [partner.get((iso, rec["year"]), "?")]
        if ind["source"] == "wgi":  # attach the published standard error of the same year
            se = fetch_wgi(ind["code"].replace(".EST", ".SE"), refresh=refresh)
            attach_wgi_se(records[ind["id"]], se)
        for s in filter(None, [primary, fallback]):
            sources.append({"indicator": ind["id"], "code": s["code"], "source": s["source"],
                            "source_url": s["source_url"], "api_url": s["api_url"],
                            "as_of": s["as_of"],
                            "license": ind.get("license") or LICENSES.get(s["source"]) or (UNCTAD_LICENSE if ind["source"] == "unctad" else COMTRADE_LICENSE if ind["source"] == "comtrade" else HDR_LICENSE if ind["source"] == "undp" else None),
                            "role": "fallback" if s is fallback else "primary"})
    return records, sources


def attach_wgi_se(records: Dict[str, dict], se_series: dict) -> None:
    """Add 'se' (WGI standard error) to each record whose year has a published SE; else None."""
    se = {(r["iso3"], r["year"]): r["value"] for r in se_series["rows"]}
    for iso, rec in records.items():
        rec["se"] = se.get((iso, rec["year"]))


def fetch_regions(universe: List[str]) -> Dict[str, dict]:
    """World Bank region of each UN member (used for regional medians in the panel)."""
    res = _fetch_json(config.WB_COUNTRY_API, {"format": "json", "per_page": 400})
    out = {}
    for c in res.data[1]:
        if c["id"] in universe and c["region"]["id"] not in ("", "NA"):
            out[c["id"]] = {"id": c["region"]["id"], "name": c["region"]["value"].strip(),
                            "source": config.WB_REGION_SOURCE, "source_url": config.WB_REGION_URL,
                            "as_of": res.fetched_at[:10]}
    return out


def gather_conflict(un: Dict[str, str], run_year: int) -> dict:
    """Alliances, sanctions, trade disputes, UCDP -> conflict records + files for the web app."""
    import zipfile
    universe = sorted(un)
    wb = _fetch_json("https://api.worldbank.org/v2/country", {"format": "json", "per_page": 400}).data[1]
    a2map = {c["iso2Code"]: c["id"] for c in wb if c.get("iso2Code")}
    names = {norm_name(n): i for i, n in un.items()}
    names.update({norm_name(c["name"]): c["id"] for c in wb if c["id"] in un})

    print("  alliances ...")
    alliances = fetch_alliances(un)
    bloc_members = {b["id"]: [m["iso3"] for m in b["members"]] for b in alliances["blocs"]}

    print("  sanctions + trade disputes ...")
    sanc = fetch_sanctions(a2map)
    trade = fetch_trade_disputes()
    relations = sanc["relations"] + trade["relations"]

    print("  UCDP GED ...")
    zpath = ucdp_download()
    with zipfile.ZipFile(zpath) as z:
        y, m, d = z.infolist()[0].date_time[:3]
    ucdp_as_of = f"{y:04d}-{m:02d}-{d:02d}"
    events = load_events(zpath)
    summary = summarize(events, names, universe)
    if summary["unmatched_countries"]:
        raise ValueError(f"UCDP countries with no ISO3: {summary['unmatched_countries']}")
    history = yearly_fatalities(events, names, universe, config.HISTORY_START, summary["year"])
    wars, wars_unmatched = interstate_dyads(events, names, summary["year"], ucdp_as_of)
    if wars_unmatched:
        raise ValueError(f"UCDP interstate sides with no ISO3: {wars_unmatched}")

    from pipeline.countries import resolve_natural_earth_iso3
    from pipeline.fetch.naturalearth import NE_50M
    nb = land_neighbours(_fetch_json(NE_50M).data["features"], resolve_natural_earth_iso3)
    fat = {iso: float(summary["per_country"][iso]["fatalities"]) for iso in universe}
    spill = neighbour_fatalities(nb, fat, universe)
    records = conflict_records(universe, summary, history, ucdp_as_of, relations, bloc_members, run_year,
                               sanctions_as_of=sanc["sources"][0]["as_of"], trade_as_of=trade["sources"][0]["as_of"],
                               neighbours=spill, borders_source="Natural Earth 1:50m land borders")
    conflict_ctx = {iso: {**v, "source": UCDP_SOURCE, "source_url": UCDP_URL, "as_of": ucdp_as_of}
                    for iso, v in summary["per_country"].items()}
    eu = next((b for b in alliances["blocs"] if b["id"] == "EU"), None)
    relations_file = {
        "generated_at": date.today().isoformat(),
        "blocs": {
            **({"EU": {"name": "European Union", "members": bloc_members["EU"], "source_url": eu["source_url"],
                       "as_of": eu["as_of"]}} if eu else {}),
            "UN": {"name": "UN Security Council", "members": [], "source_url": "https://www.un.org/securitycouncil/sanctions/information",
                   "as_of": sanc["sources"][0]["as_of"]},
        },
        "relations": relations + wars,
        "excluded": sanc["excluded"],
        "unclassified": sanc["unclassified"],
        "sources": sanc["sources"] + trade["sources"],
        "notes": [
            "A sanctions relation means 'regime of SENDER concerning COUNTRY' as assigned by the sender's own list.",
            "Regimes whose own title shows the country is the injured party are excluded (see 'excluded').",
            "Trade disputes: WTO cases with consultations requested since 2018; 'from' = complainant, 'to' = respondent.",
            "Armed conflict: UCDP state-based conflicts in the latest year where both sides are governments (interstate), as coded by UCDP; 'from' = side A, 'to' = side B, no direction implied.",
        ],
    }
    conflict_file = {"source": UCDP_SOURCE, "source_url": UCDP_URL, "as_of": ucdp_as_of,
                     "year": summary["year"], "cells": summary["cells"]}
    extra_sources = [
        {"indicator": "conflict_fatalities", "source": UCDP_SOURCE, "source_url": UCDP_URL, "as_of": ucdp_as_of,
         "license": "CC BY 4.0", "role": "primary"},
        {"indicator": "neighbor_fatalities", "source": f"{UCDP_SOURCE} × Natural Earth 1:50m land borders",
         "source_url": UCDP_URL, "as_of": ucdp_as_of, "license": "CC BY 4.0; Natural Earth public domain", "role": "primary"},
        *[{"indicator": "sanctions / embargoes" if "WTO" not in s["name"] else "trade_disputes",
           "source": s["name"], "source_url": s["url"], "as_of": s["as_of"], "license": s["license"],
           "role": "primary"} for s in relations_file["sources"]],
        {"indicator": "alliances", "source": "Official member lists (+ Wikidata cross-check)",
         "source_url": "https://www.wikidata.org/wiki/Property:P463", "as_of": alliances["generated_at"],
         "license": "Official sites' terms; Wikidata CC0", "role": "context"},
    ]
    return {"records": records, "conflict_ctx": conflict_ctx, "neighbours": {i: sorted(v) for i, v in nb.items() if i in un}, "relations_file": relations_file,
            "conflict_file": conflict_file, "alliances": alliances, "sources": extra_sources}


def assemble(un: Dict[str, str], records: Dict[str, Dict[str, dict]], scored: pd.DataFrame,
             regimes: Dict[str, dict],
             extra_context: Optional[Dict[str, Dict[str, Any]]] = None) -> List[dict]:
    scored_ids = [i["id"] for i in config.SCORED_INDICATORS]
    context_ids = [i["id"] for i in config.CONTEXT_INDICATORS]
    out = []
    for iso in sorted(un):
        row = scored.loc[iso]
        indicators, history = {}, {}
        for ind_id in scored_ids + context_ids:
            rec = records.get(ind_id, {}).get(iso)
            if rec is None:
                indicators[ind_id] = None  # explicit missing
                continue
            indicators[ind_id] = {k: v for k, v in rec.items() if k != "history"}
            if ind_id in scored_ids:
                indicators[ind_id]["score"] = row.get(f"{ind_id}_score")
            history[ind_id] = rec["history"]
        country = {
            "iso3": iso,
            "name": un[iso],
            **({"former_name": former_names()[iso]} if iso in former_names() else {}),
            "indicators": indicators,
            "history": history,
            "pillars": {p: row.get(f"pillar_{p}") for p in config.PILLARS},
            "pillars_raw": {p: row.get(f"pillar_raw_{p}") for p in config.PILLARS},
            "subscores": {k: row.get(f"sub_{k}") for k in config.SUBSCORES},
            "n_pillars": int(row.get("n_pillars")),
            "overall": row.get("overall"),
            "coverage": row.get("coverage"),
            "insufficient": bool(row.get("insufficient")),
            "rank": row.get("rank"),
            "regime": regimes.get(iso),
        }
        for key, per_country in (extra_context or {}).items():
            country[key] = per_country.get(iso)
        out.append(country)
    return out


def write_json(path: Path, obj: Any, indent: Optional[int] = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(clean(obj), ensure_ascii=False, indent=indent,
                      separators=None if indent else (",", ":"))
    path.write_text(text + "\n", encoding="utf-8")


def build(output_dir: Path = config.OUTPUT_DIR, refresh: bool = False) -> dict:
    today = date.today()
    run_year = today.year
    un = load_un_members()
    universe = sorted(un)

    print("Fetching macro + governance indicators ...")
    records, sources = gather_indicators(universe, run_year, refresh)

    print("Fetching conflict, sanctions, trade disputes, alliances ...")
    conflict = gather_conflict(un, run_year)
    records.update(conflict["records"])
    sources += conflict["sources"]

    scored_ids = [i["id"] for i in config.SCORED_INDICATORS]
    values = pd.DataFrame(
        {ind: {iso: r["value"] for iso, r in records[ind].items()} for ind in scored_ids},
        index=universe, columns=scored_ids, dtype=float)

    print("Scoring ...")
    scored = compute(values, config.SCORED_INDICATORS, config.PILLARS, config.DEFAULT_WEIGHTS)

    print("Fetching context (regime type) ...")
    regimes = fetch_regimes()

    print("Fetching geometry ...")
    geo, points, join_report, geo_prov = fetch_geometry(un)

    print("Building sub-national regions (admin-1, cities, density) ...")
    admin1 = build_admin1(un, output_dir / "admin1", fetch_density(today.isoformat()), today.isoformat())

    print("Fetching leaders (Wikidata) ...")
    leaders = fetch_leaders(universe)
    regions = fetch_regions(universe)
    print("Fetching key facts (Wikidata) and migration (UN DESA) ...")
    facts = fetch_facts(universe)
    migration = fetch_migration(universe)
    exports = load_exports()
    print("Trade partners (IMF IMTS) ...")
    trade = trade_snapshot(fetch_trade_partners(universe))
    print("Energy mix (OWID) and power plants (WRI GPPD) ...")
    energy = energy_mix(universe)
    from pipeline.fetch.naturalearth import NE_50M
    fetch_energy_sites(un, _fetch_json(NE_50M).data, output_dir / "energy_sites", today.isoformat())  # filled by `python -m pipeline.fetch.exports` (slow, rate-limited; run separately)
    countries = assemble(un, records, scored, regimes,
                         extra_context={"conflict": conflict["conflict_ctx"], "leaders": leaders,
                                        "neighbours": conflict["neighbours"],
                                        "region": regions, "facts": facts, "migration": migration,
                                        "exports": exports, "energy": energy})

    any_regime = next(iter(regimes.values()), {})
    meta = {
        "generated_at": today.isoformat(),
        "run_year": run_year,
        "history_window": [config.HISTORY_START, config.HISTORY_END],
        "latest_window_start": config.LATEST_START,
        "stale_after_years": config.STALE_AFTER_YEARS,
        "coverage_threshold": config.COVERAGE_THRESHOLD,
        "inflation_target": config.INFLATION_TARGET,
        "pillars": config.PILLARS,
        "pillar_labels": config.PILLAR_LABELS,
        "subscores": config.SUBSCORES,
        "min_pillars": config.MIN_PILLARS,
        "spillover_cap": config.SPILLOVER_CAP,
        "default_weights": config.DEFAULT_WEIGHTS,
        "scored_indicators": config.SCORED_INDICATORS,
        "context_indicators": config.CONTEXT_INDICATORS,
        "sources": sources + [
            {"indicator": "regime", "source": any_regime.get("source"),
             "source_url": any_regime.get("source_url"), "as_of": any_regime.get("as_of"),
             "license": "V-Dem CC BY-SA 4.0; OWID processing CC BY 4.0", "role": "context"},
            {"indicator": "geometry", **geo_prov, "license": "Public domain", "role": "map"},
            {"indicator": "leaders", "source": "Wikidata (head of state P35, head of government P6)",
             "source_url": "https://www.wikidata.org/wiki/Property:P35", "as_of": today.isoformat(), "license": "CC0",
             "role": "context"},
            {"indicator": "capital, official languages, currency", "source": "Wikidata (P36, P37, P38)",
             "source_url": "https://www.wikidata.org/", "as_of": today.isoformat(), "license": "CC0", "role": "context"},
            {"indicator": "migration (emigrants / immigrants)", "source": DESA_SOURCE, "source_url": DESA_PAGE,
             "as_of": next(iter(migration.values()))["as_of"], "license": DESA_LICENSE, "role": "context"},
            {"indicator": "energy mix", "source": OWID_SOURCE, "source_url": OWID_PAGE, "as_of": today.isoformat(),
             "license": "CC BY 4.0 (OWID); underlying Energy Institute / Ember data credited", "role": "context"},
            {"indicator": "energy sites", "source": GPPD_SOURCE, "source_url": GPPD_PAGE, "as_of": "2021-06-02",
             "license": "CC BY 4.0", "role": "map"},
            {"indicator": "disputed areas", "source": DISPUTED_SOURCE, "source_url": DISPUTED_PAGE,
             "as_of": today.isoformat(), "license": "Public domain", "role": "map"},
            {"indicator": "main exports", "source": EXPORTS_SOURCE, "source_url": EXPORTS_PAGE,
             "as_of": today.isoformat(), "license": "UN Comtrade terms of use (free public data, attribution)", "role": "context"},
            {"indicator": "trade partners", "source": trade["source"], "source_url": trade["source_url"], "api_url": trade["api_url"],
             "as_of": trade["as_of"], "license": trade["license"], "role": "context"},
            {"indicator": "treaties", "source": "Treaty texts (see data/curated/treaties.json)",
             "source_url": "https://avalon.law.yale.edu/subject_menus/20th.asp", "as_of": "2026-12-08",
             "license": "Public-domain treaty texts", "role": "context"},
            {"indicator": "admin1 regions + cities", "source": admin1["source"], "source_url": admin1["source_url"],
             "as_of": admin1["as_of"], "license": "Public domain", "role": "map"},
            {"indicator": "regional population density (USA)", "source": "US Census Bureau, 2020 Census",
             "source_url": "https://www.census.gov/data/tables/2020/dec/2020-apportionment-data.html",
             "as_of": admin1["as_of"], "license": "US government work (public domain)", "role": "map"},
            {"indicator": "regional population density (CAN)", "source": "Statistics Canada, Table 98-10-0001-01",
             "source_url": "https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810000101",
             "as_of": admin1["as_of"], "license": "Statistics Canada Open Licence", "role": "map"},
            {"indicator": "universe", "source": "United Nations member states",
             **{"source_url": un_members_meta()["source"], "as_of": un_members_meta()["as_of"]},
             "license": "UN website terms of use", "role": "universe"},
        ],
        "universe": un_members_meta(),
        "join_report": join_report,
        "alliances_report": conflict["alliances"]["report"],
        "relations_counts": {
            "relations": len(conflict["relations_file"]["relations"]),
            "excluded_regimes": len(conflict["relations_file"]["excluded"]),
        },
        "counts": {
            "countries": len(countries),
            "scored": int(scored["overall"].notna().sum()),
            "insufficient": int(scored["insufficient"].sum()),
            "stale_values": sum(1 for c in countries for v in c["indicators"].values()
                                if v and v.get("stale")),
            "fallback_values": sum(1 for c in countries for v in c["indicators"].values()
                                   if v and v.get("fallback")),
        },
    }

    write_json(output_dir / "countries.json", {"generated_at": today.isoformat(),
                                               "countries": countries})
    write_json(output_dir / "meta.json", meta, indent=1)
    # thin-data countries: provisional score (shown with a "Thin data" badge; no official score, rank or pool changes)
    from pipeline.transform.provisional import patch as provisional_patch
    provisional_patch(output_dir / "countries.json")
    write_json(output_dir / "countries.geojson", geo)
    write_json(output_dir / "small_states.json", {"source": geo_prov, "points": points})
    write_json(output_dir / "relations.json", conflict["relations_file"])
    write_json(output_dir / "conflict_events.json", conflict["conflict_file"])
    write_json(output_dir / "disputed.json", fetch_disputed())
    write_json(output_dir / "trade_partners.json", trade)
    treaties = json.loads((config.CURATED_DIR / "treaties.json").read_text(encoding="utf-8"))
    write_json(output_dir / "treaties.json", {"treaties": treaties["treaties"], "not_added": treaties["not_added"]})
    write_json(output_dir / "alliances.json", {"generated_at": conflict["alliances"]["generated_at"],
                                               "blocs": conflict["alliances"]["blocs"],
                                               "report": conflict["alliances"]["report"]})
    print(f"Wrote {len(countries)} countries to {output_dir} :: {meta['counts']}")
    # Currencies panel (information only, separate file; nothing here touches the score)
    from pipeline import fx
    if output_dir == config.OUTPUT_DIR:
        fx.main()
        # Replays (information only, separate file; observed data, no model)
        from pipeline import replays
        replays.main()
        # Contagion exposure matrices (information only; needs the BACI zip, like the networks)
        from pipeline import contagion
        if contagion.BACI_ZIP.exists():
            contagion.main()
    return meta


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--refresh", action="store_true", help="ignore the HTTP cache")
    args = ap.parse_args()
    build(refresh=args.refresh)


if __name__ == "__main__":
    main()
