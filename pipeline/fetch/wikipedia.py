"""Short country context from Wikipedia (CC BY-SA 4.0). We never write country descriptions ourselves.

1. Wikidata SPARQL maps ISO3 (P298) -> English Wikipedia article title.
2. The Wikipedia REST page-summary API returns the lead extract for each title.
"""

from __future__ import annotations

import time
from typing import Dict, Iterable, List
from urllib.parse import quote, unquote

from pipeline.http import FetchError, fetch_json

SPARQL = "https://query.wikidata.org/sparql"
SUMMARY = "https://en.wikipedia.org/api/rest_v1/page/summary/{title}"
SOURCE = "Wikipedia (CC BY-SA 4.0)"

TITLE_QUERY = """SELECT ?iso ?article WHERE {
 ?c wdt:P298 ?iso .
 ?article schema:about ?c ; schema:isPartOf <https://en.wikipedia.org/> . }"""


def parse_titles(sparql_json: dict, wanted: Iterable[str]) -> Dict[str, str]:
    """ISO3 -> article title, for the wanted ISO3 codes. Raises on ambiguity."""
    wanted = set(wanted)
    out: Dict[str, List[str]] = {}
    for b in sparql_json["results"]["bindings"]:
        iso = b["iso"]["value"]
        if iso in wanted:
            out.setdefault(iso, []).append(unquote(b["article"]["value"].rsplit("/", 1)[1]))
    ambiguous = {k: v for k, v in out.items() if len(set(v)) > 1}
    if ambiguous:
        raise ValueError(f"ISO3 codes mapping to several Wikipedia articles: {ambiguous}")
    return {k: v[0] for k, v in out.items()}


def parse_summary(doc: dict) -> dict:
    return {
        "title": doc.get("title"),
        "extract": doc.get("extract"),
        "url": doc["content_urls"]["desktop"]["page"],
        "as_of": (doc.get("timestamp") or "")[:10] or None,  # last revision of the article
        "source": SOURCE,
    }


def fetch_summaries(isos: Iterable[str]) -> Dict[str, dict]:
    isos = list(isos)
    titles = parse_titles(fetch_json(SPARQL, {"query": TITLE_QUERY, "format": "json"}).data, isos)
    out = {}
    for iso in isos:
        title = titles.get(iso)
        if not title:
            continue
        try:
            res = fetch_json(SUMMARY.format(title=quote(title.replace(" ", "_"), safe="")),
                             retries=5, backoff=2.0)
        except FetchError:
            continue  # shown as "no summary available", never filled in by us
        if not res.from_cache:
            time.sleep(0.3)  # be polite to the Wikimedia REST API (it rate-limits bursts)
        out[iso] = parse_summary(res.data)
    return out
