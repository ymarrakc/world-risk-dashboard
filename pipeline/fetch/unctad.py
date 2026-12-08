"""UNCTADstat: export concentration index (Herfindahl-Hirschmann, 0..1) per economy and year.

Bulk download (no key), a 7-Zip archive with one CSV. Extracted with `bsdtar` (libarchive,
standard on macOS; `apt install libarchive-tools` on Linux) or `7z` if present. Economy codes
are UN M49, mapped to ISO3 with the UNSD M49 table (see migration.parse_m49).
"""

from __future__ import annotations

import csv
import io
import shutil
import subprocess
import tempfile
from datetime import date
from pathlib import Path
from typing import Dict, Iterable, List

from pipeline.config import HISTORY_START, RAW_DIR
from pipeline.http import download_file

URL = "https://unctadstat-api.unctad.org/bulkdownload/US.ConcentDiversIndices/US_ConcentDiversIndices"
SOURCE = "UNCTADstat, Product concentration and diversification indices (US.ConcentDiversIndices)"
PAGE = "https://unctadstat.unctad.org/datacentre/dataviewer/US.ConcentDiversIndices"
LICENSE = "UNCTADstat terms of use (free reuse with attribution)"


def extract_csv(archive: Path) -> str:
    tool = shutil.which("bsdtar") or shutil.which("7z") or (shutil.which("tar") if Path("/usr/bin/bsdtar").exists() or
                                                            __import__("sys").platform == "darwin" else None)
    if not tool:
        raise RuntimeError("Need bsdtar (libarchive) or 7z to read UNCTAD's 7-Zip bulk file")
    with tempfile.TemporaryDirectory() as d:
        cmd = [tool, "x", f"-o{d}", str(archive)] if tool.endswith("7z") else [tool, "-xf", str(archive), "-C", d]
        subprocess.run(cmd, check=True, capture_output=True)
        f = next(Path(d).glob("*.csv"))
        return f.read_text(encoding="utf-8-sig")


def parse(text: str, m49: Dict[int, str]) -> List[dict]:
    """Rows {iso3, year, value} for exports, countries only (M49 codes in the UNSD table)."""
    rows = []
    for r in csv.DictReader(io.StringIO(text)):
        if r["Flow Label"] != "Exports" or not r["Concentration Index"]:
            continue
        iso = m49.get(int(r["Economy"])) if r["Economy"].isdigit() else None
        if iso is None:
            continue  # regional aggregate
        year = int(r["Year"])
        if year >= HISTORY_START:
            rows.append({"iso3": iso, "name": r["Economy Label"], "year": year, "value": float(r["Concentration Index"])})
    return rows


def fetch_export_concentration(m49: Dict[int, str], refresh: bool = False) -> dict:
    path = download_file(URL, RAW_DIR / "unctad" / "US_ConcentDiversIndices.7z", refresh)
    rows = parse(extract_csv(path), m49)
    as_of = date.fromtimestamp(path.stat().st_mtime).isoformat()
    return {"code": "US.ConcentDiversIndices", "source": SOURCE, "source_url": PAGE, "api_url": URL,
            "as_of": as_of, "rows": rows, "unmatched": []}
