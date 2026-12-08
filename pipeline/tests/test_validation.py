"""Phase 6: external benchmark (OECD CRC) and stability tests are present, sane and reproducible."""

from __future__ import annotations

import json

from pipeline import config
from pipeline.validation.robustness import OUT, SVG, ordinal, parse_crc

R = json.loads(OUT.read_text(encoding="utf-8"))


def test_crc_parser_reads_rows_and_unclassified_dashes():
    t = "| 1 | AFG | Afghanistan | 7 | 7 | 2 | ALB | Albania | 4 | 4 | 10 | AUS | Australia | - | - | \\(6\\) | 37 | CHN |  | 2 | 2 |"
    r = parse_crc(t)
    assert r["AFG"]["current"] == 7 and r["ALB"]["current"] == 4 and r["AUS"]["current"] is None and r["CHN"]["current"] == 2


def test_benchmark_is_sourced_dated_and_correlations_are_valid():
    b = R["benchmark"]
    assert b["source_url"].startswith("https://www.oecd.org/") and b["valid_as_of"]
    assert b["parsed"] >= 190 and b["compared"] >= 100
    for k, v in b["spearman"].items():
        assert -1 <= v <= 1, k
    assert b["spearman"]["overall"] > 0          # agrees in direction with the OECD classification
    assert len(b["disagreements"]) == 10 and all(d["line"] for d in b["disagreements"])
    assert SVG.exists() and SVG.read_text().startswith("<svg")


def test_stability_drop_one_and_weight_perturbations():
    s = R["stability"]
    assert {d["indicator"] for d in s["drop_one"]} == {i["id"] for i in config.SCORED_INDICATORS}
    for d in s["drop_one"]:
        assert 0.8 <= d["spearman"] <= 1 and d["moved_gt_10"] >= 0
    p = s["perturbation"]
    assert p["draws"] == 1000 and p["median_spearman"] >= 0.95
    assert 0 <= p["median_top20_overlap"] <= 1 and 0 <= p["median_bottom20_overlap"] <= 1


def test_ordinals():
    assert [ordinal(n) for n in (1, 2, 3, 4, 11, 12, 13, 21, 91)] == ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "91st"]
