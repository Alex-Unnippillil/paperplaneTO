"""Build flight-ground vectors. Inputs/outputs described in Docs/Ground.md."""
import collections
import csv
import json
from pathlib import Path
import sqlite3
import sys

import numpy as np
from pyproj import Transformer
import shapefile
import shapely
from shapely.geometry import shape, LineString, Polygon

if __package__:
    from .shore import DOCKS
else:
    from shore import DOCKS

to_utm = Transformer.from_crs(4326,32617,always_xy=True)
x0,y0 = to_utm.transform(-79.387057,43.642566)
# Classification-based visual widths in metres. No lane counts are implied.
ROAD_M = {
    201100: 15, 201101: 7.5, 201200: 19, 201201: 7, 201300: 15, 201301: 6,
    201400: 11, 201401: 5, 201500: 8, 201600: 6, 201601: 5, 201700: 4.5,
    201801: 7.5, 201803: 6,
}
COAST = {'Lake Ontario','Toronto Harbour','Keating Channel','Mooring Basin','Brigantine Cove'}
GRID = 32
BLOCK = GRID*48


def project(geometry):
    def coords(x,y):
        east,north = to_utm.transform(x,y)
        return east-x0,north-y0
    return shapely.transform(geometry,coords,interleaved=False)


def load_shape(record):
    return project(shape(record.shape.__geo_interface__))


def parts(geometry):
    if geometry.is_empty:
        return
    if hasattr(geometry,'geoms'):
        for item in geometry.geoms:
            yield from parts(item)
    else:
        yield geometry


def validate(geom):
    return geom if geom.is_valid else shapely.make_valid(geom)


def polygons(area):
    """Split holes, orient CCW and snap to decimetres before exporting."""
    for g in parts(area):
        if g.geom_type!='Polygon' or g.area<.25:
            continue
        if len(g.interiors):
            yield from polygons(shapely.constrained_delaunay_triangles(g))
        else:
            ring = g.exterior
            pts = list(ring.coords)[:-1]
            if not ring.is_ccw:
                pts.reverse()
            yield pts


