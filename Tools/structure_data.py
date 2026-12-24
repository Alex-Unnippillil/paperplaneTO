"""Rebuild the browser's citywide surface models from Toronto 3D Massing.

Follow Docs/Buildings.md through the towers.wkbpack and plates.jsonl stages.
Run python Tools/structure_data.py work/massing/stage Web/src/structure-data.js
using the same Python environment as Tools/buildings.py. No new data source.
"""

import argparse
import base64
from collections import defaultdict
import json
from pathlib import Path
import struct
import zlib

import mapbox_earcut as ear
import numpy as np

from buildings import decode, patches, project


MODELS = {
    657, 2593, 2658, 2654, 2566, 2573, 2617, 2657, 2656, 2608, 2660, 2568,
    2618, 2567, 2649, 2652, 2620, 2606, 2584, 2607, 2609, 3164, 523, 2615,
    2477, 2498, 2644, 3158, 2750, 2751, 2598, 2582, 756, 3166, 3157,
    # Additional midtown, waterfront and outer district surfaces. Choose
    # compact source meshes and avoid repeated IDs and ambiguous roof sections.
    2501, 2499, 2502, 655, 690, 3162, 2553, 696, 764, 2217, 763, 2577,
    2602, 2522, 152, 687, 3165, 2163, 2170, 547, 549, 27, 670,
    926, 754, 928, 403, 546, 562, 541, 542, 543, 565, 401, 2263, 674, 2266,
    587, 647, 918, 650, 648, 2226, 2224, 652, 1052, 98, 1566, 688,
    1044, 1046, 1048, 1045, 678, 646,
}


def contours(path):
    """Match the existing archive sections exactly in its decimetre grid."""
    by_model = defaultdict(list)
    for line in path.read_text().splitlines():
        bid, h, row = line.split(" ", 2)
        height, xy = json.loads(row)
        points = np.rint(np.asarray(xy) * 10).astype(int)
        x, y = points.min(0) + points.max(0)
        by_model[int(bid), float(h)].append((x, y, round(height * 10)))
    return by_model


def triangles(data, base_z):
    points, _, rings, lengths = decode(data)
    points[:, :2] = project(points[:, :2])
    points[:, 2] -= base_z
    starts = np.r_[0, lengths.cumsum()]
    first = np.flatnonzero(rings == np.arange(len(rings)))
    # Orthographic projection onto each face's dominant plane preserves
    # vertical and inclined outlines as well as openings within a surface.
    result = []
    for i, j in zip(first, np.r_[first[1:], len(rings)]):
        face = points[starts[i] : starts[j]]
        if face[:, 2].max() < -1:
            continue
        if len(face) == 4:
            result.append(face[:3])
            continue
        exterior = face[: lengths[i]] - face[0]
        normal = np.cross(exterior[:-1], exterior[1:]).sum(axis=0)
        flat = np.delete(face, np.argmax(np.abs(normal)), axis=1)
        ends = (starts[i + 1 : j + 1] - starts[i]).astype("uint32")
        indices = ear.triangulate_float64(flat, ends)
        result.extend(face[indices].reshape(-1, 3, 3))
    return np.asarray(result)


