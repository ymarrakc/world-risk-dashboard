"""Contagion: exposure matrices W for the stylized exposure model in the Networks view. Information only: never part of
the risk score, the pillars, the weights, the ranks or the Disruption math.

Writes web/public/data/contagion/
  W_<network>_import.json   W[i][j] = imports of i from j / total imports of i from ALL partners (same network, year)
  W_<network>_export.json   W_exp[i][j] = exports of i to j / total exports of i to ALL partners (sensitivity sweep only)
  index.json                one entry per network and normalization: label, year, source, license, row-sum stats, no-data count
  README.md                 plain-words description

Why the denominator is "all partners": BACI includes economies that are not UN members (Hong Kong SAR, Taiwan as "S19",
territories). They are not nodes, but their flows stay in each country's total, so every row over the UN nodes sums to at
most 1 by construction, with no rescaling. A country with no flows in a network has an all-zero row and is listed in
`no_data` ("no data in this network", never "zero impact").

Values (US$), not tonnes, and the same year as the Networks view (2024). Entries below 1e-6 are dropped and the rest are rounded down to 6 decimals; the count and the
largest dropped weight per row are recorded. The same functions build the backtest matrices (other BACI files and years),
which go to data/validation/ and are not shipped.

Run: python -m pipeline.contagion   (needs the BACI zip in data/raw/baci/, not committed)
"""
from __future__ import annotations

import io
import json
import math
import zipfile
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

import pandas as pd

from pipeline.config import OUTPUT_DIR
from pipeline.networks import BACI, BACI_ZIP, COMMODITY_HS

OUT = OUTPUT_DIR / "contagion"
YEAR = 2024
MIN_W = 1e-6
NETWORKS = ["trade"] + [f"commodity_{c}" for c in COMMODITY_HS]  # not energy (mixes fuels), sanctions or alliances (not dependence)


def nodes_from_app() -> List[str]:
    """The node set: the app's countries (the 193 UN members), sorted. Same set as the Networks view."""
    countries = json.loads((OUTPUT_DIR / "countries.json").read_text(encoding="utf-8"))["countries"]
    return sorted(c["iso3"] for c in countries)


def read_baci(zip_path: Path, year: int, codes: Dict[str, List[int]], with_q: bool = False) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """(all goods by exporter i -> importer j, selected HS6 codes by network c) for one year of a BACI zip.
    Values in US$ (BACI stores thousand US$); with_q adds quantity q in tonnes. Rows with unknown codes are dropped."""
    want = {k: cid for cid, ks in codes.items() for k in ks}
    cols = ["i", "j", "k", "v"] + (["q"] if with_q else [])
    with zipfile.ZipFile(zip_path) as z:
        cc = pd.read_csv(io.BytesIO(z.read(next(n for n in z.namelist() if n.startswith("country_codes")))))
        iso = dict(zip(cc["country_code"], cc["country_iso3"]))
        tot, sel = [], []
        with z.open(next(n for n in z.namelist() if f"_Y{year}_" in n)) as f:
            for ch in pd.read_csv(f, usecols=cols, chunksize=2_000_000, na_values=["NA", "           NA"]):
                if with_q:
                    ch["q"] = pd.to_numeric(ch["q"], errors="coerce")
                agg = {"v": "sum", **({"q": "sum"} if with_q else {})}
                tot.append(ch.groupby(["i", "j"], as_index=False).agg(agg))
                s = ch[ch["k"].isin(want)].copy()
                s["c"] = s["k"].map(want)
                sel.append(s.groupby(["c", "i", "j"], as_index=False).agg(agg))
    agg = {"v": "sum", **({"q": "sum"} if with_q else {})}
    tot = pd.concat(tot).groupby(["i", "j"], as_index=False).agg(agg)
    sel = pd.concat(sel).groupby(["c", "i", "j"], as_index=False).agg(agg)
    for df in (tot, sel):
        df["i"], df["j"] = df["i"].map(iso), df["j"].map(iso)
        df["v"] = df["v"] * 1000.0
    return tot.dropna(subset=["i", "j"]), sel.dropna(subset=["i", "j"])


