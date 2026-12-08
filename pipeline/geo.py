"""Small, dependency-free geometry helpers for GeoJSON polygons (lng, lat order).

- clip_*_lat_min: keep the part of a polygon north of a parallel (Sutherland–Hodgman
  against one half-plane). Used for the Morocco / Western Sahara boundary at 27°40′N.
- simplify_*: Douglas–Peucker, so sub-national shapes stay light enough for the globe.
"""

from __future__ import annotations

import math
from typing import List, Optional

Ring = List[List[float]]

# Morocco / Western Sahara boundary (27°40′N), as on UN and Natural Earth admin-0 maps.
MAR_ESH_BOUNDARY_LAT = 27 + 40 / 60


def clip_ring_lat_min(ring: Ring, lat0: float) -> Optional[Ring]:
    """Part of a closed ring with lat >= lat0, or None if nothing is left."""
    pts = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else ring
    out: Ring = []
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        a_in, b_in = a[1] >= lat0, b[1] >= lat0
        if a_in:
            out.append([a[0], a[1]])
        if a_in != b_in:  # edge crosses the parallel
            t = (lat0 - a[1]) / (b[1] - a[1])
            out.append([a[0] + t * (b[0] - a[0]), lat0])
    if len(out) < 3:
        return None
    out.append(list(out[0]))
    return out


def clip_geometry_lat_min(geom: dict, lat0: float) -> Optional[dict]:
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    kept = []
    for poly in polys:
        outer = clip_ring_lat_min(poly[0], lat0)
        if outer is None:
            continue
        holes = [h for h in (clip_ring_lat_min(r, lat0) for r in poly[1:]) if h]
        kept.append([outer, *holes])
    if not kept:
        return None
    return {"type": "Polygon", "coordinates": kept[0]} if len(kept) == 1 else {"type": "MultiPolygon", "coordinates": kept}


def _perp_dist(p, a, b) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    if dx == 0 and dy == 0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)
    t = max(0.0, min(1.0, t))
    return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))


def simplify_line(points: Ring, tol: float) -> Ring:
    """Douglas–Peucker (iterative). Keeps the first and last point."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        best, idx = 0.0, -1
        for k in range(i + 1, j):
            d = _perp_dist(points[k], points[i], points[j])
            if d > best:
                best, idx = d, k
        if best > tol and idx > 0:
            keep[idx] = True
            stack.extend([(i, idx), (idx, j)])
    return [p for p, k in zip(points, keep) if k]


def ring_area(ring: Ring) -> float:
    """Planar area in square degrees (for ranking/filtering only)."""
    a = 0.0
    for i in range(len(ring) - 1):
        a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
    return abs(a) / 2


def simplify_geometry(geom: dict, tol: float, nd: int = 3, min_area: float = 0.0) -> Optional[dict]:
    """Simplify every ring, round coordinates, drop rings that collapse or are tiny islands
    (always keeping the largest polygon so no region disappears)."""
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    out = []
    for poly in polys:
        rings = []
        for r in poly:
            s = [[round(x, nd), round(y, nd)] for x, y in simplify_line([list(p[:2]) for p in r], tol)]
            dedup = [p for i, p in enumerate(s) if i == 0 or p != s[i - 1]]
            if len(dedup) >= 4:
                rings.append(dedup)
        if rings:
            out.append(rings)
    if not out:
        return None
    biggest = max(out, key=lambda p: ring_area(p[0]))
    out = [p for p in out if p is biggest or ring_area(p[0]) >= min_area]
    return {"type": "Polygon", "coordinates": out[0]} if len(out) == 1 else {"type": "MultiPolygon", "coordinates": out}


def geometry_bounds(geom: dict):
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    xs = [p[0] for poly in polys for p in poly[0]]
    ys = [p[1] for poly in polys for p in poly[0]]
    return min(xs), min(ys), max(xs), max(ys)


def n_vertices(geom: dict) -> int:
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    return sum(len(r) for poly in polys for r in poly)
