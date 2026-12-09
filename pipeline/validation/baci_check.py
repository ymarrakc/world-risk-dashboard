"""Stage 3.1 cross-check: each country's top 3 trading partners (total goods trade) in IMF IMTS vs CEPII BACI.

BACI (CEPII, licence Etalab 2.0) reconciles UN Comtrade mirror flows at HS6; summing all products gives
exporter-importer totals. The current version (V202601, HS22 file) ends in 2024, so both sources are compared
for 2024. The raw zip lives in data/raw/baci/ (gitignored, never committed). Output:
data/validation/baci_crosscheck.json. Run: python -m pipeline.validation.baci_check
"""

from __future__ import annotations

import io
import json
import zipfile
from typing import Dict

import pandas as pd

from pipeline.config import CURATED_DIR, RAW_DIR
from pipeline.fetch.imts import is_country_partner, load_flows, partner_table

ZIP = RAW_DIR / "baci" / "BACI_HS22_V202601.zip"
URL = "https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip"
PAGE = "https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37"
OUT = CURATED_DIR.parent / "validation" / "baci_crosscheck.json"
YEAR = 2024


def baci_totals(zpath=ZIP, year: int = YEAR) -> pd.DataFrame:
    """Exporter-importer totals (thousand US$) for one year, with ISO3 codes."""
    with zipfile.ZipFile(zpath) as z:
        names = z.namelist()
        codes_name = next(n for n in names if n.lower().startswith("country_codes"))
        codes = pd.read_csv(io.BytesIO(z.read(codes_name)))
        data_name = next(n for n in names if f"_Y{year}_" in n)
        parts = []
        with z.open(data_name) as f:
            for chunk in pd.read_csv(f, usecols=["t", "i", "j", "v"], chunksize=2_000_000):
                parts.append(chunk.groupby(["i", "j"], as_index=False)["v"].sum())
    df = pd.concat(parts).groupby(["i", "j"], as_index=False)["v"].sum()
    iso = dict(zip(codes["country_code"], codes["country_iso3"]))
    df["i"], df["j"] = df["i"].map(iso), df["j"].map(iso)
    return df.dropna()


def top3_baci(df: pd.DataFrame, iso: str) -> list:
    ex = df[df["i"] == iso].set_index("j")["v"]
    im = df[df["j"] == iso].set_index("i")["v"]
    tot = ex.add(im, fill_value=0)
    tot = tot[[is_country_partner(p) and p != iso for p in tot.index]]
    return list(tot.sort_values(ascending=False).index[:3])


def main() -> None:
    xg, mg = load_flows()
    partners = sorted({p for (_, p, _) in list(xg) + list(mg) if is_country_partner(p)})
    un = json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))["members"]
    un = sorted(x["iso3"] if isinstance(x, dict) else x for x in un)
    df = baci_totals()
    rows: Dict[str, dict] = {}
    for iso in un:
        t = partner_table(iso, xg, mg, partners, years=(str(YEAR),))
        if not t or not ((df["i"] == iso) | (df["j"] == iso)).any():
            continue
        imf = [r["iso3"] for r in t["rows"][:3]]
        baci = top3_baci(df, iso)
        rows[iso] = {"imf": imf, "baci": baci, "same_set": set(imf) == set(baci), "same_order": imf == baci,
                     "overlap": len(set(imf) & set(baci))}
    n = len(rows)
    out = {"source": "CEPII BACI V202601 (HS22), licence Etalab 2.0", "source_url": PAGE, "file": URL, "year": YEAR,
           "compared": n, "same_set": sum(r["same_set"] for r in rows.values()),
           "same_order": sum(r["same_order"] for r in rows.values()),
           "overlap_2_or_more": sum(r["overlap"] >= 2 for r in rows.values()),
           "disagreements": {k: v for k, v in rows.items() if not v["same_set"]}, "countries": rows}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print({k: out[k] for k in ("compared", "same_set", "same_order", "overlap_2_or_more")})
    for c in ("FRA", "DEU", "USA", "CHN", "WSM"):
        print(c, rows.get(c))


if __name__ == "__main__":
    main()
