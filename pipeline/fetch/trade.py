"""Trade disputes: WTO dispute settlement cases (www.wto.org), parsed from the data file
that drives the WTO's own dispute pages (/library/disputes/dispute_case_arrays_e.js).

Scope: disputes with consultations requested on or after WINDOW_START (the 2018 tariff
escalations onward). "Active" = the WTO status is not a terminal one (adopted with no further
action, withdrawn/terminated, mutually agreed solution, implementation notified, panel
authority lapsed, compliance confirmed). Older cases are not drawn.
"""

from __future__ import annotations

import html as htmllib
import re
from typing import Dict, List

from pipeline.http import fetch_text

CASES_URL = "https://www.wto.org/library/disputes/dispute_case_arrays_e.js"
STATUS_URL = "https://www.wto.org/library/disputes/dispute_arrays_e.js"
DS_PAGE = "https://www.wto.org/english/tratop_e/dispu_e/cases_e/{code}_e.htm"
SOURCE = "WTO dispute settlement"
WINDOW_START = "2018/01/01"

# WTO party codes that are not ISO3 country codes.
WTO_CODE_MAP = {"EEC": "EU", "ROM": "ROU", "CHT": "TWN"}  # EU; old Romania code; Chinese Taipei
TERMINAL = {"ST5", "ST14", "ST31", "ST7", "ST0", "ST13", "ST33", "ST9"}


def _field(rec: str, key: str) -> str:
    m = re.search(rf'\b{key}: "(.*?)",?\s*\n', rec)
    return htmllib.unescape(m.group(1)) if m else ""


def parse_status_names(js: str) -> Dict[str, str]:
    out = {}
    for code, name in re.findall(r'status_code: "(ST\d+)",\s*\n\s*status_name: "(.*?)"', js):
        out[code] = htmllib.unescape(name)
    return out


def parse_cases(js: str, status_names: Dict[str, str], as_of: str) -> List[dict]:
    out = []
    for rec in re.findall(r"ds_array\[\d+\] = \{(.*?)\};", js, re.S):
        code = _field(rec, "code")
        start = _field(rec, "start_date")
        if not code or start < WINDOW_START:
            continue
        status_code = _field(rec, "status").split("#")[0]
        short = _field(rec, "short_title") or _field(rec, "title")
        for c in _field(rec, "origin").split("#"):
            for r in _field(rec, "destination").split("#"):
                if not c or not r:
                    continue
                out.append({
                    "id": f"wto-{code}-{c}-{r}",
                    "from": WTO_CODE_MAP.get(c, c),   # complainant
                    "to": WTO_CODE_MAP.get(r, r),     # respondent (whose measure is challenged)
                    "type": "trade_dispute",
                    "subtype": "wto_dispute",
                    "status": "ended" if status_code in TERMINAL else "active",
                    "start": start.replace("/", "-"),
                    "end": None,
                    "title": f"{code}: {short} ({status_names.get(status_code, status_code)})",
                    "source": SOURCE,
                    "source_url": DS_PAGE.format(code=code.lower()),
                    "as_of": as_of,
                })
    return out


def fetch_trade_disputes() -> dict:
    cases = fetch_text(CASES_URL)
    statuses = fetch_text(STATUS_URL)
    rel = parse_cases(cases.data, parse_status_names(statuses.data), cases.fetched_at[:10])
    return {"relations": rel,
            "sources": [{"name": SOURCE, "url": "https://www.wto.org/english/tratop_e/dispu_e/dispu_status_e.htm",
                         "as_of": cases.fetched_at[:10], "license": "WTO website terms (reuse with attribution)"}]}
