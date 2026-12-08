"""Current head of state (P35) and head of government (P6) from Wikidata, with start dates.

Shown for context only. Wikidata can lag events, so the UI always shows "per Wikidata,
as of <date>". Statements with an end time (P582) or deprecated rank are ignored.
Ideology (left/right) is deliberately NOT included (CLAUDE.md section 11 scope cut).
"""

from __future__ import annotations

from datetime import date
from typing import Dict, Iterable, List

from pipeline.http import fetch_json

SPARQL = "https://query.wikidata.org/sparql"

QUERY = """SELECT ?iso ?c ?personLabel ?start WHERE {{
  ?c wdt:P31 wd:Q3624078 ; wdt:P298 ?iso ; p:{p} ?st .
  ?st ps:{p} ?person ; wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  FILTER NOT EXISTS {{ ?st pq:P582 ?end }}
  OPTIONAL {{ ?st pq:P580 ?start }}
  SERVICE wikibase:label {{ bd:serviceParam wikibase:language "en". }} }}"""

ROLES = [("P35", "Head of state"), ("P6", "Head of government")]


def parse_leaders(docs: Dict[str, dict], universe: Iterable[str], as_of: str) -> Dict[str, List[dict]]:
    """docs: role label -> SPARQL JSON result."""
    universe = set(universe)
    out: Dict[str, List[dict]] = {}
    seen = set()
    for role, doc in docs.items():
        for b in doc["results"]["bindings"]:
            iso = b["iso"]["value"]
            name = b["personLabel"]["value"]
            if iso not in universe or (iso, role, name) in seen:
                continue
            if name.startswith("Q") and name[1:].isdigit():
                continue  # no English label
            seen.add((iso, role, name))
            out.setdefault(iso, []).append({
                "role": role, "name": name,
                "since": b["start"]["value"][:10] if "start" in b else None,
                "source_url": b["c"]["value"].replace("http://", "https://"),
                "as_of": as_of,
            })
    for rows in out.values():
        rows.sort(key=lambda r: (r["role"] != "Head of state", r["name"]))
    return out


def fetch_leaders(universe: Iterable[str]) -> Dict[str, List[dict]]:
    docs = {}
    for prop, role in ROLES:
        docs[role] = fetch_json(SPARQL, {"query": QUERY.format(p=prop), "format": "json"}, timeout=120).data
    return parse_leaders(docs, universe, date.today().isoformat())
