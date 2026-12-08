"""UN DESA International Migrant Stock 2024 (CC BY 3.0 IGO): diaspora context per country.

For each UN member, from Table 1 (both sexes, mid-2024):
  - emigrants: people born in the country living abroad, total + top destination countries
  - immigrants: people living in the country born abroad, total + top origin countries
Location codes are UN M49; they are mapped to ISO3 with the UN Statistics Division's M49 table.
Only country-level counterparts are listed (regional aggregates are skipped). Counterpart
names are shown as UN DESA writes them. Context only: never part of the score.
"""

from __future__ import annotations

import html as htmllib
import re
from typing import Dict, Iterable, List

from pipeline.config import RAW_DIR
from pipeline.http import download_file, fetch_text
from pipeline.xlsx import iter_rows

URL = ("https://www.un.org/development/desa/pd/sites/www.un.org.development.desa.pd/files/"
       "undesa_pd_2024_ims_stock_by_sex_destination_and_origin.xlsx")
PAGE = "https://www.un.org/development/desa/pd/content/international-migrant-stock"
SOURCE = "UN DESA Population Division, International Migrant Stock 2024"
LICENSE = "CC BY 3.0 IGO"
M49_URL = "https://unstats.un.org/unsd/methodology/m49/overview/"
WORLD = 900
TOP_N = 5

# Table 1 columns (0-based): 1 dest name, 4 dest code, 5 origin name, 6 origin code, 14 = 2024 both sexes
C_DEST_NAME, C_DEST, C_ORIG_NAME, C_ORIG, C_2024 = 1, 4, 5, 6, 14


def parse_m49(page_html: str) -> Dict[int, str]:
    """M49 numeric code -> ISO3, from the English table of the UNSD M49 overview page."""
    start = page_html.find('id = "downloadTableEN"')
    table = page_html[start:page_html.find("</table>", start)]
    out = {}
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", table, re.S):
        cells = [htmllib.unescape(re.sub("<[^>]+>", "", c)).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
        if len(cells) >= 12 and cells[9].isdigit() and re.fullmatch(r"[A-Z]{3}", cells[11]):
            out[int(cells[9])] = cells[11]
    return out


def clean_name(name: str) -> str:
    """UN DESA marks names that have a data note with a trailing '*'."""
    return name.strip().rstrip("*").strip()


def parse_table1(rows: Iterable[Dict[int, str]], m49: Dict[int, str]) -> List[dict]:
    """Flat records {dest, dest_name, orig, orig_name, value} for 2024, codes as ints."""
    out = []
    for r in rows:
        try:
            dest, orig = int(r[C_DEST]), int(r[C_ORIG])
            value = float(r[C_2024])
        except (KeyError, ValueError):
            continue
        out.append({"dest": dest, "dest_name": clean_name(r.get(C_DEST_NAME, "")),
                    "orig": orig, "orig_name": clean_name(r.get(C_ORIG_NAME, "")), "value": value})
    return out


def summarize(records: List[dict], m49: Dict[int, str], universe: Iterable[str], as_of: str) -> Dict[str, dict]:
    iso_to_m49 = {iso: code for code, iso in m49.items()}
    countries = set(m49)  # country-level codes only (no regional aggregates)
    out = {}
    for iso in universe:
        code = iso_to_m49.get(iso)
        if code is None:
            continue
        emig = [r for r in records if r["orig"] == code and r["dest"] in countries and r["dest"] != code]
        immig = [r for r in records if r["dest"] == code and r["orig"] in countries and r["orig"] != code]
        tot_e = next((r["value"] for r in records if r["orig"] == code and r["dest"] == WORLD), None)
        tot_i = next((r["value"] for r in records if r["dest"] == code and r["orig"] == WORLD), None)
        if tot_e is None and tot_i is None:
            continue
        top = lambda rs, key, name: [
            {"name": r[name], "iso3": m49.get(r[key]), "value": int(r["value"])}
            for r in sorted(rs, key=lambda r: -r["value"])[:TOP_N] if r["value"] > 0]
        out[iso] = {"year": 2024,
                    "emigrants_total": int(tot_e) if tot_e is not None else None,
                    "immigrants_total": int(tot_i) if tot_i is not None else None,
                    "top_destinations": top(emig, "dest", "dest_name"),
                    "top_origins": top(immig, "orig", "orig_name"),
                    "source": SOURCE, "source_url": PAGE, "as_of": as_of, "license": LICENSE}
    return out


def fetch_migration(universe: Iterable[str], refresh: bool = False) -> Dict[str, dict]:
    m49_page = fetch_text(M49_URL, refresh=refresh)
    m49 = parse_m49(m49_page.data)
    path = download_file(URL, RAW_DIR / "undesa" / "ims2024.xlsx", refresh)
    from datetime import date
    as_of = date.fromtimestamp(path.stat().st_mtime).isoformat()
    return summarize(parse_table1(iter_rows(path, "Table 1"), m49), m49, list(universe), as_of)
