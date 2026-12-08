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
from pipeline.countries import load_un_members, un_members_meta
from pipeline.fetch.imf import fetch_weo
from pipeline.fetch.naturalearth import fetch_geometry
from pipeline.fetch.regime import fetch_regimes
from pipeline.fetch.wgi import fetch_wgi
from pipeline.fetch.wikipedia import fetch_summaries
from pipeline.fetch.worldbank import fetch_indicator
from pipeline.transform.indicators import latest_records
from pipeline.transform.score import compute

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


def fetch_series(ind: dict, refresh: bool) -> dict:
    if ind["source"] == "worldbank":
        return fetch_indicator(ind["code"], refresh=refresh)
    if ind["source"] == "wgi":
        return fetch_wgi(ind["code"], refresh=refresh)
    if ind["source"] == "imf":
        return fetch_weo(ind["code"], refresh=refresh)
    raise ValueError(f"unknown source {ind['source']}")


def gather_indicators(universe: List[str], run_year: int, refresh: bool = False):
    """Return ({indicator_id: {iso3: record}}, [series metadata for the sources list])."""
    records: Dict[str, Dict[str, dict]] = {}
    sources: List[dict] = []
    for ind in config.SCORED_INDICATORS + config.CONTEXT_INDICATORS:
        primary = fetch_series(ind, refresh)
        fallback = fetch_weo(ind["fallback"], refresh=refresh) if ind.get("fallback") else None
        records[ind["id"]] = latest_records(primary, universe, run_year, fallback=fallback)
        for s in filter(None, [primary, fallback]):
            sources.append({"indicator": ind["id"], "code": s["code"], "source": s["source"],
                            "source_url": s["source_url"], "api_url": s["api_url"],
                            "as_of": s["as_of"], "license": LICENSES.get(s["source"]),
                            "role": "fallback" if s is fallback else "primary"})
    return records, sources


def assemble(un: Dict[str, str], records: Dict[str, Dict[str, dict]], scored: pd.DataFrame,
             regimes: Dict[str, dict], wiki: Dict[str, dict],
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
            "indicators": indicators,
            "history": history,
            "pillars": {p: row.get(f"pillar_{p}") for p in config.PILLARS},
            "overall": row.get("overall"),
            "coverage": row.get("coverage"),
            "insufficient": bool(row.get("insufficient")),
            "rank": row.get("rank"),
            "regime": regimes.get(iso),
            "wikipedia": wiki.get(iso),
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

    scored_ids = [i["id"] for i in config.SCORED_INDICATORS]
    values = pd.DataFrame(
        {ind: {iso: r["value"] for iso, r in records[ind].items()} for ind in scored_ids},
        index=universe, columns=scored_ids, dtype=float)

    print("Scoring ...")
    scored = compute(values, config.SCORED_INDICATORS, config.PILLARS, config.DEFAULT_WEIGHTS)

    print("Fetching context (regime type, Wikipedia) ...")
    regimes = fetch_regimes()
    wiki = fetch_summaries(universe)

    print("Fetching geometry ...")
    geo, points, join_report, geo_prov = fetch_geometry(un)

    countries = assemble(un, records, scored, regimes, wiki)

    any_regime = next(iter(regimes.values()), {})
    meta = {
        "generated_at": today.isoformat(),
        "run_year": run_year,
        "history_window": [config.HISTORY_START, config.HISTORY_END],
        "stale_after_years": config.STALE_AFTER_YEARS,
        "coverage_threshold": config.COVERAGE_THRESHOLD,
        "inflation_target": config.INFLATION_TARGET,
        "pillars": config.PILLARS,
        "default_weights": config.DEFAULT_WEIGHTS,
        "scored_indicators": config.SCORED_INDICATORS,
        "context_indicators": config.CONTEXT_INDICATORS,
        "sources": sources + [
            {"indicator": "regime", "source": any_regime.get("source"),
             "source_url": any_regime.get("source_url"), "as_of": any_regime.get("as_of"),
             "license": "V-Dem CC BY-SA 4.0; OWID processing CC BY 4.0", "role": "context"},
            {"indicator": "wikipedia", "source": "Wikipedia REST page summary (titles via Wikidata)",
             "source_url": "https://en.wikipedia.org/api/rest_v1/", "as_of": today.isoformat(),
             "license": "CC BY-SA 4.0 (Wikipedia); CC0 (Wikidata)", "role": "context"},
            {"indicator": "geometry", **geo_prov, "license": "Public domain", "role": "map"},
            {"indicator": "universe", "source": "United Nations member states",
             **{"source_url": un_members_meta()["source"], "as_of": un_members_meta()["as_of"]},
             "license": "UN website terms of use", "role": "universe"},
        ],
        "universe": un_members_meta(),
        "join_report": join_report,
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
    write_json(output_dir / "countries.geojson", geo)
    write_json(output_dir / "small_states.json", {"source": geo_prov, "points": points})
    print(f"Wrote {len(countries)} countries to {output_dir} :: {meta['counts']}")
    return meta


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--refresh", action="store_true", help="ignore the HTTP cache")
    args = ap.parse_args()
    build(refresh=args.refresh)


if __name__ == "__main__":
    main()
