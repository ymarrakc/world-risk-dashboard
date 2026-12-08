"""Phase 6 validation: external benchmark and stability tests.

1. Benchmark: OECD Country Risk Classification (CRC, 0 = lowest risk ... 7 = highest), openly
   published by the OECD (Arrangement on Officially Supported Export Credits). It is a sovereign
   country-risk classification, not a credit rating; the agencies' sovereign ratings are not
   openly published as a dataset. High-income OECD countries are not classified ("-") and are
   left out of the comparison (never guessed).
2. Stability: drop each indicator in turn; 1,000 random weight perturbations (each weight x U(0.8, 1.2)).

python -m pipeline.validation.robustness  -> data/validation/robustness.json, docs/validation/crc_scatter.svg
"""

from __future__ import annotations

import json
import random
import re
import statistics
import zlib
from pathlib import Path
from typing import Dict, List

import numpy as np
import pandas as pd

from pipeline import config
from pipeline.config import CURATED_DIR, OUTPUT_DIR, RAW_DIR, REPO_ROOT
from pipeline.http import download_file
from pipeline.transform.score import compute, overall_score

CRC_URL = ("https://www.oecd.org/content/dam/oecd/en/topics/policy-sub-issues/country-risk-classification/"
           "cre-crc-current-english.pdf")
CRC_SOURCE = "OECD, Country Risk Classifications of the Participants to the Arrangement on Officially Supported Export Credits"
OUT = CURATED_DIR.parent / "validation" / "robustness.json"
SVG = REPO_ROOT / "docs" / "validation" / "crc_scatter.svg"


def pdf_text(raw: bytes) -> str:
    """Text of a simple PDF (FlateDecode streams, Tj/TJ operators), tokens joined with ' | '."""
    out: List[str] = []
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", raw, re.S):
        try:
            d = zlib.decompress(m.group(1))
        except zlib.error:
            continue
        for tj, TJ in re.findall(rb"\((.*?)(?<!\\)\)\s*Tj|\[(.*?)\]\s*TJ", d, re.S):
            out.append(tj.decode("latin1") if tj else "".join(x.decode("latin1") for x in re.findall(rb"\((.*?)(?<!\\)\)", TJ)))
    return " | ".join(out)


def parse_crc(text: str) -> Dict[str, dict]:
    rows = {}
    for nb, iso, name, prev, cur in re.findall(r"\|\s*(\d+)\s*\|\s*([A-Z]{3})\s*\|\s*([^|]*?)\s*\|\s*([0-7-])\s*\|\s*([0-7-])\s*(?=\|)", text):
        rows[iso] = {"name": name.strip(), "previous": None if prev == "-" else int(prev), "current": None if cur == "-" else int(cur)}
    return rows


def crc_as_of(text: str) -> str | None:
    m = re.search(r"(\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d\d)", text)
    return m.group(1) if m else None


def ordinal(n: int) -> str:
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def spearman(a: pd.Series, b: pd.Series) -> float:
    d = pd.concat([a, b], axis=1).dropna()
    return float(d.iloc[:, 0].rank().corr(d.iloc[:, 1].rank()))


def scatter_svg(points: List[tuple], path: Path, rho: float) -> None:
    W, H, P = 520, 360, 46
    xs = lambda v: P + v / 7 * (W - 2 * P)
    ys = lambda v: H - P - v / 100 * (H - 2 * P)
    rnd = random.Random(1)
    dots = "".join(f'<circle cx="{xs(c) + rnd.uniform(-9, 9):.1f}" cy="{ys(s):.1f}" r="3.2" fill="#e3411f" fill-opacity="0.65"><title>{iso}: CRC {c}, score {s:.0f}</title></circle>'
                   for iso, c, s in points)
    grid = "".join(f'<line x1="{xs(i):.1f}" y1="{P}" x2="{xs(i):.1f}" y2="{H - P}" stroke="#2a2f3a"/><text x="{xs(i):.1f}" y="{H - P + 16}" fill="#9c9c9c" font-size="11" text-anchor="middle">{i}</text>' for i in range(8))
    grid += "".join(f'<line x1="{P}" y1="{ys(v):.1f}" x2="{W - P}" y2="{ys(v):.1f}" stroke="#2a2f3a"/><text x="{P - 6}" y="{ys(v) + 4:.1f}" fill="#9c9c9c" font-size="11" text-anchor="end">{v}</text>' for v in range(0, 101, 25))
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="system-ui, sans-serif">'
           f'<rect width="{W}" height="{H}" fill="#0b0f17"/>{grid}{dots}'
           f'<text x="{W / 2}" y="{H - 8}" fill="#cfcfcf" font-size="12" text-anchor="middle">OECD Country Risk Classification (0 = lowest risk, 7 = highest)</text>'
           f'<text x="14" y="{H / 2}" fill="#cfcfcf" font-size="12" text-anchor="middle" transform="rotate(-90 14 {H / 2})">Composite risk score (0–100)</text>'
           f'<text x="{P}" y="24" fill="#efefef" font-size="13">Composite score vs OECD CRC · Spearman ρ = {rho:.2f} · n = {len(points)}</text></svg>')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(svg + "\n", encoding="utf-8")


