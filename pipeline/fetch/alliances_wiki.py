"""Blocs whose official member pages are unreachable (rule relaxed in the fix pass):
membership from the English Wikipedia membership table, cross-checked against Wikidata
"member of" (P463, statements without an end date). If they disagree, the Wikipedia table is
used and every difference is reported (DATA_SOURCES.md). Names that do not match a UN member
are flagged (e.g. Palestine in the Arab League), never guessed. A bloc that cannot be
cross-checked (no Wikidata members, or no Wikipedia table) is not shipped.
"""

from __future__ import annotations

import html as htmllib
import re
from datetime import date
from typing import Dict, List, Optional

from pipeline.fetch.alliances import build_name_index, name_to_iso3, wikidata_members
from pipeline.http import FetchError, fetch_json

API = "https://en.wikipedia.org/w/api.php"
WIKI = "https://en.wikipedia.org/wiki/"

# table index within the section -> status
WIKI_BLOCS = [
    {"id": "BRICS", "name": "BRICS", "type": "political_forum", "qid": "Q243630",
     "pages": [("BRICS", "Member states", {0: "member", 1: "disputed"})],
     "partner_pages": [("BRICS partner countries", None), ("Partner countries of BRICS", None)]},
    {"id": "ASEAN", "name": "ASEAN", "type": "economic_bloc", "qid": "Q7768",
     "pages": [("ASEAN", "List of member states", {0: "member"})]},
    {"id": "Arab League", "name": "Arab League", "type": "political_forum", "qid": "Q7172",
     "pages": [("Member states of the Arab League", None, {0: "member"}), ("Arab League", "Membership", {0: "member"})]},
    {"id": "OPEC", "name": "OPEC", "type": "commodity_cartel", "qid": "Q7795",
     "pages": [("OPEC", "Current member countries", {0: "member"})]},
    {"id": "OPEC+", "name": "OPEC+", "type": "commodity_cartel", "qid": "Q121826282",
     "pages": [("OPEC+", "Members", {0: "member"})]},
]

def clean(x: str) -> str:
    x = re.sub(r"<style[^>]*>.*?</style>", " ", x, flags=re.S)
    x = re.sub(r"\s+", " ", htmllib.unescape(re.sub(r"<[^>]+>", " ", x))).strip()
    return re.sub(r"\s*\[\s*[\w\s]{1,6}\]", "", x).strip()


def section_html(page: str, title: Optional[str]) -> Optional[str]:
    try:
        if title is None:
            return fetch_json(API, {"action": "parse", "page": page, "prop": "text", "format": "json", "redirects": 1}).data["parse"]["text"]["*"]
        secs = fetch_json(API, {"action": "parse", "page": page, "prop": "sections", "format": "json", "redirects": 1}).data
        if "parse" not in secs:
            return None
        idx = next((s["index"] for s in secs["parse"]["sections"] if s["line"].strip().lower() == title.lower()), None)
        if idx is None:
            return None
        return fetch_json(API, {"action": "parse", "page": page, "prop": "text", "section": idx, "format": "json",
                                "redirects": 1}).data["parse"]["text"]["*"]
    except (FetchError, KeyError):
        return None


EXTRA_ALIASES = {"laos": "LAO", "venezuela": "VEN", "russia": "RUS", "iran": "IRN", "syria": "SYR",
                 "palestine": None, "state of palestine": None}


def match_name(txt: str, idx: Dict[str, str]) -> Optional[str]:
    """Try the text, the part before a comma, then word prefixes ('Russia Russian Federation')."""
    t = re.sub(r"\[[^\]]*\]", "", txt).strip(" *†‡")
    cands = [t, t.split(",")[0].strip()]
    words = t.split()
    cands += [" ".join(words[:k]) for k in range(len(words), 0, -1)]
    for c in cands:
        iso = name_to_iso3(c, idx) or EXTRA_ALIASES.get(c.lower())
        if iso:
            return iso
    return None