def exposure_matrix(flows: pd.DataFrame, nodes: List[str], side: str = "import", value: str = "v") -> dict:
    """Sparse W from bilateral flows (columns i = exporter, j = importer, `value`).

    import: W[a][b] = flow b -> a / total imports of a (all partners)   "share of what a buys that comes from b"
    export: W[a][b] = flow a -> b / total exports of a (all partners)   "share of what a sells that goes to b"
    """
    if side not in ("import", "export"):
        raise ValueError(side)
    f = flows[(flows[value] > 0) & (flows["i"] != flows["j"])]  # a self-flow is not trade with a partner
    owner, partner = ("j", "i") if side == "import" else ("i", "j")
    total = f.groupby(owner)[value].sum()                     # all partners, incl. non-node economies
    idx = {n: k for k, n in enumerate(nodes)}
    inner = f[f[owner].isin(idx) & f[partner].isin(idx) & (f[owner] != f[partner])]
    rows: Dict[str, List[list]] = {}
    dropped, dropped_max_row = 0, 0.0
    for a, grp in inner.groupby(owner):
        t = total.get(a, 0.0)
        if not t > 0:
            continue
        r, d_row = [], 0.0
        for b, v in zip(grp[partner], grp[value]):
            w = v / t
            if w < MIN_W or math.floor(w * 1e6) == 0:
                dropped += 1
                d_row += w
                continue
            r.append([idx[b], math.floor(w * 1e6) / 1e6])  # rounded DOWN, so a row never sums above 1
        dropped_max_row = max(dropped_max_row, d_row)
        if r:
            rows[a] = sorted(r)
    no_data = [n for n in nodes if not total.get(n, 0) > 0]
    only_outside = [n for n in nodes if total.get(n, 0) > 0 and n not in rows]  # trades only with non-node economies
    sums = sorted(float(sum(w for _, w in r)) for r in rows.values())
    med = sums[len(sums) // 2] if sums else None
    return {"nodes": nodes, "side": side, "rows": rows, "no_data": no_data, "only_non_node_partners": only_outside,
            "dropped_entries": dropped, "dropped_max_row_weight": round(dropped_max_row, 9),
            "row_sum": {"min": round(sums[0], 6) if sums else None, "median": round(med, 6) if med is not None else None,
                        "max": round(sums[-1], 6) if sums else None}}


def labels() -> Dict[str, str]:
    idx = json.loads((OUTPUT_DIR / "networks" / "index.json").read_text(encoding="utf-8"))
    return {n["id"]: n["label"] for n in idx["networks"]}


README = """# Contagion exposure matrices (information only, never part of the risk score)

These files feed the **Contagion** sub-mode of the Networks view: a stylized exposure model, not a forecast. It uses
2024 trade shares and ignores prices, stocks, rerouting and substitution. Nothing here enters the risk score, its
pillars, its weights or the Disruption ("what if") math.

**Source.** CEPII BACI (HS 2022, version 202601), from UN Comtrade, year 2024; license Etalab Open Licence 2.0. Values in
US$, not tonnes, matching the Networks view. Networks: Trade (all goods) and six commodities (crude oil, natural gas,
coal, wheat, soybeans, maize; same HS codes as the Networks view). Not energy (mixes fuels), sanctions or alliances (not
dependence).

**Import side (`W_<network>_import.json`, the default).** Row i, column j = the share of what country i buys in this
network that comes from country j: imports of i from j divided by i's total imports from *all* partners. If j cannot
supply, this is the share of i's supply that is at stake. The total includes partners that are not nodes (Hong Kong
SAR, Taiwan, territories), so each row sums to at most 1 without rescaling.

**Export side (`W_<network>_export.json`, sensitivity sweep only).** Row i, column j = the share of what country i sells
that goes to j: exports of i to j divided by i's total exports to all partners (a demand-side channel).

**What a row looks like.** `rows["EGY"] = [[j_index, w], ...]`, with `j_index` into `nodes`. Countries with no flows in
the network have no row and are listed in `no_data` ("no data in this network", never "zero impact").

**Dropped entries.** Weights below 1e-6 are dropped and the others are rounded down to 6 decimals (so rows never sum above 1); `dropped_entries` and `dropped_max_row_weight` (the largest total
dropped from any one row) are recorded in each file and in `index.json`.

Built by `python -m pipeline.contagion`.
"""


def build(zip_path: Path = BACI_ZIP, year: int = YEAR, out: Path = OUT) -> dict:
    nodes = nodes_from_app()
    tot, sel = read_baci(zip_path, year, {k: v[1] for k, v in COMMODITY_HS.items()})
    lab = labels()
    out.mkdir(parents=True, exist_ok=True)
    entries = []
    for net in NETWORKS:
        flows = tot if net == "trade" else sel[sel["c"] == net.removeprefix("commodity_")]
        for side in ("import", "export"):
            W = exposure_matrix(flows, nodes, side)
            doc = {"network": net, "label": lab.get(net, net), "year": year, "normalization": side,
                   "source": f"{BACI['source']} ({year})", "source_url": BACI["source_url"], "license": BACI["license"],
                   "informational_only": True, **W}
            path = out / f"W_{net}_{side}.json"
            path.write_text(json.dumps(doc, separators=(",", ":"), allow_nan=False) + "\n", encoding="utf-8")
            entries.append({"network": net, "label": doc["label"], "year": year, "normalization": side, "file": path.name,
                            "source": doc["source"], "source_url": doc["source_url"], "license": doc["license"],
                            "row_sum": W["row_sum"], "rows": len(W["rows"]), "no_data": len(W["no_data"]),
                            "dropped_entries": W["dropped_entries"], "dropped_max_row_weight": W["dropped_max_row_weight"],
                            "bytes": path.stat().st_size})
    index = {"informational_only": True, "year": year, "default_normalization": "import", "networks": entries,
             "note": "Stylized exposure model, not a forecast. Never part of the risk score."}
    (out / "index.json").write_text(json.dumps(index, indent=1) + "\n", encoding="utf-8")
    (out / "README.md").write_text(README, encoding="utf-8")
    return index


def main() -> None:
    idx = build()
    for e in idx["networks"]:
        print(f"{e['file']:38s} rows {e['rows']:3d}  no data {e['no_data']:3d}  row sum {e['row_sum']}  dropped {e['dropped_entries']} "
              f"(max/row {e['dropped_max_row_weight']:.2e})  {e['bytes'] / 1024:.0f} KB")


if __name__ == "__main__":
    main()
