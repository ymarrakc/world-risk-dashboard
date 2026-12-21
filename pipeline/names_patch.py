"""B6: apply the UN M49 English display names to already-built output files without a full rebuild.

A full build gets the names from pipeline.countries.load_un_members (M49 names). This patch rewrites the
JSON string "old UN-page name" to "M49 name" in web/public/data/**/*.json (exact quoted string only, so no other
text changes) and adds `former_name` to the country records that have one (Naoero: formerly Nauru).

    python -m pipeline.names_patch
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict

from pipeline import config
from pipeline.countries import CURATED_DIR, display_names, former_names


def renames() -> Dict[str, str]:
    """Old UN-page name -> M49 name, for the members whose two names differ."""
    page = json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))["members"]
    m49 = display_names()
    return {m["name"]: m49[m["iso3"]] for m in page if m["iso3"] in m49 and m49[m["iso3"]] != m["name"]}


def patch(output_dir: Path = config.OUTPUT_DIR) -> Dict[str, int]:
    pairs = {json.dumps(o, ensure_ascii=False): json.dumps(n, ensure_ascii=False) for o, n in renames().items()}
    changed: Dict[str, int] = {}
    for path in sorted(output_dir.rglob("*.json")):
        text = path.read_text(encoding="utf-8")
        new, n = text, 0
        for old_q, new_q in pairs.items():
            n += new.count(old_q)
            new = new.replace(old_q, new_q)
        if n:
            path.write_text(new, encoding="utf-8")
            changed[str(path.relative_to(output_dir))] = n
    # former names on the country records
    from pipeline.build import write_json
    cpath = output_dir / "countries.json"
    data = json.loads(cpath.read_text(encoding="utf-8"))
    former = former_names()
    out = []
    for c in data["countries"]:
        if c["iso3"] in former and c.get("former_name") != former[c["iso3"]]:
            # keep key order: former_name right after name
            c = {**{k: c[k] for k in ("iso3", "name")}, "former_name": former[c["iso3"]],
                 **{k: v for k, v in c.items() if k not in ("iso3", "name", "former_name")}}
        out.append(c)
    data["countries"] = out
    write_json(cpath, data)
    return changed


if __name__ == "__main__":
    print(renames())
    print(patch())
