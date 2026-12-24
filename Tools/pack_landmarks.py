"""Colour, ground-register and preserve the public 3D model's landmark triangles."""
import json,struct,sys
from pathlib import Path
from collections import Counter
from math import floor
base=Path('Content/City')
dem=(base/'Terrain.bin').read_bytes()
x0,y0,step,w,h=struct.unpack_from('<5i',dem)
def height(x,y):
    x=(x-x0)/step;y=(y-y0)/step;i=floor(x);j=floor(y);a=x-i;b=y-j;k=j*w+i
    z=lambda q:struct.unpack_from('<h',dem,20+2*q)[0]*.01
    return z(k)*(1-max(a,b))+z(k+w+1)*min(a,b)+z(k+1 if a>b else k+w)*abs(a-b)
offset={'cn':height(0,0)+2.87,'rogers':height(-168,-106)+4.03,'hall':height(230,1224)-15.54}
data=bytearray();counts=Counter()
for line in open(sys.argv[1]):
    name,tri=json.loads(line)
    if name not in offset:continue
    pts=[(x,y,z+offset[name]) for x,y,z in tri]
    z=sum(v[2] for v in tri)/3
    if name=='cn':
        color=1
        if 330<z<362 or 437<z<453:color=3 if 338<z<352 or 442<z<449 else (7 if z>358 else 2)
        elif z>=454:color=4 if int((z-452)/9)%2==0 else 5
        elif z<6:color=7
    elif name=="hall":
        color=1 if z<35 else (3 if z>50 else 7)
    else:
        color=5 if z>39 else 7 if z>32 else 3 if z>14 else 1
        if 35<z<36 or 24<z<26:color=6
    data.extend(struct.pack('<B9f',color,*(v for p in pts for v in p)))
    counts[name]+=1
assert counts['cn']>100 and counts['rogers']>100
(base/'Landmarks.bin').write_bytes(struct.pack('<I',sum(counts.values()))+data)
print('Ground corrections',offset,'Triangles',counts)
