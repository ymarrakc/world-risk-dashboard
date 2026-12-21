"""A4 ranking review: report and options (no change to the shipped score).

Rebuilds the official score from web/public/data/countries.json with pipeline/transform/score.py's own compute() (it
reproduces every official score and rank exactly; checked at run time) and recomputes it under each candidate option.
Writes data/validation/ranking_review.json; docs/ranking-review.md is written from it.

Options (each one rule for all countries, with a named source):
  O1 reserves: not scored for reserve-currency issuers (the currencies named in IMF COFER) and currency-union members
     (euro area, WAEMU, CEMAC, ECCU: their reserves are pooled at the union's central bank). The value is shown, left out
     of the score and of the indicator's percentile pool; coverage is not reduced (not applicable is not missing).
  O2 security not diluted: Geopolitical raw = max(security, average of security and dependency).
  O3 old values: values more than 5 years older than the run year (year < 2021 for 2026) are left out of the score.
  O4 low debt without market access: for countries on the World Bank FY2027 FCV list, the government debt score is
     no better than the median debt score.
  O5 trade openness: removed from the score.

Run: python -m pipeline.validation.ranking_review
"""
from __future__ import annotations

import json
from typing import Callable, Dict, List

import numpy as np
import pandas as pd

from pipeline import config
from pipeline.config import CURATED_DIR, OUTPUT_DIR, REPO_ROOT
from pipeline.transform import score as sc

OUT = REPO_ROOT / "data" / "validation" / "ranking_review.json"
CASES = ["RUS", "FRA", "MAR", "BRA", "TJK", "CHN", "USA", "WSM", "TON", "COM", "NLD", "HTI", "AFG"]
PAIRS = [("RUS", "FRA"), ("RUS", "MAR"), ("RUS", "BRA"), ("TJK", "USA"), ("CHN", "USA"), ("WSM", "NLD"), ("TON", "NLD"), ("COM", "NLD")]
RUN_YEAR = 2026
OLD_CUTOFF_YEARS = 5


def load() -> tuple:
    doc = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    ids = [i["id"] for i in config.SCORED_INDICATORS]
    vals = pd.DataFrame({c["iso3"]: {i: (c["indicators"].get(i) or {}).get("value") for i in ids} for c in doc}).T.astype(float)
    years = pd.DataFrame({c["iso3"]: {i: (c["indicators"].get(i) or {}).get("year") for i in ids} for c in doc}).T
    return doc, vals, years


def lists(doc: List[dict]) -> Dict[str, List[str]]:
    fx = json.loads((OUTPUT_DIR / "fx" / "fx.json").read_text(encoding="utf-8"))
    euro = next(c for c in fx["currencies"] if c["code"] == "EUR")["countries"]
    by_label: Dict[str, List[str]] = {}
    for c in doc:
        for lab in (c.get("facts") or {}).get("currency") or []:
            by_label.setdefault(lab, []).append(c["iso3"])
    waemu, cemac, eccu = by_label.get("West African CFA franc", []), by_label.get("Central African CFA franc", []), by_label.get("Eastern Caribbean dollar", [])
    cofer = sorted(fx["cofer"]["shares"])  # USD, EUR, JPY, GBP, CNY, AUD, CAD, CHF, OTHER
    issuer_iso = {"USD": "USA", "JPY": "JPN", "GBP": "GBR", "CNY": "CHN", "AUD": "AUS", "CAD": "CAN", "CHF": "CHE"}
    issuers = sorted(issuer_iso[k] for k in cofer if k in issuer_iso)
    fcv = json.loads((CURATED_DIR / "fcv_list_fy27.json").read_text(encoding="utf-8"))["iso3"]
    return {"issuers": issuers, "euro": sorted(euro), "waemu": sorted(waemu), "cemac": sorted(cemac), "eccu": sorted(eccu), "fcv": fcv,
            "cofer_currencies": cofer}


def compute(vals: pd.DataFrame, opts: Dict[str, object]) -> pd.DataFrame:
    """score.compute with the option hooks; with no options it is score.compute exactly."""
    inds = [i for i in config.SCORED_INDICATORS if not (opts.get("drop_openness") and i["id"] == "trade_openness")]
    v = vals[[i["id"] for i in inds]].copy()
    cov_vals = v.copy()  # coverage: not applicable is not missing (O1); old values still exist (O3)
    for iso in opts.get("reserves_na", []):
        if iso in v.index:
            v.loc[iso, "reserves_months"] = np.nan
    if opts.get("old_mask") is not None:
        v = v.mask(opts["old_mask"].reindex_like(v).fillna(False).astype(bool))
    s = sc.indicator_scores(v, inds)
    if opts.get("fcv_debt"):
        med = s["gov_debt"].median()
        for iso in opts["fcv_debt"]:
            if iso in s.index and pd.notna(s.loc[iso, "gov_debt"]):
                s.loc[iso, "gov_debt"] = max(s.loc[iso, "gov_debt"], med)
    subs = sc.subscores(s, inds)
    raw = sc.pillar_scores(s, inds, config.PILLARS)
    if opts.get("security_max"):
        both = raw["geopolitical"].notna()
        raw.loc[both, "geopolitical"] = np.maximum(raw.loc[both, "geopolitical"], subs.loc[both, "security"])
    pct = sc.pillar_percentiles(raw)
    out = pd.DataFrame(index=v.index)
    out["n_pillars"] = pct.notna().sum(axis=1)
    out["coverage"] = sc.coverage(cov_vals, inds)
    out["insufficient"] = (out["n_pillars"] < config.MIN_PILLARS) | (out["coverage"] < config.COVERAGE_THRESHOLD)
    out["overall"] = sc.overall_score(pct, config.DEFAULT_WEIGHTS).where(~out["insufficient"])
    ranked = out.loc[~out["insufficient"] & out["overall"].notna(), "overall"]
    out["rank"] = ranked.rank(ascending=True, method="min")
    for p in config.PILLARS:
        out[f"pillar_{p}"] = pct[p]
    out = out.join(s.add_suffix("_score"))
    return out


