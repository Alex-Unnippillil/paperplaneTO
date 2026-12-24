"""Convert the City's December 2026 shapefile and multipatch release to metre-scale JSONL.

See Docs/Buildings.md for the pinned inputs and commands. The source .prj specifies
Web Mercator despite the WGS84 archive name. Never subtract EPSG:3857 coordinates
as if they were ground metres.
"""

import argparse
import io
import json
import shutil
import struct
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import pyproj
import shapely as sh

UTM = pyproj.Transformer.from_crs(3857, 32617, always_xy=True)
ORIGIN = pyproj.Transformer.from_crs(4326, 32617, always_xy=True).transform(-79.387057, 43.642566)
ENCODER = json.JSONEncoder(separators=(",", ":"), allow_nan=False)


def project(coords):
    x, y = UTM.transform(coords[:, 0], coords[:, 1])
    return np.column_stack((x - ORIGIN[0], y - ORIGIN[1]))


def emit(out, shapes, heights, tolerance):
    """Decimetre vertices. Drop slivers and holes and return simple CCW contours."""
    if len(shapes) == 0:
        return
    shapes = sh.simplify(shapes, tolerance, preserve_topology=False)
    shapes, index = sh.get_parts(shapes, return_index=True)
    use = sh.area(shapes) >= 1
    shapes = sh.set_precision(shapes[use], 0.1)
    heights = np.asarray(heights)[index[use]]
    shapes, index = sh.get_parts(shapes, return_index=True)
    use = sh.area(shapes) >= 1
    rings = sh.get_exterior_ring(shapes[use])
    # Render only external walls. The packed tile format has no hole indices.
    rings = sh.orient_polygons(sh.polygons(rings))
    coords, ids = sh.get_coordinates(rings, return_index=True)
    breaks = np.flatnonzero(np.diff(ids, prepend=-1, append=-1))
    coords = np.round(coords, 1).tolist()
    for start, stop, h in zip(breaks[:-1], breaks[1:], heights[index[use]]):
        out.write(ENCODER.encode([round(float(h), 1), coords[start : stop - 1]]) + "\n")


