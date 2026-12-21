"""Replays: curated events, observed series, the descriptive figures and the promise that nothing else changes."""

from __future__ import annotations

import ast
import json
import math
import re
import subprocess
from datetime import date, timedelta
from pathlib import Path

import pytest

from pipeline import replays as rp
from pipeline.config import CURATED_DIR, OUTPUT_DIR, REPO_ROOT

OUT = OUTPUT_DIR / "replays" / "replays.json"
BEFORE_FEATURE = "696067e"  # last commit before Replays (Currencies step 6)


@pytest.fixture(scope="module")
def curated() -> dict:
    return json.loads((CURATED_DIR / "replays.json").read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def doc() -> dict:
    return json.loads(OUT.read_text(encoding="utf-8"))


# ---- curated events ----------------------------------------------------------------------------------------------
CHOKE_IDS = {c["id"] for c in json.loads((OUTPUT_DIR / "chokepoints.json").read_text(encoding="utf-8"))["chokepoints"]}
TOKEN = {"cp": re.compile(r"^cp\.([A-Za-z0-9:_]+)\.(\d{1,3})$"), "node": re.compile(r"^node\.[A-Za-z0-9:_]+$"),
         "cut": re.compile(r"^cut\.[A-Za-z0-9:_]+\.[A-Za-z0-9:_]+$"), "sanc": re.compile(r"^sanc\.[A-Za-z0-9:_]+$")}


def scenario_ok(s: str) -> bool:
    """The grammar of web/src/disruption.ts decodeScenario, strictly: every token must decode (none silently dropped),
    and chokepoints must exist. (The web test also runs the real decoder on these strings.)"""
    for tok in s.split("~"):
        kind = tok.split(".")[0]
        m = TOKEN.get(kind) and TOKEN[kind].match(tok)
        if not m:
            return False
        if kind == "cp" and (m.group(1) not in CHOKE_IDS or not 0 < int(m.group(2)) <= 100):
            return False
    return True


def test_every_replay_has_id_title_start_sources_and_a_valid_scenario(curated):
    ids = [r["id"] for r in curated["replays"]]
    assert ids == ["ever_given", "red_sea", "panama_drought", "gas_2022"] and len(set(ids)) == len(ids)
    for r in curated["replays"]:
        assert re.match(r"^[a-z0-9_]+$", r["id"]) and r["title"] and r["summary"] and r["summary_source"].startswith("https://")
        date.fromisoformat(r["start"])
        assert r["end"] is None or date.fromisoformat(r["end"]) >= date.fromisoformat(r["start"])
        assert r["sources"] and all(s["url"].startswith("https://") and s["title"] and date.fromisoformat(s["as_of"]) for s in r["sources"])
        assert r["scenario"] is None or scenario_ok(r["scenario"]), r["scenario"]
        assert r["model_assumption"]


def test_scenarios_match_the_existing_presets(curated):
    by = {r["id"]: r["scenario"] for r in curated["replays"]}
    assert by["ever_given"] == "cp.suez.100"
    assert by["red_sea"] == "cp.bab_el_mandeb.100~cp.suez.100"     # the red_sea preset, as encodeScenario writes it
    assert by["panama_drought"] == "cp.panama.50"                     # the panama preset
    assert by["gas_2022"] is None                                     # no gas-only cut in the model
    gas = next(r for r in curated["replays"] if r["id"] == "gas_2022")
    assert "No model estimate for this replay; observed data only." in gas["model_assumption"]


def test_scenario_grammar_rejects_bad_strings():
    assert not scenario_ok("cp.atlantis.100") and not scenario_ok("cp.suez.150") and not scenario_ok("cp.suez") and not scenario_ok("bogus")


def test_neutral_wording(curated):
    text = json.dumps(curated).lower()
    for w in ("aggression", "justified", "unjustified", "terror", "rogue", "regime"):
        assert w not in text, w


def test_confirmed_and_corrected_dates(curated):
    by = {r["id"]: r for r in curated["replays"]}
    assert (by["ever_given"]["start"], by["ever_given"]["end"]) == ("2021-03-23", "2021-03-29")
    assert (by["red_sea"]["start"], by["red_sea"]["end"]) == ("2023-12-16", None)                 # PortWatch event 1000000
    assert (by["panama_drought"]["start"], by["panama_drought"]["end"]) == ("2023-11-03", "2024-08-05")  # PortWatch event 1000001


# ---- observed series -------------------------------------------------------------------------------------------------
def test_series_cover_the_window_or_list_the_gaps(doc):
    for r in doc["replays"]:
        o = r["observed_data"]
        if o["kind"] != "portwatch":
            continue
        start, end = date.fromisoformat(o["from"]), date.fromisoformat(o["to"])
        assert o["dates"] == [(start + timedelta(days=i)).isoformat() for i in range((end - start).days + 1)]
        assert start == date.fromisoformat(r["start"]) - timedelta(days=o["window_before_days"])
        if r["end"]:
            assert end <= date.fromisoformat(r["end"]) + timedelta(days=o["window_after_days"])
        else:
            assert o["to"] == doc["portwatch_latest"]
        assert set(o["series"]) == set(r["observed"]["chokepoints"])
        for s in o["series"].values():
            assert len(s["n_total"]) == len(o["dates"]) == len(s["capacity_dwt"])
            assert s["gaps"] == [d for d, v in zip(o["dates"], s["n_total"]) if v is None]
            assert all(v is None or (isinstance(v, (int, float)) and v >= 0) for v in s["n_total"])


def test_no_nan_in_the_output():
    raw = OUT.read_text(encoding="utf-8")
    assert "NaN" not in raw and "Infinity" not in raw
    json.loads(raw)


def test_gas_series_cover_2021_to_2023(doc):
    o = next(r for r in doc["replays"] if r["id"] == "gas_2022")["observed_data"]
    assert o["months"][0] == "2021-01" and o["months"][-1] == "2023-12" and len(o["months"]) == 36
    assert [r["month"] for r in o["eu27"]] == o["months"]
    assert o["unit"] == "million cubic metres" and "extra-EU" in o["denominator"]


# ---- the figures ------------------------------------------------------------------------------------------------------
def test_change_math_on_a_fixture_excludes_missing_days():
    # 4 baseline days before 2024-01-05: 100, None (missing), 80, 120 -> mean of the 3 days with data = 100 (not 75)
    dates = ["2024-01-01", "2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-06", "2024-01-07"]
    vals = [100, None, 80, 120, 40, None, 60]
    b = rp.baseline(dates, vals, "2024-01-05", days=4)
    assert b["mean"] == pytest.approx(100.0) and b["days_with_data"] == 3 and (b["from"], b["to"]) == ("2024-01-01", "2024-01-04")
    e = rp.event_average(dates, vals, "2024-01-05", "2024-01-07")
    assert e["mean"] == pytest.approx(50.0) and e["days_with_data"] == 2      # (40 + 60) / 2, the missing day excluded
    assert rp.change_pct(e["mean"], b["mean"]) == pytest.approx(-50.0)        # (50 - 100) / 100


def test_ongoing_event_uses_the_latest_90_days():
    start = date(2024, 1, 1)
    dates = [(start + timedelta(days=i)).isoformat() for i in range(200)]
    vals = [10.0] * 110 + [20.0] * 90
    e = rp.event_average(dates, vals, "2024-01-01", None)
    assert e["label"] == "ongoing: latest 90 days" and e["mean"] == pytest.approx(20.0) and e["days_with_data"] == 90
    assert e["to"] == dates[-1] and e["from"] == dates[-90]


def test_change_is_null_without_a_baseline():
    assert rp.change_pct(10, None) is None and rp.change_pct(None, 10) is None and rp.change_pct(10, 0) is None


def test_shipping_figures_in_the_file_recompute(doc):
    for r in doc["replays"]:
        if r["observed_data"]["kind"] != "portwatch":
            continue
        o = r["observed_data"]
        for cid, f in r["figures"].items():
            b = rp.baseline(o["dates"], o["series"][cid]["n_total"], r["start"], 90)
            e = rp.event_average(o["dates"], o["series"][cid]["n_total"], r["start"], r["end"])
            assert f["baseline"]["mean"] == pytest.approx(b["mean"], abs=1e-3)
            assert f["change_pct"] == pytest.approx(rp.change_pct(e["mean"], b["mean"]), abs=0.01)
            assert f["event"]["label"] == ("event period" if r["end"] else "ongoing: latest 90 days")


def test_gas_shares_within_0_100_and_russia_never_above_the_total(doc):
    r = next(x for x in doc["replays"] if x["id"] == "gas_2022")
    for row in r["observed_data"]["eu27"]:
        if row["russia"] is not None and row["extra_eu"] is not None:
            assert 0 <= row["russia"] <= row["extra_eu"] <= row["total"]
        if row["ukraine_belarus"] is not None and row["russia"] is not None and row["extra_eu"] is not None:
            assert row["russia"] + row["ukraine_belarus"] <= row["extra_eu"]
    for m in r["figures"]["same_month"]:
        for y in ("2021", "2022", "2023"):
            assert m[y] is None or 0 <= m[y] <= 100
    assert rp.russia_share(150, 100) == pytest.approx(150.0)   # the function itself does not clip ...
    assert rp.russia_share(None, 100) is None and rp.russia_share(5, 0) is None


def test_gas_figures_drop_a_share_above_100():
    gas = {"eu27": [{"month": f"{y}-{m:02d}", "russia": 150.0 if (y, m) == (2021, 1) else 10.0, "extra_eu": 100.0}
                    for y in (2021, 2022, 2023) for m in range(1, 13)]}
    f = rp.gas_figures(gas)
    assert f["same_month"][0]["2021"] is None and f["same_month"][0]["2022"] == 10.0   # ... the figure does


def test_jsonstat_parser_on_a_fixture():
    doc = {"id": ["geo", "partner", "time"], "size": [1, 2, 2],
           "dimension": {"geo": {"category": {"index": {"EU27_2020": 0}}}, "partner": {"category": {"index": {"RU": 0, "TOTAL": 1}}},
                         "time": {"category": {"index": {"2021-01": 0, "2021-02": 1}}}},
           "value": {"0": 7.0, "1": 6.0, "3": 50.0}}   # cell 2 (TOTAL, 2021-01) missing
    cells = rp.parse_jsonstat(doc)
    assert cells == {("EU27_2020", "RU", "2021-01"): 7.0, ("EU27_2020", "RU", "2021-02"): 6.0, ("EU27_2020", "TOTAL", "2021-02"): 50.0}
    t = rp.gas_tables(cells, doc["id"], ["EU27_2020"], ["2021-01", "2021-02"])["EU27_2020"]
    assert t[0]["total"] is None and t[0]["extra_eu"] is None and t[1]["extra_eu"] == 50.0   # missing stays missing


# ---- nothing else changes ----------------------------------------------------------------------------------------------
def test_replays_import_nothing_from_the_score_or_the_disruption_code():
    tree = ast.parse(Path(rp.__file__).read_text(encoding="utf-8"))
    mods = {n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module} | {a.name for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names}
    assert not any(x in m for m in mods for x in ("score", "indicators", "disruption")), mods
    assert rp.OUT == OUTPUT_DIR / "replays" / "replays.json"


SAME = ["web/public/data/countries.json", "web/public/data/meta.json", "web/public/data/disruption/exposure.json",
        "web/public/data/disruption/trade_edges.json", "web/src/disruption.ts", "web/src/disruption.test.ts", "pipeline/disruption.py",
        "web/src/__snapshots__/panel_pre_commodities.json", "web/src/__snapshots__/panel_pre_networks.json"]


@pytest.mark.parametrize("path", SAME)
def test_score_and_disruption_files_byte_identical_to_before_replays(path):
    try:
        old = subprocess.run(["git", "show", f"{BEFORE_FEATURE}:{path}"], cwd=REPO_ROOT, capture_output=True, check=True).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        pytest.skip(f"commit {BEFORE_FEATURE} not available (shallow clone)")
    if path.endswith("countries.json"):
        # 2026-12-21 (A2): thin-data countries gained a "provisional" field; every official field must still be identical
        # B6 (2026-12-21): display names now come from the UN M49 list (names checked in test_names.py), so name fields are left out
        strip = lambda d: [{k: v for k, v in c.items() if k not in ("provisional", "name", "former_name")} for c in d["countries"]]
        assert strip(json.loads((REPO_ROOT / path).read_text(encoding="utf-8"))) == strip(json.loads(old)), path
        return
    assert (REPO_ROOT / path).read_bytes() == old, path
