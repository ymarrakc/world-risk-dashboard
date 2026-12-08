"""Sub-national population density from official statistics offices (US and Canada only).

- United States: US Census Bureau, 2020 Census apportionment data, "Resident Population
  Density" per state (people per square mile of land area). Converted to people per km²
  by dividing by 2.589988 (km² per sq mi); the published per-sq-mi figure is kept.
- Canada: Statistics Canada table 98-10-0001-01 (Census 2021): population and land area
  (km²) per province/territory. Density = population / land area, checked against the
  density StatCan publishes (rounded to 0.1).

No other country gets sub-national density: no source of the same standing was available
as a ready table (see DATA_SOURCES.md). Nothing is estimated or interpolated.
"""

from __future__ import annotations

import csv
import io
import unicodedata
import zipfile
from typing import Dict

from pipeline.config import RAW_DIR
from pipeline.http import download_file, fetch_json, fetch_text

SQMI_PER_KM2 = 2.589988  # 1 sq mi = 2.589988 km²

US_URL = "https://www2.census.gov/programs-surveys/decennial/2020/data/apportionment/apportionment.csv"
US_PAGE = "https://www.census.gov/data/tables/2020/dec/2020-apportionment-data.html"
US_SOURCE = "US Census Bureau, 2020 Census (apportionment data: resident population density)"
CA_WDS = "https://www150.statcan.gc.ca/t1/wds/rest/getFullTableDownloadCSV/98100001/en"
CA_PAGE = "https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810000101"
CA_SOURCE = "Statistics Canada, Table 98-10-0001-01 (Census 2021)"


def norm(name: str) -> str:
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return " ".join(s.replace("-", " ").split())


def _num(s: str) -> float:
    return float(s.replace(",", "").strip())


def parse_us(text: str) -> Dict[str, dict]:
    out = {}
    for r in csv.DictReader(io.StringIO(text)):
        if r["Geography Type"] != "State" or r["Year"] != "2020":
            continue
        per_sqmi = _num(r["Resident Population Density"])
        out[norm(r["Name"])] = {
            "name": r["Name"], "population": int(_num(r["Resident Population"])),
            "density_km2": round(per_sqmi / SQMI_PER_KM2, 2),
            "published": f"{per_sqmi:g} per sq mi", "year": 2020,
        }
    return out


def parse_ca(text: str) -> Dict[str, dict]:
    rows = list(csv.reader(io.StringIO(text.lstrip("﻿"))))
    head = rows[0]
    i_geo = head.index("GEO")
    i_pop = next(i for i, h in enumerate(head) if h.startswith("Population and dwelling counts (11): Population, 2021"))
    i_area = next(i for i, h in enumerate(head) if "Land area in square kilometres, 2021" in h)
    i_den = next(i for i, h in enumerate(head) if "Population density per square kilometre, 2021" in h)
    out = {}
    for r in rows[1:]:
        if len(r) <= i_den or not r[i_geo] or r[i_geo] == "Canada":
            continue
        pop, area = _num(r[i_pop]), _num(r[i_area])
        out[norm(r[i_geo])] = {
            "name": r[i_geo], "population": int(pop), "land_area_km2": area,
            "density_km2": round(pop / area, 2), "published": f"{_num(r[i_den]):g} per km²", "year": 2021,
        }
    return out


def fetch_us(as_of: str) -> dict:
    res = fetch_text(US_URL)
    return {"source": US_SOURCE, "source_url": US_PAGE, "data_url": US_URL, "as_of": res.fetched_at[:10],
            "year": 2020, "by_name": parse_us(res.data)}


def fetch_ca(as_of: str) -> dict:
    meta = fetch_json(CA_WDS)
    zpath = download_file(meta.data["object"], RAW_DIR / "statcan" / "98100001-eng.zip")
    with zipfile.ZipFile(zpath) as z:
        text = z.read("98100001.csv").decode("utf-8")
    return {"source": CA_SOURCE, "source_url": CA_PAGE, "data_url": meta.data["object"], "as_of": meta.fetched_at[:10],
            "year": 2021, "by_name": parse_ca(text)}


def fetch_density(as_of: str) -> Dict[str, dict]:
    """ISO3 -> density table for the countries with an official sub-national source."""
    return {"USA": fetch_us(as_of), "CAN": fetch_ca(as_of)}
