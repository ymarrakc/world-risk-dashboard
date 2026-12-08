"""Old (3-pillar) vs new (4-pillar) ranks: the biggest movers and the pillar facts behind them.

python -m pipeline.validation.rank_changes   -> writes data/validation/rank_changes.json
A test recomputes this from the snapshot and the shipped data, so the documented list
(VALIDATION.md) can never silently go out of date.
"""

from __future__ import annotations

import json
from typing import Dict, List

from pipeline.config import CURATED_DIR, OUTPUT_DIR

SNAPSHOT = CURATED_DIR.parent / "validation" / "scores_3pillar.json"
OUT = CURATED_DIR.parent / "validation" / "rank_changes.json"
TOP = 10


def compute(old: Dict[str, dict], new: List[dict], top: int = TOP) -> dict:
    # Both compared in "riskiest first" order (the old snapshot used 1 = highest risk; the app now
    # uses 1 = least risky, so the new risk position is recomputed from the overall scores).
    scored = [c["overall"] for c in new if c["rank"] is not None]
    rows = []
    for c in new:
        o = old.get(c["iso3"])
        if not o or o["rank"] is None or c["rank"] is None:
            continue
        risk_pos = 1 + sum(1 for v in scored if v > c["overall"])
        rows.append({"iso3": c["iso3"], "name": c["name"], "old_rank": int(o["rank"]), "new_rank": risk_pos,
                     "change": int(o["rank"]) - risk_pos,  # + = moved toward the riskiest end
                     "pillars": {k: (round(v, 1) if v is not None else None) for k, v in c["pillars"].items()},
                     "subscores": {k: (round(v, 1) if v is not None else None) for k, v in c["subscores"].items()}})
    rows.sort(key=lambda r: (-abs(r["change"]), r["iso3"]))  # stable order for ties
    newly_insufficient = sorted(c["iso3"] for c in new if c["insufficient"] and not old.get(c["iso3"], {}).get("insufficient"))
    no_longer = sorted(c["iso3"] for c in new if not c["insufficient"] and old.get(c["iso3"], {}).get("insufficient"))
    import statistics
    return {"compared": len(rows), "median_abs_change": statistics.median(abs(r["change"]) for r in rows),
            "top_movers": rows[:top], "newly_insufficient": newly_insufficient, "no_longer_insufficient": no_longer}


def main() -> None:
    old = json.loads(SNAPSHOT.read_text(encoding="utf-8"))["countries"]
    new = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    out = compute(old, new)
    OUT.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    for r in out["top_movers"]:
        print(f"{r['name'][:28]:28} {r['old_rank']:>4} -> {r['new_rank']:>4} ({r['change']:+d})  {r['pillars']}  {r['subscores']}")
    print("median |change|:", out["median_abs_change"], "newly insufficient:", out["newly_insufficient"], "no longer:", out["no_longer_insufficient"])


if __name__ == "__main__":
    main()
