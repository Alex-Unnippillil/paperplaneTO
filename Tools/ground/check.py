"""Validate the uncompressed city vectors and terrain before game packing."""
import collections
import json
import math
from pathlib import Path
import struct
import sys

import numpy as np
import shapely
from shapely.geometry import Point,Polygon

def check(vectors,terrain):
    with terrain.open('rb') as f:
        x0,y0,step,width,height = struct.unpack('<iiiii', f.read(20))
        cm = np.fromfile(f,dtype='<i2').reshape((height,width))
    assert (x0,y0,step,width,height) == (-22528,-9216,32,1441,1089)
    assert cm.min()==0 and 14000 < cm.max() < 15500
    cn = cm[-y0//step,-x0//step]
    assert 300<cn<3000
    print('Height (cm) at CN Tower origin:',cn)
    area = collections.Counter()
    size = collections.Counter()
    length = collections.Counter()
    probes = {
        'CN Tower': Point(0,0),
        'inner harbour': Point(-90,-1400),
        'Toronto Islands': Point(-100,-2980),
        'Billy Bishop': Point(-935,-1517),
        'open lake': Point(2000,-6430),
    }
    hits = collections.Counter()
    peaks = collections.Counter()
    lake_crossings = 0
    low_land = 0
    with vectors.open() as f:
        for index,line in enumerate(f,1):
            kind,metres,xy = json.loads(line)
            size[kind] += 1
            peaks[kind] = max(peaks[kind],len(xy))
            if metres:
                assert len(xy)>=2
                for a,b in zip(xy,xy[1:]):
                    d=math.dist(a,b)
                    assert 0 < d < 20, (index,d)
                    length[kind] += d
                continue
            assert len(xy)>=3 and xy[0]!=xy[-1]
            u,v = zip(*xy)
            assert min(u)>=x0 and max(u)<=x0+step*(width-1)
            assert min(v)>=y0 and max(v)<=y0+step*(height-1)
            assert max(u)-min(u)<=step+.01 and max(v)-min(v)<=step+.01
            signed = .5*sum(a[0]*b[1]-a[1]*b[0] for a,b in zip(xy,xy[1:]+xy[:1]))
            assert signed>0,(kind,index,xy)
            area[kind] += signed
            if len(xy)!=4 or signed < step*step-.01:
                assert Polygon(xy).is_valid,(kind,index,xy)
            if kind=='land':
                if cm[int((v[0]-y0)//step),int((u[0]-x0)//step)]==0:
                    low_land+=1
                if -2000<=u[0]<4000 and -7000<=v[0]<=100:
                    g = Polygon(xy)
                    for name,q in probes.items():
                        if g.covers(q):
                            hits[name]+=1
    print('Vector counts:',dict(size))
    print('Maximum vertices:',dict(peaks))
    print('Area km²:',{k:round(v/1e6,3) for k,v in area.items()})
    print('Length km:',{k:round(v/1e3,3) for k,v in length.items()})
    print('Land probes:',dict(hits),'Land cell corners at lake-level:',low_land)
    assert 615e6<area['land']<645e6 and area['park']>65e6
    assert length['road']>5e6 and size['runway']==2
    assert hits['CN Tower'] and hits['Billy Bishop'] and hits['Toronto Islands']
    assert not hits['open lake'] and not hits['inner harbour']

if __name__=='__main__':
    check(Path(sys.argv[1]),Path(sys.argv[2]))
