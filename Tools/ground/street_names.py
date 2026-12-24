"""Bind the Toronto Centreline names to the streets that are in the game.

Run from the project root with the same Python dependencies as ground.py.
The named subset is independent of the choice of rendering and collision LOD.
"""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import sqlite3
import struct
import sys
import zlib

import shapely

from ground import ROAD_M, lines, project

TABLE = 'Centreline - Version 2 - 4326'
SIZE = 512
# Include a cross-boundary margin so each query only opens one bucket.
PAD = 40


def names_from_city(source):
    rows = defaultdict(set)
    sql = f'SELECT FEATURE_CODE, LINEAR_NAME_FULL_LEGAL, LINEAR_NAME_LABEL, geom FROM "{TABLE}" ORDER BY fid'
    with sqlite3.connect(source.as_uri() + '?mode=ro', uri=True) as db:
        for code, legal, sign, blob in db.execute(sql):
            if code not in ROAD_M or not blob or not sign or sign in ('None', 'Unknown'):
                continue
            # Administrative directions used for unnamed lanes are not street signs.
            if sign.startswith(('Ln ', 'Lane N ', 'Lane S ', 'Lane E ', 'Lane W ')):
                continue
            if code == 201100:
                legal = {'Gardiner XWY': 'Gardiner Expressway', 'DVP': 'Don Valley Parkway',
                         'Allen Rd': 'Allen Road'}.get(sign, sign)
            if not legal or legal == 'None':
                legal = sign

            def store(kind, width, pts):
                shape = tuple(round(v * 10) for point in pts for v in point)
                rows[(round(width * 10), shape)].add((legal.strip(), sign.strip()))

            header = 8 + (0, 32, 48, 48, 64)[(blob[3] >> 1) & 7]
            polyline = project(shapely.from_wkb(blob[header:]))
            lines('road', ROAD_M[code], polyline, store, .65)
    return rows


def game_streets():
    data = b''.join(Path(f'Content/City/Toronto.{i}.bin').read_bytes() for i in range(3))
    assert data[:4] == b'PTO1'
    for i in range(struct.unpack_from('<I', data, 4)[0]):
        x, y, start, length, size = struct.unpack_from('<iiIII', data, 8 + i * 20)
        b = zlib.decompress(data[start:start + length])
        assert len(b) == size
        k = 4
        for _ in range(struct.unpack_from('<I', b)[0]):
            kind, width, n, t = struct.unpack_from('<BHHH', b, k)
            k += 7
            if kind in (5, 6) and width >= 40:
                values = struct.unpack_from(f'<{2*n}h', b, k)
                yield width, tuple(v + 10000 * (y if j % 2 else x) for j, v in enumerate(values))
            k += n * 4 + t * 6
        assert k == size


def export(source, out):
    print('Toronto Centreline SHA-256', sha256(source.read_bytes()).hexdigest(), flush=True)
    city = names_from_city(source)
    names, cells = {}, defaultdict(list)
    matched = total = 0
    for width, pts in game_streets():
        total += 1
        options = city.get((width, pts))
        if not options or len(options) != 1:
            continue
        matched += 1
        key = names.setdefault(next(iter(options)), len(names))
        # Remove the intermediate points added just for terrain following.
        # Preserve all street corners and junctions at decimetre precision.
        line = shapely.LineString(zip(pts[::2], pts[1::2])).simplify(1.6, preserve_topology=False)
        coords = [(int(x), int(y)) for x, y in line.coords]
        if len(coords) < 2:
            continue
        xs, ys = zip(*coords)
        def span(values):
            return range((min(values) - 10*PAD)//(10*SIZE), (max(values) + 10*PAD)//(10*SIZE) + 1)
        for i in span(xs):
            for j in span(ys):
                ox, oy = i * SIZE * 10, j * SIZE * 10
                packed = [key, width, len(coords)]
                for x, y in coords:
                    packed.extend((x-ox, y-oy))
                    ox, oy = x, y
                cells[i, j].append(packed)
    assert matched > 43000 and len(names) < 32768
    labels = '\n'.join(a + ('\t' + b if a != b else '') for a, b in names).encode()
    labels += b'\x00' * (len(labels) % 2)
    raw = bytearray(struct.pack('<4sII', b'PTR1', len(labels), len(cells)) + labels)
    for (i, j), rows in sorted(cells.items()):
        raw.extend(struct.pack('<hhH', i, j, len(rows)))
        for row in sorted(rows):
            raw.extend(struct.pack(f'<{len(row)}h', *row))
    data = zlib.compress(raw, 9)
    print(matched, 'of', total, 'records matched,', len(names), 'labels,', len(cells), 'cells,', len(data), 'bytes')
    out.write_bytes(data)


if __name__ == '__main__':
    export(Path(sys.argv[1]).resolve(strict=True), Path('Content/City/Streets.bin'))
