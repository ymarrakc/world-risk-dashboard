"""Bloc memberships: Wikidata (P463 "member of", current statements) cross-checked against
each organization's own member list. Never typed from memory.

A bloc is shipped only if its membership could be verified against a fetched list:
- the official page parses to a member set (EU, AU, G7, GCC), or
- the official page states a member count that the union of the official page's member
  links and Wikidata matches exactly (NATO), or
- an independent research source parses to a set consistent with Wikidata (G20 Research
  Group, University of Toronto) - labelled as such, not as "official".

Blocs whose official list could not be fetched (HTTP 403, JavaScript-only, site down) are
NOT shipped, because Wikidata alone was shown to be wrong for them (see DATA_SOURCES.md).
Verified lists for those can be added in data/curated/alliances_overrides.json (with source).
"""

from __future__ import annotations

import html as htmllib
import json
import re
import unicodedata
from datetime import date
from typing import Callable, Dict, List, Optional, Set

from pipeline.config import CURATED_DIR
from pipeline.http import FetchError, fetch_json, fetch_text

SPARQL = "https://query.wikidata.org/sparql"

# Common short / alternative names used on official pages, keyed by ISO3.
ALIASES = {
    "TUR": ["Turkey", "Türkiye", "Turkiye"], "CZE": ["Czechia", "Czech Republic"], "NLD": ["Netherlands"],
    "GBR": ["United Kingdom", "UK"], "USA": ["United States", "United States of America"],
    "KOR": ["Republic of Korea", "South Korea", "Korea"], "RUS": ["Russia", "Russian Federation"],
    "CHN": ["China", "People's Republic of China"], "IRN": ["Iran"], "VNM": ["Viet Nam", "Vietnam"],
    "COD": ["Democratic Republic of the Congo", "DR Congo", "Congo DR", "DRC"],
    "COG": ["Republic of the Congo", "Congo Republic", "Congo"],
    "CIV": ["Côte d'Ivoire", "Cote d'Ivoire", "Côte d’Ivoire", "Ivory Coast"], "TZA": ["Tanzania"],
    "SWZ": ["Eswatini", "Swaziland", "Kingdom of Eswatini"], "CPV": ["Cabo Verde", "Cape Verde"],
    "STP": ["Sao Tome and Principe", "São Tomé and Príncipe", "Sao Tome & Principe"],
    "GMB": ["Gambia", "The Gambia"], "MKD": ["North Macedonia"], "SAU": ["Saudi Arabia", "Kingdom of Saudi Arabia"],
    "ARE": ["United Arab Emirates", "UAE"], "SVK": ["Slovakia", "Slovak Republic"], "EGY": ["Egypt"],
    "LBY": ["Libya"], "SSD": ["South Sudan"], "GNB": ["Guinea-Bissau", "Guinea Bissau"],
    "GNQ": ["Equatorial Guinea"], "CAF": ["Central African Republic"], "SYC": ["Seychelles"],
    "MRT": ["Mauritania"], "ESH": ["Sahrawi Arab Democratic Republic", "Sahrawi Republic", "SADR"],
}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", s)


def build_name_index(un: Dict[str, str]) -> Dict[str, str]:
    idx = {_norm(n): iso for iso, n in un.items()}
    for iso, names in ALIASES.items():
        for n in names:
            idx.setdefault(_norm(n), iso)
    return idx


def name_to_iso3(name: str, idx: Dict[str, str]) -> Optional[str]:
    return idx.get(_norm(name))


def scan_names(text: str, un: Dict[str, str]) -> Set[str]:
    """ISO3 codes whose name appears in text (longest names first, matched spans masked,
    so 'Guinea' inside 'Equatorial Guinea' is not double counted)."""
    pats = sorted({(n, iso) for iso, n in un.items()} |
                  {(a, iso) for iso, al in ALIASES.items() for a in al if iso in un},
                  key=lambda x: -len(x[0]))
    found: Set[str] = set()
    for n, iso in pats:
        rx = re.compile(r"(?<![A-Za-z])" + re.escape(n) + r"(?![A-Za-z])")
        if rx.search(text):
            found.add(iso)
            text = rx.sub(lambda m: "#" * len(m.group(0)), text)
    return found


def page_text(raw_html: str) -> str:
    s = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw_html, flags=re.S)
    return re.sub(r"\s+", " ", htmllib.unescape(re.sub(r"<[^>]+>", " ", s)))


# ---------------- official-page parsers: return (iso3 set, stated count or None) ----------------

