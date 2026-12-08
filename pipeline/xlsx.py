"""Minimal streaming reader for .xlsx sheets (standard library only: zipfile + ElementTree).

Used for the UN DESA International Migrant Stock workbook, so no spreadsheet dependency is
needed. Yields each row as {column_index: text_value}.
"""

from __future__ import annotations

import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Dict, Iterator

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def col_index(ref: str) -> int:
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def iter_rows(path: Path, sheet_name: str) -> Iterator[Dict[int, str]]:
    with zipfile.ZipFile(path) as z:
        strings = []
        if "xl/sharedStrings.xml" in z.namelist():
            for _, el in ET.iterparse(z.open("xl/sharedStrings.xml")):
                if el.tag == NS + "si":
                    strings.append("".join(t.text or "" for t in el.iter(NS + "t")))
                    el.clear()
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rid = next(s.get(REL) for s in wb.iter(NS + "sheet") if s.get("name") == sheet_name)
        target = next(r.get("Target") for r in rels if r.get("Id") == rid)
        member = "xl/" + target.lstrip("/").replace("xl/", "", 1)
        for _, el in ET.iterparse(z.open(member)):
            if el.tag != NS + "row":
                continue
            row: Dict[int, str] = {}
            for c in el.iter(NS + "c"):
                t, v = c.get("t"), c.find(NS + "v")
                if t == "inlineStr":
                    val = "".join(x.text or "" for x in c.iter(NS + "t"))
                elif v is None:
                    continue
                elif t == "s":
                    val = strings[int(v.text)]
                else:
                    val = v.text
                row[col_index(c.get("r"))] = val
            yield row
            el.clear()
