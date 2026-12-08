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


class QuotaExhausted(Exception):
    pass


def _get(code: int, year: int):
    """One Comtrade call. Raises QuotaExhausted on the public quota error (HTTP 403)."""
    for attempt in range(4):
        try:
            return fetch_json(API, {"reporterCode": code, "period": year, "flowCode": "X", "partnerCode": 0,
                                    "cmdCode": "AG2"}, retries=1)
        except FetchError as e:
            if e.status == 403:
                raise QuotaExhausted(str(e))
            if e.status == 429 and attempt < 3:
                time.sleep(5 * (attempt + 1))
                continue
            return None
    return None


def fetch_main_exports(universe: Iterable[str], m49: Dict[int, str], pause: float = 1.3,
                       done: Optional[Dict[str, dict]] = None, save=None) -> Dict[str, dict]:
    """Fetch countries not yet in `done`; on quota exhaustion stop and keep what was fetched, so the
    next run (`python -m pipeline.fetch.exports`) continues where this one stopped."""
    names = chapter_names(fetch_json(HS_REF).data)
    iso_to_m49 = {iso: code for code, iso in m49.items()}
    out: Dict[str, dict] = dict(done or {})
    tried = set(out.get("_no_data", {}).get("iso3", [])) if isinstance(out.get("_no_data"), dict) else set()
    for iso in universe:
        if iso in out or iso in tried:
            continue
        code = iso_to_m49.get(iso)
        got = None
        try:
            for year in YEARS if code is not None else ():
                res = _get(code, year)
                if res is not None and not res.from_cache:
                    time.sleep(pause)
                got = top_chapters(res.data, names) if res is not None else None
                if got:
                    break
        except QuotaExhausted:
            print(f"Comtrade quota exhausted at {iso}; {len(out)} countries kept, rerun later to continue")
            break
        if got:
            out[iso] = {**got, "source": SOURCE, "source_url": PAGE, "as_of": time.strftime("%Y-%m-%d")}
        else:
            out.setdefault("_no_data", {"iso3": []})["iso3"].append(iso)
        if save and len(out) % 10 == 0:
            save(out)
    if save:
        save(out)
    return out


def load_cached() -> Dict[str, dict]:
    """Results of the last `python -m pipeline.fetch.exports` run (the build never waits on Comtrade).
    Countries with no Comtrade data are listed under "_no_data" and are not shipped."""
    if not CACHE.exists():
        return {}
    return {k: v for k, v in json.loads(CACHE.read_text(encoding="utf-8")).items() if not k.startswith("_")}


def main() -> None:
    from pipeline.build import m49_table
    from pipeline.countries import load_un_members
    done = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    save = lambda d: CACHE.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    out = fetch_main_exports(sorted(load_un_members()), m49_table(), pause=1.3, done=done, save=save)
    print(f"main exports for {sum(1 for k in out if not k.startswith('_'))} countries -> {CACHE}")


if __name__ == "__main__":
    main()
