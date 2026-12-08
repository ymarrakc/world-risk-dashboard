"""Sanctions and arms embargoes, as published by the sanctioning authorities themselves.

Senders and sources (all fetched, none hand-typed):
- EU and UN: the EU Sanctions Map API (www.sanctionsmap.eu), which lists every EU
  restrictive-measures regime and every UN Security Council regime the EU implements,
  with the country concerned, the measures (incl. arms embargoes) and legal acts.
- USA: the OFAC "Sanctions Programs and Country Information" page.
- UK: the GOV.UK collection "UK sanctions regimes under the Sanctions Act".

Neutrality rules (METHODOLOGY.md section 8):
- A relation means "sanctions regime of SENDER concerning COUNTRY", using the source's
  own country assignment. Nothing is labelled justified or unjustified.
- Regimes whose own title says the country concerned is the *injured party*, or that are
  not restrictive measures on the country (e.g. the EU blocking statute), are excluded by
  a mechanical text rule (EXCLUDE_PATTERNS). Excluded regimes are reported, not dropped silently.
- Thematic regimes (terrorism, cyber, human rights, ...) have no country and are not drawn.
"""

from __future__ import annotations

import html as htmllib
import re
from datetime import date
from typing import Dict, List, Optional, Tuple

from pipeline.http import fetch_json, fetch_text

EU_API = "https://www.sanctionsmap.eu/api/v1/regime"
EU_REGIME_URL = "https://www.sanctionsmap.eu/#/main/details/{id}/"
OFAC_URL = "https://ofac.treasury.gov/sanctions-programs-and-country-information"
UK_URL = "https://www.gov.uk/government/collections/uk-sanctions-regimes-under-the-sanctions-act"

EU_SOURCE = "EU Sanctions Map (Council of the EU)"
OFAC_SOURCE = "US Treasury, OFAC"
UK_SOURCE = "UK Government (FCDO / OFSI)"

# Text patterns in a regime's own title meaning the country named is NOT the target.
EXCLUDE_PATTERNS = [
    (r"extra-territorial application", "protects against a third country's laws; not measures on the country"),
    (r"Prohibiting the satisfying of certain claims", "legacy claims protection; not current measures on the country"),
    (r"Misappropriation of state funds", "targets persons who misappropriated the country's funds; the country is the injured party"),
    (r"territorial integrity|illegal annexation|illegal recognition|occupation or annexation",
     "responds to actions against the country; the country is the injured party"),
    (r"destabilising the Republic of", "responds to actions against the country; the country is the injured party"),
    (r"Latinscript|Latin-script", "responds to actions against schools in the country; the country is the injured party"),
    (r"terrorist bombing|Assassination", "targets persons involved in a specific attack in the country"),
]

ARMS_MEASURES = {"Arms export", "Arms embargo", "Arms import"}

# OFAC programs whose name designates a single country concerned.
# Programs not listed here are thematic / multi-country (reported as such, not drawn).
OFAC_PROGRAM_TO_ISO3 = {
    "russia-related-sanctions": "RUS",
    "russian-harmful-foreign-activities-sanctions": "RUS",
    "iran-sanctions": "IRN",
    "north-korea-sanctions": "PRK",
    "cuba-sanctions": "CUB",
    "venezuela-related-sanctions": "VEN",
    "afghanistan-related-sanctions": "AFG",
    "belarus-sanctions": "BLR",
    "burma": "MMR",
    "central-african-republic-sanctions": "CAF",
    "chinese-military-companies-sanctions": "CHN",
    "hong-kong-related-sanctions": "CHN",
    "democratic-republic-of-the-congo-related-sanctions": "COD",
    "iraq-related-sanctions": "IRQ",
    "lebanon-related-sanctions": "LBN",
    "libya-sanctions": "LBY",
    "mali-related-sanctions": "MLI",
    "nicaragua-related-sanctions": "NIC",
    "paarss": "SYR",
    "somalia-sanctions": "SOM",
    "south-sudan-related-sanctions": "SSD",
    "sudan-and-darfur-sanctions": "SDN",
    "yemen-related-sanctions": "YEM",
}
OFAC_NOT_COUNTRY = {
    "counter-narcotics-trafficking-sanctions", "sanctions-related-to-significant-malicious-cyber-enabled-activities",
    "balkans-related-sanctions", "counter-terrorism-sanctions",
    "countering-americas-adversaries-through-sanctions-act-related-sanctions",
    "foreign-interference-in-a-united-states-election-sanctions", "global-magnitsky-sanctions",
    "hostages-and-wrongfully-detained-us-nationals-sanctions",
    "international-criminal-court-related-sanctions", "the-magnitsky-sanctions",
    "non-proliferation-sanctions", "rough-diamond-trade-controls", "transnational-criminal-organizations",
    # Ukraine is the injured party; Russia is covered by the two Russia programs above.
    "ukraine-russia-related-sanctions",
}