def load():
    countries = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    ids = [i["id"] for i in config.SCORED_INDICATORS]
    values = pd.DataFrame({i: {c["iso3"]: (c["indicators"][i] or {}).get("value") for c in countries} for i in ids}, dtype=float)
    return countries, values


def stability(values: pd.DataFrame, n_draws: int = 1000, seed: int = 7) -> dict:
    base = compute(values, config.SCORED_INDICATORS, config.PILLARS, config.DEFAULT_WEIGHTS)
    base_rank = base["overall"].rank()
    drops = []
    for ind in config.SCORED_INDICATORS:
        rest = [i for i in config.SCORED_INDICATORS if i["id"] != ind["id"]]
        alt = compute(values.drop(columns=[ind["id"]]), rest, config.PILLARS, config.DEFAULT_WEIGHTS)
        both = pd.concat([base_rank, alt["overall"].rank()], axis=1).dropna()
        moved = int(((both.iloc[:, 0] - both.iloc[:, 1]).abs() > 10).sum())
        drops.append({"indicator": ind["id"], "spearman": round(spearman(base["overall"], alt["overall"]), 4), "moved_gt_10": moved})
    pct = base[[f"pillar_{p}" for p in config.PILLARS]].rename(columns=lambda c: c[len("pillar_"):])
    ok = ~base["insufficient"]
    b = base.loc[ok, "overall"]
    top = set(b.nlargest(20).index); bottom = set(b.nsmallest(20).index)
    rng = np.random.default_rng(seed)
    rhos, top_ov, bot_ov = [], [], []
    for _ in range(n_draws):
        w = {p: config.DEFAULT_WEIGHTS[p] * float(rng.uniform(0.8, 1.2)) for p in config.PILLARS}
        o = overall_score(pct, w)[ok]
        rhos.append(spearman(b, o))
        top_ov.append(len(top & set(o.nlargest(20).index)) / 20)
        bot_ov.append(len(bottom & set(o.nsmallest(20).index)) / 20)
    return {"drop_one": drops,
            "perturbation": {"draws": n_draws, "range": "each weight × U(0.8, 1.2), renormalized",
                             "median_spearman": round(statistics.median(rhos), 4), "min_spearman": round(min(rhos), 4),
                             "median_top20_overlap": statistics.median(top_ov), "median_bottom20_overlap": statistics.median(bot_ov)}}


def benchmark(countries: List[dict]) -> dict:
    path = download_file(CRC_URL, RAW_DIR / "oecd" / "crc.pdf")
    text = pdf_text(path.read_bytes())
    crc = parse_crc(text)
    df = pd.DataFrame({c["iso3"]: {"overall": c["overall"], **{f"p_{k}": v for k, v in c["pillars"].items()},
                                    "crc": (crc.get(c["iso3"]) or {}).get("current")} for c in countries}).T.astype(float)
    have = df.dropna(subset=["crc", "overall"])
    res = {"source": CRC_SOURCE, "source_url": CRC_URL, "valid_as_of": crc_as_of(text), "parsed": len(crc),
           "compared": int(len(have)), "not_classified": sorted(i for i, r in crc.items() if r["current"] is None),
           "spearman": {"overall": round(spearman(have["overall"], have["crc"]), 3),
                        **{p: round(spearman(have[f"p_{p}"], have["crc"]), 3) for p in config.PILLARS}}}
    # largest disagreements: percentile of our score vs percentile of the CRC category
    pr = have["overall"].rank(pct=True) * 100
    pc = have["crc"].rank(pct=True) * 100
    gap = (pr - pc).sort_values()
    names = {c["iso3"]: c for c in countries}

    def line(iso: str) -> dict:
        c = names[iso]
        hi = max(c["pillars"], key=lambda k: c["pillars"][k] if c["pillars"][k] is not None else -1)
        lo = min(c["pillars"], key=lambda k: c["pillars"][k] if c["pillars"][k] is not None else 999)
        side = "higher" if gap[iso] > 0 else "lower"
        driver = hi if side == "higher" else lo
        return {"iso3": iso, "name": c["name"], "crc": int(have.loc[iso, "crc"]), "score": round(float(have.loc[iso, "overall"]), 1),
                "gap_pct_points": round(float(gap[iso]), 1),
                "line": f"The composite places {c['name']} {side} than its OECD category ({int(have.loc[iso, 'crc'])}); "
                        f"its {config.PILLAR_LABELS[driver]} pillar is at the {ordinal(round(c['pillars'][driver]))} percentile."}
    res["disagreements"] = [line(i) for i in list(gap.index[-5:][::-1]) + list(gap.index[:5])]
    scatter_svg([(i, int(have.loc[i, "crc"]), float(have.loc[i, "overall"])) for i in have.index], SVG, res["spearman"]["overall"])
    return res


def main() -> None:
    countries, values = load()
    out = {"benchmark": benchmark(countries), "stability": stability(values)}
    OUT.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"spearman": out["benchmark"]["spearman"], "compared": out["benchmark"]["compared"],
                      "as_of": out["benchmark"]["valid_as_of"], "perturb": out["stability"]["perturbation"]}, indent=1))
    worst = sorted(out["stability"]["drop_one"], key=lambda d: d["spearman"])[:5]
    print("drop-one worst:", worst)


if __name__ == "__main__":
    main()