def table_rows(doc: str) -> List[List[str]]:
    """Per table: for each body row, the list of cell texts."""
    out = []
    for tb in re.findall(r"<table[^>]*>(.*?)</table>", doc, re.S):
        rows = []
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", tb, re.S):
            cells = [clean(c) for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", row, re.S)]
            if re.search(r"<td", row) and cells:
                rows.append(cells)
        out.append(rows)
    return out


def row_country(cells: List[str], idx: Dict[str, str]) -> tuple:
    """(iso3 or None, label): the first cell that names a UN member; else the first non-numeric cell."""
    for c in cells:
        iso = match_name(c, idx)
        if iso:
            return iso, c
    label = next((c for c in cells if c and not re.fullmatch(r"[\d\s,.%/()-]+", c)), "")
    if label.startswith("^") or len(label) > 40:  # footnotes and notes, not country names
        label = ""
    return None, label


def fetch_wiki_blocs(un: Dict[str, str], as_of: Optional[str] = None) -> dict:
    as_of = as_of or date.today().isoformat()
    idx = build_name_index(un)
    wd = wikidata_members([b["qid"] for b in WIKI_BLOCS], un)
    blocs, report = [], []
    for b in WIKI_BLOCS:
        doc, used = None, None
        for page, title, statuses in b["pages"]:
            doc = section_html(page, title)
            if doc and re.search(r"<table", doc):
                used = (page, statuses)
                break
        rec = {"id": b["id"], "wikidata_count": len(wd[b["qid"]])}
        if not used or not wd[b["qid"]]:
            rec.update(shipped=False, reason=("no Wikidata P463 members to cross-check" if not wd[b["qid"]] else
                                              "no Wikipedia membership table found"))
            report.append(rec)
            continue
        page, statuses = used
        tables = [t for t in table_rows(doc) if len(t) >= 1]
        if list(statuses.values()) == ["member"] and tables:
            # single-status page: use the table that names the most UN members (skips map legends)
            best = max(range(len(tables)), key=lambda i: sum(1 for cells in tables[i] if row_country(cells, idx)[0]))
            statuses = {best: "member"}
        members: Dict[str, str] = {}
        unmatched: List[str] = []
        for ti, status in statuses.items():
            for cells in (tables[ti] if ti < len(tables) else []):
                iso, label = row_country(cells, idx)
                if iso:
                    members.setdefault(iso, status)
                elif label:
                    unmatched.append(label[:60])
        for page_p, _ in b.get("partner_pages", []):
            pdoc = section_html(page_p, None)
            if pdoc and re.search(r"<table", pdoc):
                for cells in table_rows(pdoc)[0]:
                    iso, _ = row_country(cells, idx)
                    if iso and iso not in members:
                        members[iso] = "partner"
                rec["partner_source_url"] = WIKI + page_p.replace(" ", "_")
                break
        full = {i for i, s in members.items() if s == "member"}
        rec.update(shipped=True, wikipedia_url=WIKI + page.replace(" ", "_"), wikipedia_members=len(full),
                   wikipedia_only=sorted(full - wd[b["qid"]]), wikidata_only=sorted(wd[b["qid"]] - set(members)),
                   unmatched=sorted(set(unmatched)), statuses=sorted(set(members.values())))
        if b.get("partner_pages") and "partner_source_url" not in rec:
            rec["partners_note"] = "No Wikipedia partner-country table found; partners not shown."
        report.append(rec)
        blocs.append({"id": b["id"], "name": b["name"], "type": b["type"],
                      "members": [{"iso3": i, "status": s} for i, s in sorted(members.items())],
                      "source": f"Wikipedia membership table, cross-checked with Wikidata P463 ({b['qid']})",
                      "source_url": WIKI + page.replace(" ", "_"),
                      "wikidata_url": f"https://www.wikidata.org/wiki/{b['qid']}",
                      "as_of": as_of, "non_un_or_unmatched": sorted(set(unmatched))})
    return {"blocs": blocs, "report": report}