def tiles(geometry, step=GRID):
    xmin,ymin,xmax,ymax = geometry.bounds
    for x in range(int(xmin//step)*step,int(xmax//step+1)*step,step):
        for y in range(int(ymin//step)*step,int(ymax//step+1)*step,step):
            yield x,y,x+step,y+step


def tile_polygons(geometry, tile=GRID):
    """Clip the complete polygons before triangulation. No baked city imagery."""
    for big in tiles(geometry,BLOCK):
        chunk = shapely.clip_by_rect(geometry,*big)
        if chunk.is_empty:
            continue
        chunk = shapely.set_precision(validate(chunk),.1)
        boxes = np.array(list(tiles(chunk,tile)), dtype=int)
        candidates = shapely.box(*boxes.T)
        shapely.prepare(chunk)
        covers = shapely.covers(chunk,candidates)
        for x,y,u,v in boxes[covers].tolist():
            yield [(x,y),(u,y),(u,v),(x,v)]
        edges = (~covers) & shapely.intersects(chunk,candidates)
        for rect in boxes[edges].tolist():
            g = shapely.clip_by_rect(chunk,*rect)
            if g.is_empty:
                continue
            g = shapely.set_precision(validate(g),.1)
            yield from polygons(g)


def surface_vectors(root, emit):
    with shapefile.Reader(str(root/'boundary.zip')) as r:
        boundary = load_shape(r.shapeRecord(0)).buffer(0).simplify(1.25)
    lakes,streams = [],[]
    with shapefile.Reader(str(root/'water.zip')) as r:
        for rec in r.iterShapeRecords():
            coastal = rec.record['WATERBO5'] in COAST
            g = load_shape(rec).buffer(0).simplify(.55 if coastal else 1.4)
            (lakes if coastal else streams).append(g)
    lake = shapely.union_all(lakes,grid_size=.1)
    # Administrative limits predate some port fills. Let the newer mapped
    # waterfront define the final edge within a small margin of the old shore.
    land = boundary.union(boundary.buffer(250).intersection(lake.buffer(200)))
    land = shapely.set_precision(land.difference(lake),.1)
    print('Mapped land area (km²)',round(land.area/1e6,3),flush=True)
    for p in tile_polygons(land):
        emit('land',0,p)
    print('land ready',flush=True)
    for rec in streams:
        if rec.area<36:
            continue
        for p in tile_polygons(rec):
            emit('water',0,p)
    print('water ready',flush=True)
    with shapefile.Reader(str(root/'park.zip')) as sf:
        # Clip only where greenspace extends into the lake, preserving islands and inlets.
        parks = []
        for rec in sf.iterShapeRecords():
            if rec.record['AREA_CLASS'] in {'Building Grounds','Civic Centre Square'}:
                continue
            g = validate(load_shape(rec)).simplify(1.25)
            if g.area > 20:
                parks.append(g)
    park_area = shapely.union_all(parks,grid_size=.1).intersection(land)
    for p in tile_polygons(park_area):
        emit('park',0,p)
    print('parks ready',flush=True)


def lines(name,width,geom,emit,tolerance):
    for g in parts(geom):
        if g.geom_type == 'LineString' and g.length > .5:
            pts = []
            for x,y in g.simplify(tolerance).segmentize(19.8).coords:
                xy = round(x,1),round(y,1)
                if not pts or xy != pts[-1]:
                    pts.append(xy)
            if len(pts)>=2:
                emit(name,width,pts)


def route_vectors(root,emit):
    with sqlite3.connect(root/'roads.gpkg') as db:
        for code,blob in db.execute('SELECT FEATURE_CODE, geom FROM "Centreline - Version 2 - 4326" ORDER BY fid'):
            if code not in ROAD_M or blob is None:
                continue
            # OGC GeoPackage header + variable-length envelope, then standard WKB.
            envelope_bytes = (0,32,48,48,64)[(blob[3]>>1)&7]
            geom = project(shapely.from_wkb(blob[8+envelope_bytes:]))
            lines('motorway' if code in {201100,201101} else 'road', ROAD_M[code], geom,emit,.65)
    print('roads ready',flush=True)
    with shapefile.Reader(str(root/'rail.zip')) as sf:
        for rec in sf.iterShapeRecords():
            lines('rail',1.6 if rec.record['SUBTYPE3']=='Streetcar Track' else 3,load_shape(rec),emit,.5)
    with (root/'runways.csv').open(encoding='utf-8-sig') as fp:
        for row in csv.DictReader(fp):
            if row['airport_ident'] != 'CYTZ' or row['closed']!='0':
                continue
            ends = [(float(row[e+'_longitude_deg']),float(row[e+'_latitude_deg'])) for e in ('le','he')]
            lines('runway',round(.3048*float(row['width_ft']),1),project(LineString(ends)),emit,0)


def build(root,output):
    counts = collections.Counter()
    vertices = collections.Counter()
    with output.open('w',encoding='utf8',newline='\n') as f:
        def emit(kind,width,pts):
            # 0.1 m truncation of GEOS numerical noise only.
            if width==0 and not isinstance(pts[0][0],int):
                pts = [(round(x,1),round(y,1)) for x,y in pts]
                # Snapping a sliver at a cell edge can duplicate a boundary
                # vertex. Resolve it before computing packed roof triangles.
                if len(set(pts)) != len(pts) or not Polygon(pts).is_valid:
                    g = shapely.set_precision(shapely.make_valid(Polygon(pts)),.1)
                    for clean in polygons(g):
                        if clean != pts:
                            emit(kind,width,clean)
                    return
            f.write(json.dumps([kind,width,pts],separators=(',',':'),allow_nan=False)+'\n')
            counts[kind] += 1
            vertices[kind] += len(pts)
        route_vectors(root,emit)
        surface_vectors(root,emit)
        for width, path in DOCKS:
            lines('road',width,LineString(path),emit,0)
    print('features:',counts)
    print('vertices:',vertices)


if __name__=='__main__':
    build(Path(sys.argv[1]),Path(sys.argv[2]))
