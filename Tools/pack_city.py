"""Pack UTM space JSONL layers into independently compressed 1 km tiles.
Run from project root: python Tools/pack_city.py --inputs work
"""
import struct, math, json, zlib, argparse, collections, time, pathlib, sys
import numpy as np
from mapbox_earcut import triangulate_int32
from ground.shore import offshore_structure
from pathlib import Path
types={'building':1,'land':2,'water':3,'park':4,'road':5,'motorway':6,'rail':7,'runway':8}
ap=argparse.ArgumentParser()
ap.add_argument('--inputs',type=Path,default=Path('work'))
ap.add_argument('--sample',action='store_true')
ap.add_argument('--output',type=Path,default=Path('Content/City/Toronto.bin'))
args=ap.parse_args()
route=json.load(open('Content/City/Route.json'))
tiles=collections.defaultdict(bytearray);ns=collections.Counter();tot=collections.Counter()
stats=collections.Counter()
endpoints={}
seen_buildings=set()
def write(kind,value,ring):
    # Rounding precedes tessellation so GPU coordinates and physics agree.
    tp=types[kind]
    if tp==1 and offshore_structure(value,ring):
        stats['offshore_filtered']+=1;return
    xy=[]
    for x,y in ring:
        p=(round(x*10),round(y*10))
        if not xy or xy[-1]!=p:xy.append(p)
    if tp<5 and xy and xy[0]==xy[-1]:xy.pop()
    n=len(xy)
    if n<(3 if tp<5 else 2): stats['degenerate']+=1;return
    x=sum(p[0] for p in xy)/(10*n);y=sum(p[1] for p in xy)/(10*n)
    if tp==1:
        rx,ry=route['rogers']
        if ((185 < x < 281 and 1175 < y < 1245 and value in (8.4,80.4,17.8,100.5)) or (x*x+y*y<37**2 or (value>=500 and abs(x)<120 and abs(y)<120)) or
           ((x-rx)**2/122**2+(y-ry)**2/114**2<1.0)):
            stats['landmark_components_replaced']+=1;return
    ix,iy=math.floor(x/1000),math.floor(y/1000)
    pts=[(a-ix*10000,b-iy*10000) for a,b in xy]
    if n>65535 or any(abs(a)>32767 or abs(b)>32767 for a,b in pts):
        raise ValueError(f'split oversized feature {kind} {n} near {x},{y}')
    tri=[]
    if tp<5:
        area=sum(pts[i-1][0]*pts[i][1]-pts[i-1][1]*pts[i][0] for i in range(n))
        if area==0:stats['degenerate']+=1;return
        if area<0:pts.reverse()
        if n==4 and kind in ('land','park','water'):
            # Share the elevation grid's SW–NE diagonal when drawing a full square.
            sw=min(range(4),key=lambda i:sum(pts[i]))
            pts=pts[sw:]+pts[:sw]
        if n==3:tri=[0,1,2]
        elif n==4 and all((pts[i-1][0]-pts[i-2][0])*(pts[i][1]-pts[i-1][1])>(pts[i-1][1]-pts[i-2][1])*(pts[i][0]-pts[i-1][0]) for i in range(n)):
            tri=[0,1,2,0,2,3]
        else:
            tri=triangulate_int32(np.asarray(pts,dtype=np.int32),endpoints.setdefault(n,np.array([n],dtype=np.uint32))).tolist()
        if not tri:stats['degenerate']+=1;return
    q=round(float(value or 0)*10)
    data=struct.pack('<BHHH'+str(n*2)+'h'+str(len(tri))+'H',tp,max(0,min(65535,q)),n,len(tri)//3,*(v for p in pts for v in p),*tri)
    if tp==1:
        # Suppress coincident faces, including rings whose first point changed.
        start=min(range(n), key=pts.__getitem__)
        key=(ix,iy,q,struct.pack('<'+str(2*n)+'h',*(u for p in pts[start:]+pts[:start] for u in p)))
        if key in seen_buildings:
            stats['duplicate_buildings']+=1;return
        seen_buildings.add(key)
    tiles[ix,iy].extend(data);ns[ix,iy]+=1;tot[kind]+=1
    stats['plan_vertices']+=n;stats['roof_and_surface_triangles']+=len(tri)//3
for k,fn in enumerate(['buildings-sample' if args.sample else 'buildings','ground']):
    f=args.inputs/(fn+'.jsonl')
    if args.sample and not f.exists():continue
    print('Processing',f,flush=True)
    with open(f) as fp:
        for i,line in enumerate(fp):
            row=json.loads(line)
            if k:write(*row)
            else:write('building',*row)
            if i%100000==99999:print(i+1,flush=True)
out=args.output
out.parent.mkdir(parents=True,exist_ok=True)
with open(out,'wb') as f:
    f.write(struct.pack('<4sI',b'PTO1',len(tiles)));start=8+20*len(tiles);f.seek(start)
    table=[]
    for (x,y),tile in sorted(tiles.items()):
        raw=struct.pack('<I',ns[x,y])+tile;comp=zlib.compress(raw,6)
        table.append(struct.pack('<iiIII',x,y,f.tell(),len(comp),len(raw)));f.write(comp)
    f.seek(8);f.write(b''.join(table))
info=dict(features=dict(tot),details=dict(stats),tiles=len(ns),busiest_tile=ns.most_common(1),bytes=out.stat().st_size)
print(json.dumps(info,indent=2))
out.with_suffix('.json').write_text(json.dumps(info,indent=2)+'\n')

# Split the complete archive without padding. The in-memory offsets address its concatenation.
raw=out.read_bytes()
length=(len(raw)+2)//3
for i in range(3):
    piece=out.with_suffix('.'+str(i)+'.bin')
    piece.write_bytes(raw[i*length:(i+1)*length])
out.unlink()
