"""Land-border neighbours from Natural Earth admin-0 1:50m polygons.

Natural Earth stores shared borders with identical vertices on both sides, so two countries
are land neighbours when their outlines share at least MIN_SHARED vertices (rounded to 1e-4°).
Sea borders do not count (France and the UK are not neighbours). Used only for the
"conflict in land neighbours" spillover component of the security sub-score.
"""

from __future__ import annotations

from typing import Callable, Dict, Iterable, Optional, Set

MIN_SHARED = 2


def _vertices(geom: dict) -> Set[tuple]:
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    return {(round(p[0], 4), round(p[1], 4)) for poly in polys for ring in poly for p in ring}


def land_neighbours(features: Iterable[dict], resolve: Callable[[dict], Optional[str]]) -> Dict[str, Set[str]]:
    verts: Dict[str, Set[tuple]] = {}
    for f in features:
        iso = resolve(f["properties"])
        if iso and f.get("geometry"):
            verts.setdefault(iso, set()).update(_vertices(f["geometry"]))
    # index vertex -> countries, so the pairwise check is linear in the number of vertices
    owners: Dict[tuple, Set[str]] = {}
    for iso, vs in verts.items():
        for v in vs:
            owners.setdefault(v, set()).add(iso)
    shared: Dict[tuple, int] = {}
    for isos in owners.values():
        if len(isos) > 1:
            lst = sorted(isos)
            for i in range(len(lst)):
                for j in range(i + 1, len(lst)):
                    shared[(lst[i], lst[j])] = shared.get((lst[i], lst[j]), 0) + 1
    out: Dict[str, Set[str]] = {iso: set() for iso in verts}
    for (a, b), n in shared.items():
        if n >= MIN_SHARED:
            out[a].add(b)
            out[b].add(a)
    return out


def neighbour_fatalities(neighbours: Dict[str, Set[str]], fatalities: Dict[str, float],
                         universe: Iterable[str]) -> Dict[str, dict]:
    """Sum of latest-year fatalities in each country's land neighbours (UN members only)."""
    out = {}
    for iso in universe:
        nb = sorted(n for n in neighbours.get(iso, set()) if n in fatalities)
        hit = [n for n in nb if fatalities[n] > 0]
        out[iso] = {"value": float(sum(fatalities[n] for n in nb)), "neighbours": nb, "conflicted": hit}
    return out
