"""Key facts from Wikidata (CC0): capital (P36), official languages (P37), currency (P38).

Truthy statements (wdt:) are used, so Wikidata's preferred rank wins where it is set.
Shown "per Wikidata, as of <date>" for context; never part of the score.
"""

from __future__ import annotations

from datetime import date
from typing import Dict, Iterable, List

from pipeline.http import fetch_json

SPARQL = "https://query.wikidata.org/sparql"
# Matched on the ISO 3166 code (P298), not "instance of sovereign state": Wikidata types
# Denmark's sovereignty on "Kingdom of Denmark", which would otherwise drop Denmark.
# Labels: English, else Wikidata's language-neutral "mul" label (Wikidata now stores many names,
# e.g. "Oslo", only as "mul" when they are the same in every language).
QUERY = """SELECT ?iso ?c (COALESCE(?en, ?mul) AS ?vLabel) WHERE {{
  ?c wdt:P298 ?iso ; wdt:{p} ?v .
  FILTER NOT EXISTS {{ ?c wdt:P576 ?dissolved }}
  OPTIONAL {{ ?v rdfs:label ?en . FILTER(LANG(?en) = "en") }}
  OPTIONAL {{ ?v rdfs:label ?mul . FILTER(LANG(?mul) = "mul") }}
  FILTER(BOUND(?en) || BOUND(?mul)) }}"""
PROPS = {"capital": "P36", "languages": "P37", "currency": "P38"}


def parse_facts(docs: Dict[str, dict], universe: Iterable[str], as_of: str) -> Dict[str, dict]:
    universe = set(universe)
    out: Dict[str, dict] = {}
    for key, doc in docs.items():
        for b in doc["results"]["bindings"]:
            iso, label = b["iso"]["value"], b["vLabel"]["value"]
            if iso not in universe or (label.startswith("Q") and label[1:].isdigit()):
                continue
            rec = out.setdefault(iso, {"capital": [], "languages": [], "currency": [],
                                       "source": "Wikidata", "source_url": b["c"]["value"].replace("http://", "https://"),
                                       "as_of": as_of})
            if label not in rec[key]:
                rec[key].append(label)
    for rec in out.values():
        for k in PROPS:
            rec[k].sort()
    return out


def fetch_facts(universe: Iterable[str]) -> Dict[str, dict]:
    docs = {k: fetch_json(SPARQL, {"query": QUERY.format(p=p), "format": "json"}, timeout=120).data
            for k, p in PROPS.items()}
    return parse_facts(docs, universe, date.today().isoformat())