def footprint_batches(folder, source_label, batch, minimum_area=None):
    """Stream projected exterior shells from the City shapefile.

    Read record offsets from the ESRI index, then gather exterior XY pairs in
    bounded batches. Byte offsets and names are verified against the pinned DBF.
    """
    stem = folder / "3DMassingShapefile_2026_WGS84"
    with stem.with_suffix(".dbf").open("rb") as f:
        count, skip, width = struct.unpack("<IHH", f.read(12)[4:])
        f.seek(32)
        fields = [f.read(32)[:11].strip(b"\0") for _ in range(7)]
    if (count, skip, width) != (3221737, 257, 420) or fields[1:4] != [
        b"source",
        b"baseelev",
        b"bldgheight",
    ]:
        raise ValueError("Unexpected source. See Docs/Buildings.md for the 2026 archive.")
    source = np.memmap(
        stem.with_suffix(".dbf"),
        dtype=[
            ("del", "S1"),
            ("id", "S11"),
            ("source", "S30"),
            ("base", "S31"),
            ("height", "S31"),
            ("tile", "S254"),
            ("perim", "S31"),
            ("area", "S31"),
        ],
        mode="r",
        offset=skip,
        shape=(count,),
    )
    idx = np.memmap(stem.with_suffix(".shx"), dtype=">u4", mode="r", offset=100).reshape(-1, 2)
    raw = np.memmap(stem.with_suffix(".shp"), dtype="u1", mode="r")
    words = raw.view("<i4")
    for chunk in range(0, count, batch):
        rows = source[chunk : chunk + batch]
        ids = (
            np.flatnonzero((rows["source"] == source_label.ljust(30)) & (rows["height"] != b" " * 31))
            + chunk
        )
        ids = ids[source["height"][ids].astype(float) >= 0.5]
        if minimum_area is not None:
            ids = ids[source["area"][ids].astype(float) > minimum_area]
        if not len(ids):
            continue
        # Offsets are in 16-bit words, including the 8-byte record prefix.
        # PolygonZ stores part and point counts at 44 and 48 bytes respectively.
        # For multi-part records, the second part starts after the first exterior.
        off = idx[ids, 0].astype("i8") * 2
        if not (words[(off + 8) // 4] == 15).all():
            raise ValueError("Expected PolygonZ records")
        nparts = words[(off + 44) // 4]
        sizes = np.where(nparts == 1, words[(off + 48) // 4], words[(off + 56) // 4])
        ij = np.repeat(np.arange(len(ids)), sizes)
        start = off + 52 + 4 * nparts
        pos = start[ij] // 4 + 4 * (np.arange(len(ij)) - (sizes.cumsum() - sizes)[ij])
        coords = words[pos[:, None] + np.arange(4)].view("<f8")
        rings = sh.linearrings(project(coords), indices=ij)
        yield source["id"][ids].astype(int), source["height"][ids].astype(float), sh.polygons(rings)


def simple(folder, output):
    """Single-level roof footprints from the Geospatial Competency Centre."""
    with output.open("w", encoding="ascii", newline="\n") as out:
        batches = footprint_batches(folder, b"Geospatial Competency Centre", 32768)
        for i, (_, heights, shapes) in enumerate(batches):
            emit(out, shapes, heights, 0.14)
            if i % 10 == 0:
                print("Simple batch", i, flush=True)


def patches(path):
    """Read staged ISO WKB MultipolygonZ, ignoring malformed rings.

    The 2026 release includes two-point rings. GEOS rejects the full feature if
    one of its many faces has such a ring, so extract each face independently.
    """
    with path.open("rb") as f:
        while header := f.read(24):
            bid, h, zmax, size = struct.unpack("<iddI", header)
            data = f.read(size)
            if len(data) != size:
                raise ValueError("Truncated multipatch input")
            if data[:5] != b"\x01\xee\x03\0\0":
                raise ValueError("Expected little-endian WKB multipolygon Z")
            yield bid, h, zmax, data


def decode(data):
    """Select valid-length rings in 3D before any axis projection."""
    count = struct.unpack_from("<I", data, 5)[0]
    offset = 9
    ring_offsets, sizes, indices = [], [], []
    for _ in range(count):
        order, kind, nr = struct.unpack_from("<BII", data, offset)
        if order != 1 or kind != 1003:
            raise ValueError("Expected little-endian WKB polygon Z")
        offset += 9
        start = len(sizes)
        for part in range(nr):
            n = struct.unpack_from("<I", data, offset)[0]
            offset += 4
            if n >= 4 and (part == 0 or len(sizes) > start):
                ring_offsets.append(offset)
                sizes.append(n)
                indices.append(start)
            offset += n * 24
    if offset != len(data):
        raise ValueError("Invalid WKB length")
    # A single buffer view works across the unaligned WKB prefixes.
    view = np.ndarray((max(0, len(data) - 23), 3), dtype="<f8", buffer=data, strides=(1, 8))
    sizes = np.array(sizes, dtype="i8")
    ids = np.repeat(np.arange(len(sizes)), sizes)
    a = np.array(ring_offsets, dtype="i8") - 24 * (sizes.cumsum() - sizes)
    pts = view[a[ids] + 24 * np.arange(len(ids))]
    return pts, ids, np.asarray(indices, dtype="i8"), sizes


def landmarks(raw, out_path):
    """Cut landmark triangles directly from 3D faces, including vertical walls."""
    import mapbox_earcut as ear

    names = {2612: "cn", 2681: "rogers", 3786: "hall"}
    with out_path.open("w", encoding="ascii", newline="\n") as out:
        seen = set()
        for bid, h, _, data in patches(raw):
            if bid not in names:
                continue
            pts, _, indices, sizes = decode(data)
            pts[:, :2] = project(pts[:, :2])
            if np.linalg.norm(pts[0, :2]) > 2000:
                continue
            pts[:, 2] -= 74.7
            starts = np.r_[0, sizes.cumsum()]
            first = np.flatnonzero(indices == np.arange(len(indices)))
            total = 0
            for i, j in zip(first, np.r_[first[1:], len(indices)]):
                face = pts[starts[i] : starts[j]]
                # Orthographic projection onto the dominant plane avoids a
                # collapsed outline when a face is parallel to the Z axis.
                if face[:, 2].max() < -1:
                    continue
                if len(face) == 4:
                    tri = face[:3].reshape(1, 3, 3)
                else:
                    base = face[: sizes[i]] - face[0]
                    normal = np.cross(base[:-1], base[1:]).sum(axis=0)
                    xy = np.delete(face, np.argmax(np.abs(normal)), axis=1)
                    ends = (starts[i + 1 : j + 1] - starts[i]).astype("uint32")
                    tris = ear.triangulate_float64(xy, ends)
                    tri = face[tris].reshape(-1, 3, 3)
                for coords in np.round(tri, 2).tolist():
                    key = tuple(sorted(map(tuple, coords)))
                    if key in seen or len(set(key)) != 3:
                        continue
                    seen.add(key)
                    out.write(ENCODER.encode([names[bid], coords]) + "\n")
                    total += 1
            print(names[bid], h, total, np.min(pts, axis=0), np.max(pts, axis=0), flush=True)


def planning(folder, output):
    """Union City Planning projected patches. Store their IDs for 3D replacements."""
    groups = {}
    for ids, heights, shapes in footprint_batches(folder, b"City Planning", 65536, 1.0):
        # Consolidate duplicate projected faces before performing a 2D union.
        keys = sh.to_wkb(sh.normalize(shapes))
        for bid, height, key in zip(ids, heights, keys):
            groups.setdefault((int(bid), float(height)), {})[key] = None
    print("Unique planning faces", len(groups), sum(map(len, groups.values())), flush=True)
    with output.open("w", encoding="ascii", newline="\n") as out:
        for (bid, height), keys in sorted(groups.items()):
            parts = sh.from_wkb(list(keys))
            invalid = ~sh.is_valid(parts)
            if invalid.any():
                parts[invalid] = sh.buffer(parts[invalid], 0)
            poly = sh.union_all(parts)
            buf = io.StringIO()
            emit(buf, [poly], [height], 0.3)
            for line in buf.getvalue().splitlines():
                out.write(str(bid) + " " + line + "\n")


def roof_plates(data, zmax, height):
    """Convert a stack of 3D storeys into playable stepped extrusions.

    Collapse repeated storey outlines, keeping the highest. Merge nearly level
    roof triangles, working down from the top, and reject hidden slabs. The
    resulting extrusions can be nested e.g. a tower over a lower podium.
    """
    xyz, _, key, sizes = decode(data)
    if not len(sizes):
        return []
    start = sizes.cumsum() - sizes
    z = np.maximum.reduceat(xyz[:, 2], start) - zmax + height
    # Vector shoelace in the small local frame. Web Mercator areas shrink
    # by roughly cos(latitude)^2 at ground level. Final areas use UTM.
    x = xyz[:, 0] - xyz[0, 0]
    y = xyz[:, 1] - xyz[0, 1]
    cross = x * np.roll(y, -1) - y * np.roll(x, -1)
    cross[start + sizes - 1] = 0
    area = np.abs(np.add.reduceat(cross, start)) * 0.262
    use = (key == np.arange(len(key))) & (z > 1.0)
    use &= (area > 14) | ((area > 1.5) & (z >= height - 9))
    if not use.any():
        return []
    ids = np.flatnonzero(use)
    lengths = sizes[ids]
    indices = np.repeat(np.arange(len(ids)), lengths)
    offsets = start[ids] - (lengths.cumsum() - lengths)
    pts = xyz[offsets[indices] + np.arange(len(indices)), :2]
    geoms = sh.polygons(sh.linearrings(project(pts), indices=indices))
    geoms = sh.normalize(sh.simplify(geoms, 0.2, preserve_topology=False))
    high = z[ids]
    order = np.argsort(-high, kind="stable")
    _, unique = np.unique(sh.to_wkb(geoms[order]), return_index=True)
    order = order[np.sort(unique)]
    # Limit tessellation where detailed balcony or roof machinery faces
    # are far smaller than the exterior shell.
    if len(order) > 360:
        rank = area[ids[order]] * (1 + 3 * (high[order] > height - 9))
        order = order[np.sort(np.argsort(-rank, kind="stable")[:360])]
    remaining = list(order[::-1])
    plates, covered = [], sh.Polygon()
    while remaining:
        top = float(high[remaining[-1]])
        group = []
        while remaining and high[remaining[-1]] >= top - 2.5:
            group.append(remaining.pop())
        parts = geoms[group]
        invalid = ~sh.is_valid(parts)
        if invalid.any():
            parts[invalid] = sh.buffer(parts[invalid], 0)
        shape = sh.union_all(parts)
        for part in sh.get_parts(shape):
            if part.geom_type != "Polygon" or part.area < 12:
                continue
            shell = sh.Polygon(part.exterior).simplify(0.28, preserve_topology=False)
            if shell.is_empty or shell.area < 12:
                continue
            added = shell.difference(covered).area
            if added < max(10, min(125, 0.055 * shell.area)):
                continue
            plates.append((shell, top))
            covered = covered.union(shell)
    if not plates:
        return []
    # Keep the city's height for the crown even if there is an antenna or
    # a small parapet above the highest roof plate retained by this LOD.
    plates[0] = (plates[0][0], height)
    return plates


def towers(path, output):
    with output.open("w", encoding="ascii", newline="\n") as out:
        for i, (bid, h, zmax, data) in enumerate(patches(path)):
            if i % 25 == 0:
                print("Roof model", i, flush=True)
            try:
                plates = roof_plates(data, zmax, h)
                if not plates:
                    continue
                shapes, heights = zip(*plates)
                buf = io.StringIO()
                emit(buf, list(shapes), heights, 0.18)
                for line in buf.getvalue().splitlines():
                    out.write(str(bid) + " " + str(h) + " " + line + "\n")
            except sh.errors.GEOSException as e:
                print("Falling back to massing outline for", bid, str(e), file=sys.stderr)


def combine(simple_file, planning_file, plates_file, output):
    """Keep one set of planning shapes per building/height key."""
    replacement = defaultdict(list)
    for row in plates_file.read_text(encoding="ascii").splitlines():
        bid, h, record = row.split(" ", 2)
        replacement[int(bid), round(float(h), 1)].append(record)
    claimed = set()
    counts = {"tall_models": 0, "plates": 0, "other_planning": 0}
    temp = output.with_suffix(".partial")
    with temp.open("w", encoding="ascii", newline="\n") as out:
        with simple_file.open("r", encoding="ascii") as base:
            shutil.copyfileobj(base, out)
        with planning_file.open("r", encoding="ascii") as planning_rows:
            for row in planning_rows:
                bid, entry = row.split(" ", 1)
                h, _ = json.loads(entry)
                key = int(bid), h
                if key not in replacement:
                    out.write(entry)
                    counts["other_planning"] += 1
                elif key not in claimed:
                    claimed.add(key)
                    for record in replacement[key]:
                        out.write(record + "\n")
                    counts["tall_models"] += 1
                    counts["plates"] += len(replacement[key])
    if len(claimed) != 301:
        raise ValueError(f"Expected 301 City Planning tower replacements. Found {len(claimed)}")
    temp.replace(output)
    print("Assembly", counts, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "shapefiles", type=Path, help="Directory containing the December 2026 .shp, .dbf and .shx"
    )
    parser.add_argument("stage", type=Path, help="Output of read_multipatch.py")
    parser.add_argument("output", type=Path, help="Input directory for pack_city.py")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    temp = args.stage
    landmarks(temp / "landmarks.wkbpack", args.output / "landmarks.jsonl")
    simple(args.shapefiles, temp / "simple.jsonl")
    planning(args.shapefiles, temp / "planning.jsonl")
    towers(temp / "towers.wkbpack", temp / "plates.jsonl")
    combine(
        temp / "simple.jsonl",
        temp / "planning.jsonl",
        temp / "plates.jsonl",
        args.output / "buildings.jsonl",
    )


if __name__ == "__main__":
    main()
