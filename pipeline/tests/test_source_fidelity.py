"""Source fidelity (CLAUDE.md section 10): for 5 spot-check countries, every scored value in the
shipped output must exactly equal the value fetched directly (cache bypassed) from the source API.

Needs network, so it is marked `live` and skipped by default:  pytest -m live
"""

from __future__ import annotations

import json

import pytest

from pipeline.config import OUTPUT_DIR, SCORED_INDICATORS
from pipeline.countries import normalize_iso3
from pipeline.http import fetch_json

pytestmark = pytest.mark.live

SPOT_CHECK = ["USA", "BRA", "NGA", "IND", "DEU"]
WB_COUNTRY_API = "https://api.worldbank.org/v2/country/{iso}/indicator/{code}"
IMF_COUNTRY_API = "https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.RES/WEO/+/{iso}.{code}.A"


def direct_value(source: str, code: str, iso: str, year: int):
    if source == "IMF, World Economic Outlook":
        doc = fetch_json(IMF_COUNTRY_API.format(iso=iso, code=code), use_cache=False,
                         headers={"Accept": "application/vnd.sdmx.data+json"}).data
        st = doc["data"]["structures"][0]
        years = [int(v["value"]) for v in st["dimensions"]["observation"][0]["values"]]
        (series,) = doc["data"]["dataSets"][0]["series"].values()
        for idx, obs in series["observations"].items():
            if years[int(idx)] == year:
                return float(obs[0])
        return None
    params = {"format": "json", "date": str(year)}
    if "Governance" in source:
        params["source"] = 3
    page = fetch_json(WB_COUNTRY_API.format(iso=iso, code=code), params, use_cache=False).data
    rows = [r for r in page[1] or [] if normalize_iso3(r["countryiso3code"]) == iso]
    return float(rows[0]["value"]) if rows and rows[0]["value"] is not None else None


@pytest.fixture(scope="module")
def output():
    data = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))
    return {c["iso3"]: c for c in data["countries"]}


@pytest.mark.parametrize("iso", SPOT_CHECK)
@pytest.mark.parametrize("ind", [i for i in SCORED_INDICATORS if i["source"] != "derived"], ids=lambda i: i["id"])
def test_value_matches_source_exactly(output, iso, ind):
    rec = output[iso]["indicators"][ind["id"]]
    if rec is None:
        pytest.skip(f"{iso} has no {ind['id']} in output (missing is allowed, filling is not)")
    direct = direct_value(rec["source"], rec["source_code"], iso, rec["year"])
    assert direct == rec["value"], f"{iso} {ind['id']} {rec['year']}: output {rec['value']} != source {direct}"
