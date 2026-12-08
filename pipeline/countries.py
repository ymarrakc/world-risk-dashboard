"""Country universe and ISO 3166-1 alpha-3 normalization (the join key for everything).

Decision (see METHODOLOGY.md, "Neutrality decisions"): only the 193 UN member
states are scored. Other polygons (Kosovo, Taiwan, Palestine, Western Sahara,
N. Cyprus, Somaliland, dependencies, Antarctica) are drawn grey with a note,
even where some sources publish data for them.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from typing import Dict, Mapping, Optional

from pipeline.config import CURATED_DIR

# Source-specific codes that mean the same entity as another code.
ISO_ALIASES = {
    "KOS": "XKX",  # Natural Earth ADM0_A3 / IMF code for Kosovo -> World Bank code
    "UVK": "XKX",
}

# Rows some sources publish with a blank ISO3 code, keyed by the source's own name.
NAME_TO_ISO3 = {
    "Taiwan, China": "TWN",  # WGI via the World Bank API returns countryiso3code ""
}

_ISO3_RE = re.compile(r"^[A-Z]{3}$")


def normalize_iso3(code: Optional[str], name: Optional[str] = None) -> Optional[str]:
    """Return a canonical ISO3 code, or None if the code is missing/invalid and the name is unknown.

    Natural Earth uses "-99" for "no code"; the World Bank uses "" for some entities.
    """
    c = (code or "").strip().upper()
    if _ISO3_RE.match(c):
        return ISO_ALIASES.get(c, c)
    if name and name in NAME_TO_ISO3:
        return NAME_TO_ISO3[name]
    return None


def resolve_natural_earth_iso3(props: Mapping[str, str]) -> Optional[str]:
    """Natural Earth sets ISO_A3 = "-99" for e.g. France and Norway (overseas-territory quirks)
    and for Kosovo, N. Cyprus, Somaliland. Fall back to ISO_A3_EH, then ADM0_A3."""
    for field in ("ISO_A3", "ISO_A3_EH", "ADM0_A3"):
        iso = normalize_iso3(props.get(field))
        if iso:
            return iso
    return None


@lru_cache(maxsize=1)
def load_un_members() -> Dict[str, str]:
    """ISO3 -> official UN name, from data/curated/un_members.json."""
    data = json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))
    return {m["iso3"]: m["name"] for m in data["members"]}


def un_members_meta() -> dict:
    data = json.loads((CURATED_DIR / "un_members.json").read_text(encoding="utf-8"))
    return {"source": data["source"], "as_of": data["as_of"], "count": data["count"]}