# UK regime names (as in "X sanctions: guidance") that designate a country concerned.
UK_NAME_TO_ISO3 = {
    "Afghanistan": "AFG", "Republic of Belarus": "BLR", "Bosnia and Herzegovina": "BIH",
    "Central African Republic": "CAF", "Democratic Republic of the Congo": "COD",
    "Democratic People's Republic of Korea": "PRK", "Guinea": "GIN", "Republic of Guinea-Bissau": "GNB",
    "Haiti": "HTI", "Iran": "IRN", "Iran nuclear": "IRN", "Iraq": "IRQ", "Lebanon": "LBN",
    "Libya": "LBY", "Mali": "MLI", "Myanmar": "MMR", "Nicaragua": "NIC", "Russia": "RUS",
    "Somalia": "SOM", "South Sudan": "SSD", "Sudan": "SDN", "Syria": "SYR",
    "Syria cultural property": "SYR", "Venezuela": "VEN", "Yemen": "YEM", "Zimbabwe": "ZWE",
}


def excluded_reason(title: str) -> Optional[str]:
    for pattern, reason in EXCLUDE_PATTERNS:
        if re.search(pattern, title, re.I):
            return reason
    return None


def _alpha2_to_iso3(code2: str, a2map: Dict[str, str]) -> Optional[str]:
    return a2map.get(code2.upper()) if code2 else None


def parse_eu_map(doc: dict, a2map: Dict[str, str], as_of: str) -> Tuple[List[dict], List[dict]]:
    """Return (relations, excluded) from the EU Sanctions Map regime list."""
    relations, excluded = [], []
    for reg in doc["data"]:
        country = (reg.get("country") or {}).get("data") or {}
        title = " ".join((reg.get("specification") or "").split())
        if not country.get("code"):
            continue  # thematic regime (terrorism, cyber, human rights, ...)
        iso3 = _alpha2_to_iso3(country["code"], a2map)
        reason = excluded_reason(title)
        if reason or iso3 is None:
            excluded.append({"source": EU_SOURCE, "id": reg["id"], "country": country.get("title"),
                             "title": title, "reason": reason or "country code not recognised"})
            continue
        adopted = (reg.get("adopted_by") or {}).get("data", {}).get("title", "")
        senders = [s for s in ("UN", "EU") if s in adopted]
        measure_types = {(m.get("type") or {}).get("data", {}).get("title")
                         for m in (reg.get("measures") or {}).get("data", [])}
        url = EU_REGIME_URL.format(id=reg["id"])
        legal = [la.get("url") for la in (reg.get("legal_acts") or {}).get("data", []) if la.get("url")]
        for sender in senders:
            base = {"from": sender, "to": iso3, "status": "active", "start": None, "end": None,
                    "title": title, "source": EU_SOURCE, "source_url": url, "as_of": as_of,
                    "legal_acts": legal[:3]}
            subtype = "un_security_council" if sender == "UN" else "eu_restrictive_measures"
            relations.append({**base, "id": f"eu-{reg['id']}-{sender}-sanction", "type": "sanction",
                              "subtype": subtype})
            if measure_types & ARMS_MEASURES:
                relations.append({**base, "id": f"eu-{reg['id']}-{sender}-embargo", "type": "embargo",
                                  "subtype": "arms", "title": f"Arms embargo: {title}"})
    return relations, excluded