def drivers(doc_c: dict, scored_ids: List[str], labels: Dict[str, str]) -> dict:
    ind = [(i, doc_c["indicators"][i]) for i in scored_ids if doc_c["indicators"].get(i) and doc_c["indicators"][i].get("score") is not None]
    f = lambda kv: {"id": kv[0], "label": labels[kv[0]], "value": round(kv[1]["value"], 2), "year": kv[1]["year"], "score": round(kv[1]["score"])}
    hi = sorted(ind, key=lambda kv: -kv[1]["score"])[:3]
    lo = sorted(ind, key=lambda kv: kv[1]["score"])[:3]
    return {"riskiest_3": [f(x) for x in hi], "safest_3": [f(x) for x in lo]}


def run() -> dict:
    doc, vals, years = load()
    L = lists(doc)
    by = {c["iso3"]: c for c in doc}
    base = compute(vals, {})
    for iso, c in by.items():  # the rebuild must reproduce the shipped score exactly
        o = base.loc[iso, "overall"]
        assert (c["overall"] is None and pd.isna(o)) or abs(o - c["overall"]) < 1e-9, iso
        assert (c["rank"] or np.nan) == base.loc[iso, "rank"] or (c["rank"] is None and pd.isna(base.loc[iso, "rank"])), iso
    old_mask = years.apply(pd.to_numeric, errors="coerce") < (RUN_YEAR - OLD_CUTOFF_YEARS)
    reserves_na = sorted(set(L["issuers"]) | set(L["euro"]) | set(L["waemu"]) | set(L["cemac"]) | set(L["eccu"]))
    options = {
        "O1_reserves": {"reserves_na": reserves_na},
        "O2_security_max": {"security_max": True},
        "O3_old_values": {"old_mask": old_mask},
        "O4_fcv_debt": {"fcv_debt": L["fcv"]},
        "O5_no_openness": {"drop_openness": True},
        "O1+O2": {"reserves_na": reserves_na, "security_max": True},
        "O1+O2+O3+O4": {"reserves_na": reserves_na, "security_max": True, "old_mask": old_mask, "fcv_debt": L["fcv"]},
    }
    meta = json.loads((OUTPUT_DIR / "meta.json").read_text(encoding="utf-8"))
    scored_ids = [i["id"] for i in meta["scored_indicators"]]
    labels = {i["id"]: i["label"] for i in meta["scored_indicators"]}
    report = {"note": "A4 ranking review: no change to the shipped score. Ranks: 1 = least risky.", "lists": L,
              "old_values": {iso: [f"{i} ({int(years.loc[iso, i])})" for i in old_mask.columns if old_mask.loc[iso, i]] for iso in CASES},
              "cases": {}, "options": {}}
    for iso in CASES:
        c = by[iso]
        report["cases"][iso] = {"name": c["name"], "rank": c["rank"], "overall": None if c["overall"] is None else round(c["overall"], 1),
                                "pillars": {p: None if c["pillars"][p] is None else round(c["pillars"][p]) for p in config.PILLARS},
                                "subscores": {k: None if v is None else round(v) for k, v in (c.get("subscores") or {}).items()},
                                **drivers(c, scored_ids, labels)}
    for name, o in options.items():
        r = compute(vals, o)
        both = base["rank"].notna() & r["rank"].notna()
        move = (r.loc[both, "rank"] - base.loc[both, "rank"])
        top = move.abs().sort_values(ascending=False).head(10)
        newly_thin = sorted(i for i in base.index if base.loc[i, "rank"] == base.loc[i, "rank"] and pd.isna(r.loc[i, "rank"]))
        newly_ranked = sorted(i for i in base.index if pd.isna(base.loc[i, "rank"]) and pd.notna(r.loc[i, "rank"]))
        report["options"][name] = {
            "cases": {iso: {"before": None if pd.isna(base.loc[iso, "rank"]) else int(base.loc[iso, "rank"]), "after": None if pd.isna(r.loc[iso, "rank"]) else int(r.loc[iso, "rank"]),
                            "overall_after": None if pd.isna(r.loc[iso, "overall"]) else round(float(r.loc[iso, "overall"]), 1)} for iso in CASES},
            "pairs": {f"{a} vs {b}": {"before": [None if pd.isna(base.loc[x, "rank"]) else int(base.loc[x, "rank"]) for x in (a, b)],
                                      "after": [None if pd.isna(r.loc[x, "rank"]) else int(r.loc[x, "rank"]) for x in (a, b)]} for a, b in PAIRS},
            "top10_moves": [{"iso3": i, "name": by[i]["name"], "before": int(base.loc[i, "rank"]), "after": int(r.loc[i, "rank"]), "change": int(move[i])} for i in top.index],
            "median_abs_move": float(move.abs().median()), "newly_thin": newly_thin, "newly_ranked": newly_ranked,
        }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return report


def main() -> None:
    r = run()
    for name, o in r["options"].items():
        print(name, {k: (v["before"], v["after"]) for k, v in o["cases"].items()}, "median move", o["median_abs_move"], "thin+", o["newly_thin"], "ranked+", o["newly_ranked"])
        print("   top moves", [(m["iso3"], m["before"], m["after"]) for m in o["top10_moves"]])


if __name__ == "__main__":
    main()
