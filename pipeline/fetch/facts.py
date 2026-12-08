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

# Official languages: national level only. Statements qualified with "applies to part" (P518),
# "applies to jurisdiction" (P1001) or "valid in place" (P3005) are regional (e.g. Hawaiian in
# the US, Catalan in Spain, Tatar in Russia) and are dropped. If a country has preferred-rank
# statements, only those are kept. A country with none shows "no official language at national level".
LANG_QUERY = """SELECT ?iso ?c ?rank (COALESCE(?en, ?mul) AS ?vLabel) WHERE {
  ?c wdt:P298 ?iso ; p:P37 ?st .
  FILTER NOT EXISTS { ?c wdt:P576 ?dissolved }
  ?st ps:P37 ?v ; wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  FILTER NOT EXISTS { ?st pq:P518 ?part }
  FILTER NOT EXISTS { ?st pq:P1001 ?jur }
  FILTER NOT EXISTS { ?st pq:P3005 ?place }
  FILTER NOT EXISTS { ?st pq:P582 ?ended }
  OPTIONAL { ?v rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?v rdfs:label ?mul . FILTER(LANG(?mul) = "mul") }
  FILTER(BOUND(?en) || BOUND(?mul)) }"""


# Currency of the metropolitan country only: statements qualified "applies to part" (P518) are
# overseas/territorial (e.g. CFP franc for France); if every statement is qualified (the
# Netherlands), keep the one whose part is the European/metropolitan territory.
CURRENCY_QUERY = """SELECT ?iso ?c (COALESCE(?en, ?mul) AS ?vLabel) (SAMPLE(?partLabel) AS ?part) WHERE {
  ?c wdt:P298 ?iso ; p:P38 ?st .
  FILTER NOT EXISTS { ?c wdt:P576 ?dissolved }
  ?st ps:P38 ?v ; wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank)
  FILTER NOT EXISTS { ?st pq:P582 ?ended }
  OPTIONAL { ?st pq:P518 ?p . ?p rdfs:label ?partLabel . FILTER(LANG(?partLabel) = "en") }
  OPTIONAL { ?v rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?v rdfs:label ?mul . FILTER(LANG(?mul) = "mul") }
  FILTER(BOUND(?en) || BOUND(?mul)) } GROUP BY ?iso ?c ?en ?mul"""


def metropolitan_currency(doc: dict) -> Dict[str, List[str]]:
    by: Dict[str, List[tuple]] = {}
    for b in doc["results"]["bindings"]:
        by.setdefault(b["iso"]["value"], []).append((b["vLabel"]["value"], b.get("part", {}).get("value")))
    out = {}
    for iso, rows in by.items():
        plain = [c for c, part in rows if not part]
        if not plain:
            plain = [c for c, part in rows if part and part.lower().startswith(("european", "metropolitan", "mainland"))]
        out[iso] = sorted(set(plain))
    return out


def national_languages(doc: dict) -> Dict[str, List[str]]:
    """ISO3 -> national-level official languages (preferred rank wins where present)."""
    by: Dict[str, List[tuple]] = {}
    for b in doc["results"]["bindings"]:
        by.setdefault(b["iso"]["value"], []).append((b["vLabel"]["value"], b["rank"]["value"].endswith("PreferredRank")))
    out = {}
    for iso, rows in by.items():
        pref = [l for l, p in rows if p]
        out[iso] = sorted(set(pref or [l for l, _ in rows]))
    return out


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
    universe = list(universe)
    docs = {k: fetch_json(SPARQL, {"query": QUERY.format(p=p), "format": "json"}, timeout=120).data
            for k, p in PROPS.items() if k != "languages"}
    facts = parse_facts({**docs, "languages": {"results": {"bindings": []}}}, universe, date.today().isoformat())
    langs = national_languages(fetch_json(SPARQL, {"query": LANG_QUERY, "format": "json"}, timeout=120).data)
    curr = metropolitan_currency(fetch_json(SPARQL, {"query": CURRENCY_QUERY, "format": "json"}, timeout=120).data)
    for iso, rec in facts.items():
        rec["languages"] = langs.get(iso, [])
        if iso in curr:
            rec["currency"] = curr[iso]
            rec["currency_scope"] = "metropolitan country only (territory currencies left out)"
        rec["languages_scope"] = "national level (Wikidata P37 without regional qualifiers)"
    return facts