def parse_ofac(page_html: str, as_of: str) -> Tuple[List[dict], List[dict], List[str]]:
    """Return (relations, excluded, unclassified program slugs)."""
    relations, excluded, unclassified = [], [], []
    seen = set()
    for href, text in re.findall(
            r'<a[^>]+href="/sanctions-programs-and-country-information/([^"#?/]+)"[^>]*>(.*?)</a>', page_html, re.S):
        name = htmllib.unescape(re.sub(r"<[^>]+>", "", text)).strip()
        if not name or href in seen:
            continue
        seen.add(href)
        if href in OFAC_PROGRAM_TO_ISO3:
            relations.append({
                "id": f"ofac-{href}", "from": "USA", "to": OFAC_PROGRAM_TO_ISO3[href], "type": "sanction",
                "subtype": "ofac_program", "status": "active", "start": None, "end": None, "title": name,
                "source": OFAC_SOURCE, "source_url": f"{OFAC_URL}/{href}", "as_of": as_of})
        elif href in OFAC_NOT_COUNTRY:
            excluded.append({"source": OFAC_SOURCE, "id": href, "title": name,
                             "reason": "thematic or multi-country program (no single country concerned)"})
        else:
            unclassified.append(href)
    return relations, excluded, unclassified


def parse_uk(page_html: str, as_of: str) -> Tuple[List[dict], List[dict], List[str]]:
    relations, excluded, unclassified = [], [], []
    for href, text in re.findall(r'<a[^>]+href="(/government/publications/[^"#?]+)"[^>]*>(.*?)</a>', page_html, re.S):
        name = htmllib.unescape(re.sub(r"<[^>]+>", "", text)).strip()
        m = re.match(r"^(.*?) [Ss]anctions: guidance$", name)
        if not m:
            continue
        regime = m.group(1).strip()
        url = "https://www.gov.uk" + href
        if regime in UK_NAME_TO_ISO3:
            relations.append({
                "id": f"uk-{href.rsplit('/', 1)[-1]}", "from": "GBR", "to": UK_NAME_TO_ISO3[regime],
                "type": "sanction", "subtype": "uk_sanctions_regime", "status": "active", "start": None,
                "end": None, "title": f"UK {regime} sanctions regime", "source": UK_SOURCE,
                "source_url": url, "as_of": as_of})
        elif excluded_reason(regime) or not any(c.isupper() for c in regime[:1]) or regime.split()[0] in {
                "Chemical", "Counter-terrorism", "Cyber", "Global", "ISIL", "Unauthorised"}:
            excluded.append({"source": UK_SOURCE, "id": href, "title": f"{regime} sanctions",
                             "reason": excluded_reason(regime) or "thematic regime (no single country concerned)"})
        else:
            unclassified.append(regime)
    return relations, excluded, unclassified


def fetch_sanctions(a2map: Dict[str, str]) -> dict:
    today = date.today().isoformat()
    eu = fetch_json(EU_API)
    ofac = fetch_text(OFAC_URL)
    uk = fetch_text(UK_URL)
    rel_eu, exc_eu = parse_eu_map(eu.data, a2map, eu.fetched_at[:10])
    rel_us, exc_us, unc_us = parse_ofac(ofac.data, ofac.fetched_at[:10])
    rel_uk, exc_uk, unc_uk = parse_uk(uk.data, uk.fetched_at[:10])
    return {
        "relations": rel_eu + rel_us + rel_uk,
        "excluded": exc_eu + exc_us + exc_uk,
        "unclassified": {"OFAC": unc_us, "UK": unc_uk},
        "sources": [
            {"name": EU_SOURCE, "url": EU_API, "as_of": eu.fetched_at[:10], "license": "© European Union; reuse authorised with acknowledgement"},
            {"name": OFAC_SOURCE, "url": OFAC_URL, "as_of": ofac.fetched_at[:10], "license": "US government work (public domain)"},
            {"name": UK_SOURCE, "url": UK_URL, "as_of": uk.fetched_at[:10], "license": "Open Government Licence v3.0"},
        ],
        "fetched": today,
    }