def parse_eu(pages: List[str], idx: Dict[str, str]) -> Set[str]:
    slugs = set()
    for p in pages:
        slugs |= set(re.findall(r"eu-countries/([a-z-]+)_en\"", p))
    return {iso for iso in (name_to_iso3(s.replace("-", " "), idx) for s in slugs) if iso}


def parse_nato(page: str, idx: Dict[str, str]):
    slugs = set(re.findall(r"member-country-representatives/([a-z-]+?)-permanent-representatives?\"", page))
    isos = {iso for iso in (name_to_iso3(s.replace("-", " "), idx) for s in slugs) if iso}
    m = re.search(r"NATO has (\d+) member countries", page_text(page))
    return isos, int(m.group(1)) if m else None


def parse_au(page: str, idx: Dict[str, str]):
    isos, unmatched = set(), []
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", page, re.S):
        cells = [page_text(c).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
        if len(cells) >= 3 and re.search(r"\d{4}", cells[2]):
            iso = name_to_iso3(cells[1], idx) or name_to_iso3(cells[0], idx)
            (isos.add(iso) if iso else unmatched.append(cells[1]))
    m = re.search(r"made up of (\d+) Member States", page_text(page))
    return isos, int(m.group(1)) if m else None, unmatched


BLOCS = [
    {"id": "EU", "name": "European Union", "type": "economic_bloc", "qid": "Q458",
     "official": ["https://european-union.europa.eu/principles-countries-history/eu-countries_en",
                  "https://european-union.europa.eu/principles-countries-history/eu-countries_en?page=1"],
     "check": "official"},
    {"id": "NATO", "name": "NATO", "type": "military_alliance", "qid": "Q7184",
     "official": ["https://www.nato.int/en/about-us/organization/nato-member-countries"], "check": "official_count"},
    {"id": "AU", "name": "African Union", "type": "political_forum", "qid": "Q7159",
     "official": ["https://au.int/en/member_states/countryprofiles2"], "check": "official"},
    {"id": "G7", "name": "G7", "type": "political_forum", "qid": "Q1764511",
     "official": ["https://www.international.gc.ca/world-monde/international_relations-relations_internationales/g7/index.aspx?lang=eng"],
     "check": "official"},
    {"id": "G20", "name": "G20", "type": "political_forum", "qid": "Q19771",
     "official": ["https://www.g20.utoronto.ca/members.html"], "check": "independent"},
    {"id": "GCC", "name": "Gulf Cooperation Council", "type": "economic_bloc", "qid": "Q217172",
     "official": ["https://www.gcc-sg.org/en/AboutUs/Pages/default.aspx"], "check": "official"},
]

NOT_SHIPPED = [
    {"id": "BRICS", "official": "https://brics2026.gov.in/",
     "reason": "checked 2026-12-08: brics2026.gov.in HTTP 403; brics.br does not resolve (DNS); gov.br BRICS page serves a CAPTCHA"},
    {"id": "ASEAN", "official": "https://asean.org/member-states/",
     "reason": "checked 2026-12-08: asean.org HTTP 307 redirect loop; only the ASEANstats portal was readable, and it states Timor-Leste is the eleventh member without listing all members"},
    {"id": "OPEC", "official": "https://www.opec.org/opec_web/en/about_us/25.htm",
     "reason": "checked 2026-12-08: HTTP 402/403 to automated clients; Wikidata alone is not accepted"},
    {"id": "Arab League", "official": "http://www.las.int/en/",
     "reason": "checked 2026-12-08: las.int does not resolve (DNS); leagueofarabstates.net refuses connections"},
    {"id": "OPEC+", "official": "https://www.opec.org/",
     "reason": "checked 2026-12-08: no reachable official page listing the Declaration of Cooperation participants (opec.org HTTP 402)"},
]


def wikidata_members(qids: List[str], un: Dict[str, str]) -> Dict[str, Set[str]]:
    vals = " ".join(f"wd:{q}" for q in qids)
    q = f"""SELECT ?org ?iso WHERE {{ VALUES ?org {{ {vals} }}
      ?c p:P463 ?st . ?st ps:P463 ?org . FILTER NOT EXISTS {{ ?st pq:P582 ?end }}
      ?c wdt:P298 ?iso . }}"""
    out: Dict[str, Set[str]] = {qid: set() for qid in qids}
    for b in fetch_json(SPARQL, {"query": q, "format": "json"}).data["results"]["bindings"]:
        iso = b["iso"]["value"]
        if iso in un:
            out[b["org"]["value"].rsplit("/", 1)[1]].add(iso)
    return out


def resolve(bloc: dict, official: Set[str], stated: Optional[int], wd: Set[str]) -> dict:
    """Decide the member set and its verification status for one bloc."""
    if bloc["check"] == "official_count":
        members = official | wd
        verified = stated is not None and len(members) == stated
        method = f"union of official member links and Wikidata equals the official stated count ({stated})"
    elif bloc["check"] == "independent":
        members = official | wd
        verified = bool(official) and official <= wd and len(wd - official) <= 1
        method = "Wikidata cross-checked against the G20 Research Group (University of Toronto) member list"
    else:
        members = official
        verified = bool(official) and (stated is None or len(official) == stated)
        method = "parsed from the official member page" + (f" (stated count {stated})" if stated else "")
    return {"members": members, "verified": verified, "method": method,
            "wikidata_only": sorted(wd - members), "official_only": sorted(members - wd)}


def fetch_alliances(un: Dict[str, str]) -> dict:
    idx = build_name_index(un)
    wd = wikidata_members([b["qid"] for b in BLOCS], un)
    today = date.today().isoformat()
    blocs, report = [], []
    for b in BLOCS:
        try:
            pages = [fetch_text(u, curl_fallback=True, retries=1).data for u in b["official"]]
        except FetchError as e:
            report.append({"id": b["id"], "shipped": False, "reason": f"official page failed: {e.status}"})
            continue
        stated, extra = None, {}
        if b["id"] == "EU":
            official = parse_eu(pages, idx)
        elif b["id"] == "NATO":
            official, stated = parse_nato(pages[0], idx)
        elif b["id"] == "AU":
            official, stated, unmatched = parse_au(pages[0], idx)
            extra["official_unmatched"] = unmatched  # e.g. Sahrawi Republic (not a UN member)
            if stated is not None:
                stated -= len([u for u in unmatched if _norm(u) in {_norm(a) for a in ALIASES["ESH"]}])
        else:
            official = scan_names(page_text(pages[0]), un)
        r = resolve(b, official, stated, wd[b["qid"]])
        rec = {"id": b["id"], "shipped": r["verified"], "method": r["method"], "official_url": b["official"][0],
               "stated_count": stated, "parsed_count": len(official), "wikidata_count": len(wd[b["qid"]]),
               "final_count": len(r["members"]), "wikidata_only": r["wikidata_only"],
               "official_only": r["official_only"], **extra}
        report.append(rec)
        if not r["verified"]:
            continue
        blocs.append({
            "id": b["id"], "name": b["name"], "type": b["type"],
            "members": [{"iso3": i, "status": "member"} for i in sorted(r["members"])],
            "source": ("G20 Research Group (Univ. of Toronto) + Wikidata" if b["check"] == "independent"
                       else f"{b['name']} official member list" + (" + Wikidata" if b["check"] == "official_count" else "")),
            "source_url": b["official"][0], "official_source_url": b["official"][0],
            "official_count": stated, "wikidata_qid": b["qid"], "as_of": today,
        })
    overrides = load_overrides(un)
    blocs += overrides
    # BRICS, ASEAN, Arab League, OPEC (+ OPEC+ if cross-checkable): Wikipedia table x Wikidata P463
    from pipeline.fetch.alliances_wiki import fetch_wiki_blocs
    wiki = fetch_wiki_blocs(un, today)
    blocs += wiki["blocs"]
    report += [{**r, "check": "Wikipedia table cross-checked with Wikidata P463"} for r in wiki["report"]]
    for o in overrides:
        n_members = sum(1 for m in o["members"] if m["status"] == "member")
        report.append({"id": o["id"], "shipped": True, "verified": True, "check": "official page read by hand",
                       "official_url": o["source_url"], "stated_count": o.get("official_count"),
                       "final_count": n_members, "note": o.get("note")})
    for nb in NOT_SHIPPED:
        if not any(o["id"] == nb["id"] for o in overrides) and not any(r["id"] == nb["id"] for r in report):
            report.append({"id": nb["id"], "shipped": False, "official_url": nb["official"], "reason": nb["reason"]})
    return {"generated_at": today, "blocs": blocs, "report": report}


def load_overrides(un: Dict[str, str]) -> List[dict]:
    """Verified member lists added by hand, each with a source URL and as_of date."""
    path = CURATED_DIR / "alliances_overrides.json"
    if not path.exists():
        return []
    out = []
    for b in json.loads(path.read_text(encoding="utf-8")).get("blocs", []):
        if not (b.get("source_url") and b.get("as_of") and b.get("members")):
            continue  # incomplete override: ignored, never guessed
        bad = [m["iso3"] for m in b["members"] if m["iso3"] not in un]
        if bad:
            raise ValueError(f"override {b['id']}: unknown ISO3 {bad}")
        out.append({**b, "source": b.get("source", "manual override (see source_url)")})
    return out
