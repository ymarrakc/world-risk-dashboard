"""Provisional scores for thin-data countries (METHODOLOGY §5). No official score, rank or percentile pool changes.

A country is "insufficient" (thin data) when it has fewer than 3 of the 4 pillars or coverage below 80%. It gets no
official score or rank. Here every thin-data country with at least 2 pillars gets a PROVISIONAL score, computed the same
way as the official one (weighted mean of the pillar percentiles it has, weights renormalized), with one difference:

  Geopolitical pillar, thin data only: when the dependency sub-score is missing but the security sub-score exists, the
  pillar uses the security sub-score alone, and says so. Its percentile is placed against the official pillar
  distribution (the countries that have the official pillar) WITHOUT joining it:
      placed(v) = (number of official values below v + half the number equal to v) / n x 100
  so the lowest official value is near 0 and the highest near 100, and no official percentile changes.

The provisional score is shown with a "Thin data" badge, never as an official score. Countries with fewer than 2 pillars
(even with the fallback) get no provisional score and are listed as "Not enough data to rank".

Run: python -m pipeline.transform.provisional   (patches web/public/data/countries.json in place: only thin-data
countries gain a "provisional" field; every other byte stays the same)
"""
from __future__ import annotations

import json
from typing import Dict, List, Optional

from pipeline import config

PILLARS = ["economic", "fiscal", "governance", "geopolitical"]
MIN_PROVISIONAL_PILLARS = 2


def placed(v: float, pool: List[float]) -> float:
    """Percentile of v against an official pool, without adding v to it (0..100)."""
    n = len(pool)
    if n == 0:
        return 50.0
    below = sum(1 for x in pool if x < v)
    equal = sum(1 for x in pool if x == v)
    return (below + 0.5 * equal) / n * 100.0


def weighted_mean(pillars: Dict[str, Optional[float]], weights: Dict[str, float]) -> Optional[float]:
    avail = [(p, pillars[p]) for p in PILLARS if pillars.get(p) is not None and weights.get(p, 0) > 0]
    tw = sum(weights[p] for p, _ in avail)
    return sum(weights[p] * v for p, v in avail) / tw if avail and tw > 0 else None


def provisional_for(countries: List[dict], scored_ids: List[str], labels: Dict[str, str],
                    weights: Dict[str, float] = config.DEFAULT_WEIGHTS) -> Dict[str, dict]:
    """{iso3: provisional record} for every insufficient country."""
    pool = [c["pillars_raw"]["geopolitical"] for c in countries if (c.get("pillars_raw") or {}).get("geopolitical") is not None]
    out = {}
    for c in countries:
        if not c.get("insufficient"):
            continue
        pillars = {p: (c.get("pillars") or {}).get(p) for p in PILLARS}
        sec = (c.get("subscores") or {}).get("security")
        security_only = pillars["geopolitical"] is None and sec is not None
        if security_only:
            pillars["geopolitical"] = placed(sec, pool)
        n = sum(1 for p in PILLARS if pillars[p] is not None)
        reasons = []
        if (c.get("n_pillars") or 0) < config.MIN_PILLARS:
            reasons.append(f"{c.get('n_pillars') or 0} of 4 pillars")
        if (c.get("coverage") or 0) < config.COVERAGE_THRESHOLD:
            reasons.append(f"coverage {round((c.get('coverage') or 0) * 100)}% (below {round(config.COVERAGE_THRESHOLD * 100)}%)")
        missing = [labels.get(i, i) for i in scored_ids if not (c.get("indicators") or {}).get(i)]
        score = weighted_mean(pillars, weights) if n >= MIN_PROVISIONAL_PILLARS else None
        out[c["iso3"]] = {
            "score": None if score is None else round(score, 4),
            "pillars": {p: (None if v is None else round(v, 4)) for p, v in pillars.items()},
            "n_pillars": n, "geopolitical_security_only": security_only,
            "coverage": c.get("coverage"), "reasons": reasons, "missing": missing,
            "note": ("Provisional: computed from the pillars available; not an official score" if score is not None
                     else "Not enough data to rank (fewer than 2 pillars)"),
        }
    return out


def patch(path=config.OUTPUT_DIR / "countries.json") -> Dict[str, dict]:
    """Add "provisional" to thin-data countries in countries.json; every other field stays byte-identical."""
    from pipeline.build import write_json
    doc = json.loads(path.read_text(encoding="utf-8"))
    meta = json.loads((config.OUTPUT_DIR / "meta.json").read_text(encoding="utf-8"))
    scored_ids = [i["id"] for i in meta["scored_indicators"]]
    labels = {i["id"]: i["label"] for i in meta["scored_indicators"]}
    prov = provisional_for(doc["countries"], scored_ids, labels)
    for c in doc["countries"]:
        c.pop("provisional", None)
        if c["iso3"] in prov:
            c["provisional"] = prov[c["iso3"]]
    write_json(path, doc)
    return prov


def main() -> None:
    prov = patch()
    for iso, p in sorted(prov.items(), key=lambda kv: -(kv[1]["score"] or -1)):
        print(iso, p["score"], p["n_pillars"], "security-only geo" if p["geopolitical_security_only"] else "", p["reasons"])


if __name__ == "__main__":
    main()