def mesh(bid, data, base_z, origin):
    tris = triangles(data, base_z)
    # Keep 2 cm precision around the owning roof section.
    coords = np.rint((tris - origin) * 50).astype(np.int32)
    flat = coords.reshape(-1, 3)
    assert abs(flat).max() <= 32767
    vertex, first, index = np.unique(flat, axis=0, return_index=True, return_inverse=True)
    assert len(vertex) < 65536
    # Keep vertices in first-use order for small index deltas.
    order = first.argsort()
    indices = order.argsort()[index].reshape(-1, 3)
    unique = np.unique(np.sort(indices, axis=1), axis=0, return_index=True)[1]
    n = np.cross(coords[:, 1] - coords[:, 0], coords[:, 2] - coords[:, 0])
    keep = np.sort(unique[np.any(n[unique], axis=1)])
    indices = indices[keep]
    # Use unrounded faces for UV orientation. Opposite windings are common
    # within this two-sided data set. Orient each wall to one half-circle
    # before welding, otherwise normals can cancel at shared vertices.
    faces = tris[keep]
    normals = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
    x, y, z = normals.T
    nx, ny, nz = n[keep].T
    horizontal = np.hypot(nx, ny) < abs(nz)
    heading = np.arctan2(x, -y)
    angle = np.rint(heading * 1800 / np.pi).astype(int) % 1800
    radians = angle * np.pi / 1800
    alignment = nx * np.sin(radians) - ny * np.cos(radians)
    # Tiny triangles can rotate after snapping. Use the snapped bearing
    # for these to keep the vertex shader's normal well-defined.
    unstable = abs(alignment) < .94 * np.hypot(nx, ny)
    snapped = np.arctan2(nx, -ny)
    angle[unstable] = np.rint(snapped[unstable] * 1800 / np.pi).astype(int) % 1800
    radians = angle * np.pi / 1800
    flip = np.where(horizontal, nz < 0, nx * np.sin(radians) - ny * np.cos(radians) < 0)
    indices[flip] = indices[flip, ::-1]
    # Remove vertices left behind when discarding degenerate slivers.
    used, indices = np.unique(indices, return_inverse=True)
    # Several city records combine distinct buildings under one ID. Use
    # the extent of the main shaft(s) to limit the signature finishes.
    bearing = np.where(horizontal, 0, 1 + angle)
    east, north, _ = (faces.mean(axis=1) - origin).T
    if bid == 2608:  # Royal Bank Plaza and the Royal York
        bearing[east < -90] += 2048
    if bid == 2620:  # First Canadian Place and adjacent offices
        bearing[np.maximum(abs(east), abs(north)) > 43] += 2048
    if bid == 2568:  # Scotia Plaza and adjoining blocks
        bearing[(abs(east) > 37) | (abs(north) > 43)] += 2048
    return vertex[order[used]], indices.reshape(-1, 3), bearing


def encode(stage, output):
    sections = contours(stage / "plates.jsonl")
    lookup, stream = bytearray(), bytearray()
    total = 0
    included, seen = set(), set()
    for bid, height, zmax, data in patches(stage / "towers.wkbpack"):
        if bid not in MODELS:
            continue
        rows = sections[bid, height]
        x, y, h = rows[0]
        origin = np.array([x / 20, y / 20, 0.])
        assert h == round(height * 10) and bid not in included
        included.add(bid)
        assert seen.isdisjoint(rows) and len(set(rows)) == len(rows)
        assert all(max(abs(e), abs(n)) < 524288 and 0 < value < 4096 for e, n, value in rows)
        seen.update(rows)
        coords, tri, headings = mesh(bid, data, zmax - height, origin)
        assert max(len(rows), len(coords), len(tri)) < 32768
        lookup.extend(struct.pack("<III", len(rows), len(coords), len(tri)))
        lookup.extend(np.array(rows, dtype="<i4").tobytes())
        record = bytearray()
        record.extend(np.diff(coords, axis=0, prepend=0).astype("<i2").T.tobytes())
        record.extend(np.diff(tri.ravel(), prepend=0).astype("<i2").tobytes())
        record.extend(headings.astype("<u2").tobytes())
        stream.extend(record)
        total += len(tri)
        print(bid, len(rows), len(coords), len(tri), len(zlib.compress(record, 9)), flush=True)
    assert included == MODELS
    # Local tile workers only need the small table of sections replaced
    # by resident geometry. They never need to inflate the surface stream.
    encoded = base64.b64encode(lookup).decode() + "." + base64.b64encode(zlib.compress(stream, 9)).decode()
    print(total, len(encoded))
    output.write_text(
        "// Toronto 3D Massing, City of Toronto Open Data. Generated by Tools/structure_data.py.\n"
        "export const towerData='" + encoded + "';\n",
        encoding="ascii",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    encode(args.stage, args.output)
