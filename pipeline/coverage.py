"""Which countries have NO chokepoint estimate, and why. Informational only, never scored.

Writes web/public/data/disruption/coverage.json. It holds no trade number: it only says where the route rules
(data/curated/chokepoint_routes.json) cannot give one, so the app shows "not estimated" instead of 0%.

Rules
  - two explicit lists (Suez, Bab-el-Mandeb, Malacca, Gibraltar): every country in neither list is not estimated.
  - side_b is "*" (Hormuz, Bosphorus, Danish Straits): the curated countries with coasts on both sides of the chokepoint
    or at the strait itself (data/curated/chokepoint_both_coasts.json). The rule cannot tell which coast their trade uses,
    so any number would be wrong, not just imprecise. The UAE is in the Gulf route group but also has Fujairah on the Gulf of
    Oman: it is listed here, and named in "in_route_group".

Run: python -m pipeline.coverage   (needs no download; the output depends only on the committed inputs)
"""
from __future__ import annotations

import json
from typing import Dict, List, Set

from pipeline.config import CURATED_DIR, OUTPUT_DIR

OUT = OUTPUT_DIR / "disruption" / "coverage.json"


def coverage(routes: dict, both: dict, known: Set[str]) -> Dict[str, dict]:
    """Per estimated chokepoint: the countries without an estimate. kind 'coast' = a specific geographic reason,
    'not_placed' = the country is in neither route list."""
    out: Dict[str, dict] = {}
    for cid, r in routes["routes"].items():
        a = set(routes["groups"][r["side_a"]])
        if r["side_b"] == "*":
            special = both["both_sides"][cid]  # KeyError on purpose: a "*" chokepoint needs its curated list
            missing = set(special)
            rule = "curated list: coasts on both sides, or at the strait itself"
        else:
            special = both["reasons"].get(cid, {})
            missing = known - a - set(routes["groups"][r["side_b"]])
            rule = "in neither of the two route groups"
        # a country on a route side has a number, so it can't be listed; the named exceptions keep their place in the route
        # group (their partners' numbers need it) but get no number of their own
        in_group = set(both.get("in_route_group", {}).get(cid, []))
        wrong = (set(special) - missing) | (missing - known) | ((missing & a) - in_group) | (in_group - (missing & a))
        if wrong:
            raise ValueError(f"{cid}: {sorted(wrong)} cannot be 'not estimated' under the route rules")
        generic = f"the route rules don't place it on either side of {both['phrases'][cid]}"
        rows: List[dict] = [{"iso3": i, "kind": "coast" if i in special else "not_placed", "reason": special.get(i, generic),
                             **({"in_route_group": True} if i in in_group else {})}
                            for i in sorted(missing)]
        out[cid] = {"rule": rule, "not_estimated": rows}
    return out


def build() -> dict:
    known = {c["iso3"] for c in json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]}
    routes = json.loads((CURATED_DIR / "chokepoint_routes.json").read_text(encoding="utf-8"))
    both = json.loads((CURATED_DIR / "chokepoint_both_coasts.json").read_text(encoding="utf-8"))
    doc = {
        "informational_only": True,
        "as_of": both["as_of"],
        "source": "Route groups: data/curated/chokepoint_routes.json; coasts: data/curated/chokepoint_both_coasts.json. " + both["source_note"],
        "source_url": both["source"],
        "license": "Natural Earth: public domain",
        "note": "Countries whose exposure to a chokepoint is not estimated. Not estimated is not zero.",
        "phrases": both["phrases"],
        "chokepoints": coverage(routes, both, known),
    }
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return {c: len(v["not_estimated"]) for c, v in doc["chokepoints"].items()}


if __name__ == "__main__":
    print(build())
