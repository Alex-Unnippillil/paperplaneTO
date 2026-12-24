"""Pack deterministic illustrative crowns from mapped Toronto Treed Area polygons.

Source is the City of Toronto Topographic Mapping – Treed Area distribution
(2019 WGS84 ZIP, Open Government Licence – Toronto). Polygon boundaries
come from aerial photography. Individual tree points are inferred, not surveyed.
https://open.toronto.ca/dataset/topographic-mapping-treed-area/

From repo root, after the Building and Ground data preparation steps:
  python Tools/trees.py work/treed.zip work/ground.jsonl work/buildings.jsonl
Dependencies are the same as those used by Tools/ground/ground.py.
"""
import argparse
from hashlib import sha256
from pathlib import Path
import json

import numpy as np
from pyproj import Transformer
import shapefile
import shapely as geo
from shapely.geometry import shape

URL = ('https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/3fcbeed4-faff-4d19-a4b7-1bc1a16d3774/'
       'resource/6344050d-adb1-4706-a220-a4d934c1a206/download/treed-area-wgs84.zip')
HASH = '48dcf21659001b5b3f4612fc4638bbe21d6e2b7c574dcc00f818fcc0623fb149'
DETAIL = (-1792, -4096, 2816, -512)


def mapped_trees(archive):
    if sha256(archive.read_bytes()).hexdigest() != HASH:
        raise ValueError('Check the 2019 City dataset and schema before using another revision.')
    with shapefile.Reader(str(archive)) as src:
        source = [shape(part.__geo_interface__) for part in src.iterShapes() if part.points]
    tr = Transformer.from_crs(4326, 32617, always_xy=True)
    ref_x, ref_y = tr.transform(-79.387057, 43.642566)

    def local(x,y):
        east,north = tr.transform(x,y)
        return east-ref_x,north-ref_y

    regions = geo.transform(source, local, interleaved=False)
    bad = ~geo.is_valid(regions)
    regions[bad] = geo.make_valid(regions[bad])
    geo.prepare(regions)
    print('Treed polygons',len(regions),flush=True)
    return geo.STRtree(regions)


def in_detail(x,y):
    x0,y0,x1,y1 = DETAIL
    return (x>=x0) & (x<x1) & (y>=y0) & (y<y1)


def scatter(mapped):
    # Small batches cap memory. One jittered sample per cell keeps the
    # underlying clumps while avoiding uniform spacing across the canopy.
    rng = np.random.default_rng(20261224)
    blocks = []
    for detail, spacing, bounds in [(False,21,(-22528,-9216,23552,25600)), (True,9,DETAIL)]:
        xmin, ymin, xmax, ymax = bounds
        for y0 in range(ymin, ymax, spacing*48):
            x,y = np.meshgrid(np.arange(xmin,xmax,spacing), np.arange(y0,min(ymax,y0+spacing*48),spacing))
            xy = np.stack((x.ravel(), y.ravel()), axis=1)
            xy = np.round(xy+spacing*rng.uniform(.12,.88,xy.shape),1)
            xy = xy[in_detail(xy[:,0],xy[:,1])==detail]
            if not len(xy):
                continue
            hits,_ = mapped.query(geo.points(xy), predicate='within')
            blocks.append(xy[np.unique(hits)])
    sites = np.concatenate(blocks)
    print('Mapped candidates',len(sites),flush=True)
    return sites


def filter_sites(xy, ground, buildings):
    tree = geo.STRtree(geo.points(xy))
    on_land = np.zeros(len(xy),dtype=bool)
    blocked = np.zeros(len(xy),dtype=bool)
    current, batch, margins = None, [], []

    def flush():
        if not batch:
            return
        lengths = np.fromiter(map(len,batch),dtype=np.int32)
        idx = np.repeat(np.arange(len(batch)), lengths)
        coords = np.concatenate(batch)
        if current in {'building','land','water'}:
            geoms = geo.polygons(geo.linearrings(coords, indices=idx))
        else:
            geoms = geo.linestrings(coords,indices=idx)
        if current == 'land':
            on_land[tree.query(geoms,predicate='covers')[1]] = True
        else:
            blocked[tree.query(geoms,predicate='dwithin',distance=margins)[1]] = True
        batch.clear()
        margins.clear()

    for path in [ground, buildings]:
        with path.open('r',encoding='utf8') as f:
            for line in f:
                if path == ground:
                    if line.startswith('["park"'):
                        continue
                    kind, width, pts = json.loads(line)
                    margin = 2. + width*.5 if kind!='runway' else 35. + width*.5
                else:
                    _,pts = json.loads(line)
                    kind,margin = 'building',3.
                if current != kind or len(batch) >= 8192:
                    flush()
                current = kind
                batch.append(pts)
                margins.append(margin)
        flush()
        print(path.name,'on land',int(on_land.sum()),'excluded',int(blocked.sum()),flush=True)
    return xy[on_land & ~blocked]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('treed',type=Path,help='City archive from '+URL)
    p.add_argument('ground',type=Path)
    p.add_argument('buildings',type=Path)
    p.add_argument('--out',type=Path,default=Path('Content/City/Canopy.bin'))
    args = p.parse_args()
    points = filter_sites(scatter(mapped_trees(args.treed)),args.ground,args.buildings)
    # Raw little-endian signed decimetres, one (east, north) pair per site.
    # Group by kilometre tile, first east then north, including negative cells.
    dm = np.rint(points*10).astype('<i4')
    dm = dm[np.lexsort((dm[:,1]//10000,dm[:,0]//10000))]
    n = int(in_detail(dm[:,0]*.1,dm[:,1]*.1).sum())
    if not (50000<len(dm)<450000 and n>1000):
        raise ValueError(f'Check tree coverage before packing {len(dm)} sites, including {n} detail sites')
    dm.tofile(args.out)
    print(args.out,len(dm),'sites,',n,'in Islands detail region',flush=True)


if __name__=='__main__':
    main()
