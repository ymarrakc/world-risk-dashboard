"""Conflict & sanctions pillar indicators, computed for every UN member.

These are counts over sources that are complete for what they cover (UCDP covers all
countries; the sanctions sources list every regime of their sender; the WTO list is every
dispute), so a country absent from them has a true zero, not missing data.
"""

from __future__ import annotations

from typing import Dict, Iterable, List, Mapping, Set

import pandas as pd

from pipeline.config import EMBARGO_POINTS, SANCTION_POINTS
from pipeline.fetch.ucdp import SOURCE as UCDP_SOURCE, SOURCE_URL as UCDP_URL, ucdp_name_to_iso3


def expand(code: str, blocs: Mapping[str, Iterable[str]]) -> Set[str]:
    """A bloc sender/party (e.g. "EU") stands for its member states."""
    return set(blocs[code]) if code in blocs else {code}


def yearly_fatalities(events: pd.DataFrame, un_names: Dict[str, str], universe: Iterable[str],
                      start: int, end: int) -> Dict[str, List[List[int]]]:
    d = events[(events["year"] >= start) & (events["year"] <= end)].copy()
    d["iso3"] = d["country"].map(lambda n: ucdp_name_to_iso3(n, un_names))
    g = d.dropna(subset=["iso3"]).groupby(["iso3", "year"])["best"].sum()
    return {iso: [[y, int(g.get((iso, y), 0))] for y in range(start, end + 1)] for iso in universe}


def points(senders: Iterable[str], table: Mapping[str, int]) -> int:
    """Severity points of a set of senders (UN counts double: it binds every UN member)."""
    return int(sum(table.get(s, 1) for s in set(senders)))


def conflict_records(universe: Iterable[str], ucdp_summary: dict, fatality_history: Dict[str, list],
                     ucdp_as_of: str, relations: List[dict], bloc_members: Mapping[str, Iterable[str]],
                     run_year: int, sanctions_as_of: str, trade_as_of: str,
                     neighbours: Mapping[str, dict] = None, borders_source: str = "") -> Dict[str, Dict[str, dict]]:
    """Return {indicator_id: {iso3: record}} with the same record shape as macro indicators."""
    universe = list(universe)
    senders: Dict[str, Set[str]] = {i: set() for i in universe}
    embargo_senders: Dict[str, Set[str]] = {i: set() for i in universe}
    disputes: Dict[str, Set[str]] = {i: set() for i in universe}

    for r in relations:
        if r["status"] != "active":
            continue
        if r["type"] == "sanction" and r["to"] in senders:
            senders[r["to"]].add(r["from"])
        elif r["type"] == "embargo" and r["to"] in embargo_senders:
            embargo_senders[r["to"]].add(r["from"])
        elif r["type"] == "trade_dispute":
            case = r["id"].split("-")[1]  # "wto-DS543-CHN-USA" -> "DS543"
            for party in expand(r["from"], bloc_members) | expand(r["to"], bloc_members):
                if party in disputes:
                    disputes[party].add(case)

    def rec(value, source, url, code, as_of, year, history=None):
        return {"value": float(value), "year": year, "source": source, "source_url": url,
                "source_code": code, "as_of": as_of, "stale": False, "fallback": False,
                "history": history or [], "detail": None}

    year = ucdp_summary["year"]
    out: Dict[str, Dict[str, dict]] = {k: {} for k in
                                       ("conflict_fatalities", "neighbor_fatalities", "sanctions_senders",
                                        "arms_embargo_senders", "trade_disputes")}
    for iso in universe:
        pc = ucdp_summary["per_country"][iso]
        out["conflict_fatalities"][iso] = rec(pc["fatalities"], UCDP_SOURCE, UCDP_URL, "GED best estimate",
                                              ucdp_as_of, year, fatality_history.get(iso))
        if neighbours is not None:
            nb = neighbours[iso]
            r = rec(nb["value"], f"{UCDP_SOURCE} × {borders_source}", UCDP_URL, "sum over land neighbours",
                    ucdp_as_of, year)
            r["detail"] = nb["conflicted"]
            out["neighbor_fatalities"][iso] = r
        r = rec(points(senders[iso], SANCTION_POINTS), "EU Sanctions Map; US Treasury OFAC; UK Government",
                "https://www.sanctionsmap.eu/", "severity points: UN 2, EU/USA/GBR 1", sanctions_as_of, run_year)
        r["detail"] = sorted(senders[iso])
        out["sanctions_senders"][iso] = r
        r = rec(points(embargo_senders[iso], EMBARGO_POINTS), "EU Sanctions Map (UN and EU arms embargoes)",
                "https://www.sanctionsmap.eu/", "severity points: UN 2, EU 1", sanctions_as_of, run_year)
        r["detail"] = sorted(embargo_senders[iso])
        out["arms_embargo_senders"][iso] = r
        r = rec(len(disputes[iso]), "WTO dispute settlement", "https://www.wto.org/english/tratop_e/dispu_e/dispu_status_e.htm",
                "active disputes since 2018", trade_as_of, run_year)
        r["detail"] = sorted(disputes[iso])
        out["trade_disputes"][iso] = r
    if neighbours is None:
        del out["neighbor_fatalities"]
    return out
