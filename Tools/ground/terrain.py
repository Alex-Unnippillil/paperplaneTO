"""Sample City of Toronto's 2023 triangle mesh in local UTM metres."""
from pathlib import Path
import struct
import sys
import zipfile
import numpy as np
from pyproj import Transformer

X_MIN, Y_MIN, STEP, COLS, ROWS = -22528, -9216, 32, 1441, 1089
LAKE = 74.7  # reference plane in CGVD2013 (m), dominant flat level of the TIN
X0, Y0 = Transformer.from_crs(4326, 32617, always_xy=True).transform(-79.387057, 43.642566)
project = Transformer.from_crs(2952, 32617, always_xy=True)
# Fixed 168-byte polygon-Z records (8-byte record header, 160-byte payload).
# The Toronto TIN has a single part with three vertices and a duplicate endpoint.
triangle = np.dtype({
    'names': ['length','kind','parts','points','xy','z'],
    'formats': ['>i4','<i4','<i4','<i4',('<f8',(3,2)),('<f8',3)],
    'offsets': [4,8,44,48,56,136], 'itemsize': 168
})


def interpolate(buf, out):
    t = np.frombuffer(buf, dtype=triangle)
    if not ((t['kind'] == 15) & (t['parts'] == 1) & (t['points'] == 4) & (t['length'] == 80)).all():
        raise ValueError("Unexpected Toronto TIN polygon layout")
    x,y = project.transform(t['xy'][:,:,0],t['xy'][:,:,1])
    x = (x - X0 - X_MIN) / STEP
    y = (y - Y0 - Y_MIN) / STEP
    xlo = np.maximum(np.ceil(x.min(axis=1)).astype(int),0)
    ylo = np.maximum(np.ceil(y.min(axis=1)).astype(int),0)
    dx = np.maximum(np.minimum(np.floor(x.max(axis=1)).astype(int), COLS-1) - xlo + 1, 0)
    dy = np.maximum(np.minimum(np.floor(y.max(axis=1)).astype(int), ROWS-1) - ylo + 1, 0)
    # Enumerate only grid nodes inside triangle envelopes.
    count = dx*dy
    i = np.repeat(np.arange(len(t)), count)
    if not len(i):
        return
    index = np.arange(len(i)) - (count.cumsum() - count)[i]
    X = xlo[i]+index%dx[i]
    Y = ylo[i]+index//dx[i]
    a, b, c = x[i].T
    d, e, f = y[i].T
    det = (e-f)*(a-c) + (c-b)*(d-f)
    with np.errstate(invalid='ignore',divide='ignore'):
        u = ((e-f)*(X-c)+(c-b)*(Y-f))/det
        v = ((f-d)*(X-c)+(a-c)*(Y-f))/det
    keep = (u>=-1e-7)&(v>=-1e-7)&(u+v<=1.0000001)&np.isfinite(u)&np.isfinite(v)
    za,zb,zc = t['z'][i[keep]].T
    out[Y[keep],X[keep]] = zc+u[keep]*(za-zc)+v[keep]*(zb-zc)


def build(source, output):
    grid = np.full((ROWS,COLS), np.nan)
    count=0
    with zipfile.ZipFile(source) as pack:
        with pack.open('2023_TIN.shp') as shp:
            shp.read(100)
            while chunk := shp.read(168*50000):
                count += len(chunk)//168
                interpolate(chunk,grid)
    print('triangles', count, 'grid samples', np.isfinite(grid).sum(), 'min, max CGVD2013',np.nanmin(grid),np.nanmax(grid))
    print('CN ground', grid[-Y_MIN//STEP,-X_MIN//STEP], 'lake checks',grid[180,704], grid[212,732])
    # Set points outside measured coverage to lake level.
    cm = np.rint((np.nan_to_num(grid, nan=LAKE)-LAKE)*100).clip(0,32767).astype('<i2')
    if not (300 < cm[-Y_MIN//STEP,-X_MIN//STEP] < 3000 and 14000 < cm.max() < 15500):
        raise ValueError('Unexpected terrain datum or units')
    with output.open('wb') as f:
        f.write(struct.pack('<5i',X_MIN,Y_MIN,STEP,COLS,ROWS))
        f.write(cm.tobytes())


if __name__ == '__main__':
    build(Path(sys.argv[1]),Path(sys.argv[2]))
