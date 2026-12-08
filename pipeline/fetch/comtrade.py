"""UN Comtrade (public preview API, no key): share of goods exports bought by the largest partner.

One call per reporter: /public/v1/preview/C/A/HS?reporterCode={M49}&period={year}&flowCode=X&cmdCode=TOTAL
returns exports to every partner plus the world total (partnerCode 0). The latest year with data
(2024, else 2023, 2022, ...) is used. Calls are paced and cached (data/raw/http_cache); HTTP 429
backs off. A reporter with no data in any year stays missing.
"""

from __future__ import annotations

import time
from typing import Dict, Iterable, Optional

from pipeline.http import FetchError, fetch_json

API = "https://comtradeapi.un.org/public/v1/preview/C/A/HS"
SOURCE = "UN Comtrade (public API), exports by partner, HS total"
PAGE = "https://comtradeplus.un.org/"
LICENSE = "UN Comtrade terms of use (free public data, attribution)"
YEARS = (2024, 2023, 2022, 2021)


def top_partner_share(doc: dict, reporter: int) -> Optional[dict]:
    rows = doc.get("data") or []
    world = [r for r in rows if r.get("partnerCode") == 0 and r.get("primaryValue")]
    if not world:
        return None
    total = float(world[0]["primaryValue"])
    partners = [r for r in rows if r.get("partnerCode") not in (0, reporter) and r.get("primaryValue")]
    if not partners or total <= 0:
        return None
    top = max(partners, key=lambda r: r["primaryValue"])
    return {"share": 100.0 * float(top["primaryValue"]) / total, "partner_code": int(top["partnerCode"]),
            "year": int(world[0]["refYear"])}


def fetch_partner_concentration(universe: Iterable[str], m49: Dict[int, str], pause: float = 1.3) -> dict:
    iso_to_m49 = {iso: code for code, iso in m49.items()}
    rows, missing = [], []
    for iso in universe:
        code = iso_to_m49.get(iso)
        got = None
        for year in YEARS if code is not None else ():
            params = {"reporterCode": code, "period": year, "flowCode": "X", "cmdCode": "TOTAL"}
            for attempt in range(4):
                try:
                    res = fetch_json(API, params, retries=1)
                    break
                except FetchError as e:
                    if e.status == 429 and attempt < 3:
                        time.sleep(5 * (attempt + 1))
                        continue
                    res = None
                    break
            if res is not None and not res.from_cache:
                time.sleep(pause)
            got = top_partner_share(res.data, code) if res is not None else None
            if got:
                break
        if got:
            rows.append({"iso3": iso, "name": iso, "year": got["year"], "value": round(got["share"], 2),
                         "partner": m49.get(got["partner_code"], str(got["partner_code"]))})
        else:
            missing.append(iso)
    return {"code": "comtrade-X-TOTAL-top-partner", "source": SOURCE, "source_url": PAGE, "api_url": API,
            "as_of": time.strftime("%Y-%m-%d"), "rows": rows, "unmatched": missing}
