"""Build data/curated/un_members.json: the country universe that gets scored.

Authority: the UN's own member-states page (193 members). Names are matched to
ISO 3166-1 alpha-3 codes through the World Bank country list; the few UN names
that differ from World Bank names are mapped explicitly below.

Run:  python -m pipeline.fetch.un_members
"""

from __future__ import annotations

import html
import json
import re
import unicodedata
from datetime import date
from typing import Dict, List

from pipeline.config import CURATED_DIR
from pipeline.http import fetch_json, fetch_text

UN_URL = "https://www.un.org/en/about-us/member-states"
WB_COUNTRIES_URL = "https://api.worldbank.org/v2/country"

# UN official names that do not match a World Bank country name after normalization.
# These are the standard ISO 3166-1 alpha-3 codes for each member state.
UN_NAME_TO_ISO3 = {
    "Bolivia (Plurinational State of)": "BOL",
    "China (the People's Republic of)": "CHN",
    "Congo": "COG",
    "Democratic People's Republic of Korea": "PRK",
    "Gambia (Republic of The)": "GMB",
    "Iran (Islamic Republic of)": "IRN",
    "Lao People’s Democratic Republic": "LAO",
    "Micronesia (Federated States of)": "FSM",
    "Netherlands (Kingdom of the)": "NLD",
    "Republic of Korea": "KOR",
    "Republic of Moldova": "MDA",
    "United Kingdom of Great Britain and Northern Ireland": "GBR",
    "United Republic of Tanzania": "TZA",
    "United States of America": "USA",
    "Venezuela, Bolivarian Republic of": "VEN",
    # World Bank short names differ ("Congo, Dem. Rep.", "Egypt, Arab Rep.", "St. Lucia", ...)
    "Democratic Republic of the Congo": "COD",
    "Egypt": "EGY",
    "Kyrgyzstan": "KGZ",
    "Saint Kitts and Nevis": "KNA",
    "Saint Lucia": "LCA",
    "Saint Vincent and the Grenadines": "VCT",
    "Slovakia": "SVK",
    "Somalia": "SOM",
    "Yemen": "YEM",
}


def norm_name(name: str) -> str:
    ascii_ = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", ascii_)


def parse_un_page(page_html: str) -> List[Dict[str, str]]:
    """Return [{name, admitted}] for each member-state card on the UN page."""
    out = []
    for card in page_html.split("box-shadow h-md-250 country")[1:]:
        m = re.search(r"<h2[^>]*>(.*?)</h2>", card, re.S)
        if not m:
            continue
        name = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip()
        adm = re.search(r"Date of Admission:\s*(\d{2})-(\d{2})-(\d{4})", card)
        admitted = f"{adm.group(3)}-{adm.group(2)}-{adm.group(1)}" if adm else None
        out.append({"name": name, "admitted": admitted})
    return out


def match_iso3(members: List[Dict[str, str]], wb_countries: List[dict]) -> List[Dict[str, str]]:
    """Attach ISO3 to each UN member. Raises if any name cannot be matched."""
    wb = {norm_name(c["name"]): c["id"] for c in wb_countries if c["region"]["id"] != "NA"}
    wb_ids = set(wb.values())
    out, unmatched = [], []
    for m in members:
        iso = UN_NAME_TO_ISO3.get(m["name"]) or wb.get(norm_name(m["name"]))
        if not iso:
            unmatched.append(m["name"])
            continue
        if iso not in wb_ids:
            raise ValueError(f"Mapped ISO3 {iso} for {m['name']!r} is not a World Bank country")
        out.append({**m, "iso3": iso})
    if unmatched:
        raise ValueError(f"UN member names with no ISO3 match: {unmatched}")
    return out


def build() -> dict:
    page = fetch_text(UN_URL, refresh=True)
    wb = fetch_json(WB_COUNTRIES_URL, {"format": "json", "per_page": 400})
    members = match_iso3(parse_un_page(page.data), wb.data[1])
    isos = [m["iso3"] for m in members]
    if len(set(isos)) != len(isos):
        raise ValueError("Duplicate ISO3 codes in UN member list")
    return {
        "source": UN_URL,
        "as_of": date.today().isoformat(),
        "note": "UN member states as listed on the UN website. ISO3 matched via the World "
                "Bank country list, with explicit mappings in pipeline/fetch/un_members.py.",
        "count": len(members),
        "members": sorted(members, key=lambda m: m["iso3"]),
    }


def main() -> None:
    out = build()
    path = CURATED_DIR / "un_members.json"
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {out['count']} UN members to {path}")


if __name__ == "__main__":
    main()
