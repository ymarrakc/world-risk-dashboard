"""Main exports by HS chapter (UN Comtrade public API, no key): top 5 chapters with % share.

One call per reporter: /public/v1/preview/C/A/HS?reporterCode={M49}&period={y}&flowCode=X&partnerCode=0&cmdCode=AG2
(exports to the world, all 2-digit HS chapters). The latest year with data (2024, 2023, ...) is used.
Shares are chapter value / sum of all chapters in that year. Chapter names from Comtrade's HS
reference file. Context only, never scored.
"""

from __future__ import annotations

import re
import time
from typing import Dict, Iterable, List, Optional

import json
from pathlib import Path

from pipeline.config import RAW_DIR
from pipeline.http import FetchError, fetch_json

CACHE = RAW_DIR / "comtrade_main_exports.json"

API = "https://comtradeapi.un.org/public/v1/preview/C/A/HS"
HS_REF = "https://comtradeapi.un.org/files/v1/app/reference/HS.json"
SOURCE = "UN Comtrade (public API), exports by HS chapter"
PAGE = "https://comtradeplus.un.org/"
YEARS = (2024, 2023, 2022, 2021)
TOP = 5


def chapter_names(ref: dict) -> Dict[str, str]:
    out = {}
    for r in ref["results"]:
        if r.get("aggrLevel") == 2 and re.fullmatch(r"\d{2}", r["id"]):
            out[r["id"]] = re.sub(r"^\d{2}\s*-\s*", "", r["text"]).strip()
    return out


def top_chapters(doc: dict, names: Dict[str, str], top: int = TOP) -> Optional[dict]:
    rows = [r for r in (doc.get("data") or []) if re.fullmatch(r"\d{2}", str(r.get("cmdCode"))) and r.get("primaryValue")]
    total = sum(float(r["primaryValue"]) for r in rows)
    if not rows or total <= 0:
        return None
    rows.sort(key=lambda r: -float(r["primaryValue"]))
    return {"year": int(rows[0]["refYear"]), "total_usd": total,
            "items": [{"hs": r["cmdCode"], "name": names.get(r["cmdCode"], r["cmdCode"]),
                       "share": round(100 * float(r["primaryValue"]) / total, 1)} for r in rows[:top]]}


def fetch_main_exports(universe: Iterable[str], m49: Dict[int, str], pause: float = 1.3) -> Dict[str, dict]:
    names = chapter_names(fetch_json(HS_REF).data)
    iso_to_m49 = {iso: code for code, iso in m49.items()}
    out: Dict[str, dict] = {}
    for iso in universe:
        code = iso_to_m49.get(iso)
        for year in YEARS if code is not None else ():
            res = None
            for attempt in range(4):
                try:
                    res = fetch_json(API, {"reporterCode": code, "period": year, "flowCode": "X", "partnerCode": 0,
                                           "cmdCode": "AG2"}, retries=1)
                    break
                except FetchError as e:
                    if e.status == 429 and attempt < 3:
                        time.sleep(5 * (attempt + 1))
                        continue
                    break
            if res is not None and not res.from_cache:
                time.sleep(pause)
            got = top_chapters(res.data, names) if res is not None else None
            if got:
                out[iso] = {**got, "source": SOURCE, "source_url": PAGE, "as_of": time.strftime("%Y-%m-%d")}
                break
    return out


def load_cached() -> Dict[str, dict]:
    """Results of the last `python -m pipeline.fetch.exports` run (the build never waits on Comtrade)."""
    return json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}


def main() -> None:
    from pipeline.build import m49_table
    from pipeline.countries import load_un_members
    out = fetch_main_exports(sorted(load_un_members()), m49_table(), pause=0.4)
    CACHE.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"main exports for {len(out)} countries -> {CACHE}")


if __name__ == "__main__":
    main()
