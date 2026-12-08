"""Geometry helpers: half-plane clip (Morocco / Western Sahara) and simplification."""

from __future__ import annotations

from pipeline.geo import (
    MAR_ESH_BOUNDARY_LAT, clip_geometry_lat_min, clip_ring_lat_min, geometry_bounds, ring_area,
    simplify_geometry, simplify_line,
)

SQUARE = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]


def test_clip_keeps_the_northern_part_exactly():
    r = clip_ring_lat_min(SQUARE, 4)
    assert min(p[1] for p in r) == 4 and max(p[1] for p in r) == 10
    assert ring_area(r) == 60  # 10 wide x 6 tall
    assert r[0] == r[-1]


def test_clip_entirely_south_returns_none_and_entirely_north_is_unchanged():
    assert clip_ring_lat_min(SQUARE, 20) is None
    assert ring_area(clip_ring_lat_min(SQUARE, -5)) == 100


def test_clip_multipolygon_drops_parts_south_of_the_line():
    g = {"type": "MultiPolygon", "coordinates": [[SQUARE], [[[0, 30], [5, 30], [5, 35], [0, 30]]]]}
    out = clip_geometry_lat_min(g, 20)
    assert out["type"] == "Polygon" and geometry_bounds(out)[1] == 30


def test_boundary_is_27_40_north():
    assert abs(MAR_ESH_BOUNDARY_LAT - 27.6667) < 1e-3


def test_simplify_removes_collinear_points_and_keeps_shape():
    line = [[0, 0], [1, 0.001], [2, 0], [3, 0.001], [4, 0]]
    assert simplify_line(line, 0.01) == [[0, 0], [4, 0]]
    zig = [[0, 0], [1, 1], [2, 0]]
    assert simplify_line(zig, 0.1) == zig


def test_simplify_geometry_never_drops_the_largest_polygon():
    tiny = [[[50, 50], [50.001, 50], [50.001, 50.001], [50, 50.001], [50, 50]]]
    g = {"type": "MultiPolygon", "coordinates": [[SQUARE], tiny]}
    out = simplify_geometry(g, 0.01, min_area=0.5)
    assert out["type"] == "Polygon" and ring_area(out["coordinates"][0]) == 100
