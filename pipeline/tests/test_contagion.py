"""Contagion exposure matrices W: row sums, no-data rows, no self-loops, a hand-computed fixture, one real row against a
direct BACI sum, and the promise that the score and the Disruption files are unchanged."""

from __future__ import annotations

import json
import math
import subprocess

import pandas as pd
import pytest

from pipeline import contagion as ct
from pipeline.config import OUTPUT_DIR, REPO_ROOT
from pipeline.networks import BACI_ZIP

DIR = OUTPUT_DIR / "contagion"
BEFORE_FEATURE = "acfb268"  # last commit before Contagion


def load(net: str, side: str) -> dict:
    return json.loads((DIR / f"W_{net}_{side}.json").read_text(encoding="utf-8"))


ALL = [(n, s) for n in ct.NETWORKS for s in ("import", "export")]


@pytest.mark.parametrize("net,side", ALL)
def test_rows_sum_to_at_most_one_no_self_loops_no_nan(net, side):
    W = load(net, side)
    raw = (DIR / f"W_{net}_{side}.json").read_text(encoding="utf-8")
    assert "NaN" not in raw and "Infinity" not in raw
    idx = {n: k for k, n in enumerate(W["nodes"])}
    assert len(W["nodes"]) == 193 and W["nodes"] == sorted(W["nodes"])
    for a, row in W["rows"].items():
        s = sum(w for _, w in row)
        assert 0 < s <= 1 + 1e-12, (a, s)
        assert all(j != idx[a] for j, _ in row), f"self-loop {a}"
        assert all(0 < w <= 1 and math.isfinite(w) for _, w in row)
        assert [j for j, _ in row] == sorted({j for j, _ in row})  # sorted, no duplicates


@pytest.mark.parametrize("net,side", ALL)
def test_no_data_rows_are_all_zero_and_listed(net, side):
    W = load(net, side)
    for n in W["no_data"]:
        assert n not in W["rows"]
    missing = set(W["nodes"]) - set(W["rows"])
    assert missing == set(W["no_data"]) | set(W["only_non_node_partners"])


def test_hand_computed_fixture_with_an_outside_partner():
    # exporter i -> importer j. C also buys 30 from HKG (not a node), so C's row sums to 70/100.
    flows = pd.DataFrame({"i": ["A", "B", "A", "B", "HKG", "C"], "j": ["B", "A", "C", "C", "C", "C"], "v": [10, 40, 50, 20, 30, 999]})
    W = ct.exposure_matrix(flows, ["A", "B", "C"], "import")
    assert W["rows"] == {"A": [[1, 1.0]], "B": [[0, 1.0]], "C": [[0, 0.5], [1, 0.2]]}   # C: 50/100, 20/100 (HKG's 30 stays in the total; the C->C self-flow is ignored)
    assert W["no_data"] == []
    E = ct.exposure_matrix(flows, ["A", "B", "C"], "export")
    # A sells 10 to B and 50 to C (60): B 1/6, C 5/6; B sells 40 to A, 20 to C (60); C sells only to itself (ignored) -> no row
    assert E["rows"]["A"] == [[1, math.floor(1 / 6 * 1e6) / 1e6], [2, math.floor(5 / 6 * 1e6) / 1e6]]
    assert E["rows"]["B"] == [[0, math.floor(2 / 3 * 1e6) / 1e6], [2, math.floor(1 / 3 * 1e6) / 1e6]]
    assert E["no_data"] == ["C"]  # C sells only to itself, which is not trade with a partner
    flows2 = pd.DataFrame({"i": ["A", "HKG"], "j": ["HKG", "A"], "v": [5, 5]})
    assert ct.exposure_matrix(flows2, ["A", "B"], "import")["only_non_node_partners"] == ["A"]  # buys only from a non-node


def test_tiny_entries_are_dropped_and_counted():
    flows = pd.DataFrame({"i": ["A", "B"], "j": ["C", "C"], "v": [1e9, 1.0]})
    W = ct.exposure_matrix(flows, ["A", "B", "C"], "import")
    assert W["rows"]["C"] == [[0, 0.999999]] and W["dropped_entries"] == 1 and W["dropped_max_row_weight"] < 1e-6


def test_index_lists_every_file_with_stats():
    idx = json.loads((DIR / "index.json").read_text(encoding="utf-8"))
    assert {(e["network"], e["normalization"]) for e in idx["networks"]} == set(ALL)
    for e in idx["networks"]:
        assert e["row_sum"]["max"] <= 1 and e["year"] == 2024 and e["license"] and e["source_url"].startswith("https://")
        assert e["dropped_max_row_weight"] < 1e-4
    assert (DIR / "README.md").read_text(encoding="utf-8").count("never part of the risk score") >= 1


@pytest.mark.skipif(not BACI_ZIP.exists(), reason="BACI zip not present (gitignored; not in CI)")
def test_egypt_wheat_row_matches_a_direct_baci_sum():
    _, sel = ct.read_baci(BACI_ZIP, 2024, {"wheat": [100111, 100119, 100191, 100199]})
    eg = sel[(sel["c"] == "wheat") & (sel["j"] == "EGY")]
    total = eg["v"].sum()
    W = load("commodity_wheat", "import")
    row = {W["nodes"][j]: w for j, w in W["rows"]["EGY"]}
    for partner, v in eg.groupby("i")["v"].sum().items():
        want = math.floor(v / total * 1e6) / 1e6
        if partner in row:
            assert row[partner] == pytest.approx(want, abs=1e-12)
    assert row["RUS"] > 0.4  # Russia is Egypt's largest wheat supplier in 2024 BACI (the direct sum above is the check)


SAME = ["web/public/data/countries.json", "web/public/data/meta.json", "web/public/data/disruption/exposure.json",
        "web/public/data/disruption/trade_edges.json", "web/src/disruption.ts", "web/src/disruption.test.ts", "pipeline/disruption.py",
        "web/src/__snapshots__/panel_pre_commodities.json", "web/src/__snapshots__/panel_pre_networks.json",  # web/src/score.ts left out: A2 (2026-12-21) added provisional scores there; the official math is guarded by score.test.ts parity
        "pipeline/networks.py", "web/public/data/networks/index.json"]


@pytest.mark.parametrize("path", SAME)
def test_score_disruption_and_networks_files_byte_identical(path):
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
