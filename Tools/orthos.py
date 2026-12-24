"""Fetch georeferenced City of Toronto open orthophoto tiles and build two map layers via GDAL.
Run from the repository root with pyproj and GDAL CLI installed. Cache is reused.
Source https://open.toronto.ca/dataset/web-map-services/
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess,math,sys,os
from pyproj import Transformer
cache=Path(os.environ.get('PTO_WORK','work'))/'tiles'
cache.mkdir(parents=True,exist_ok=True)
origin=(630090.9167371086,4833438.603138907)
tr=Transformer.from_crs(32617,3857,always_xy=True)
half=20037508.342789244
def download(args):
    z,x,y=args
    f=cache/f'{z}-{x}-{y}.jpg'
    url=f'https://gis.toronto.ca/arcgis/rest/services/basemap/cot_ortho/MapServer/tile/{z}/{y}/{x}'
    for attempt in range(2):
        if f.exists() and f.read_bytes()[:2] in (b'\xff\xd8',b'\x89P'): return (x,y,f.resolve())
        subprocess.run(['curl','--silent','--fail','--max-time','35','-L',url,'-o',str(f)])
    if f.exists() and f.read_bytes()[:2] in (b'\xff\xd8',b'\x89P'): return (x,y,f.resolve())
    print('Missing',z,x,y,flush=True)
    return None
def map_layer(name,bounds,z,width,height):
    extent=[b+origin[i%2] for i,b in enumerate(bounds)]
    xmin,ymin,xmax,ymax=tr.transform_bounds(*extent)
    tile=half*2/2**z
    left=math.floor((half+xmin)/tile);top=math.floor((half-ymax)/tile)
    nx=1+math.floor((half+xmax)/tile)-left;ny=1+math.floor((half-ymin)/tile)-top
    print(name,nx,ny,flush=True)
    jobs=[(z,x,y) for x in range(left,left+nx) for y in range(top,top+ny)]
    with ThreadPoolExecutor(6) as pool:
        parts=list(filter(None,pool.map(download,jobs)))
    print('Received',len(parts),'of',len(jobs),flush=True)
    if len(parts)<0.95*len(jobs): raise RuntimeError('too many missing tiles')
    vrt=cache/(name+'.vrt')
    with vrt.open('w') as fp:
        fp.write(f'<VRTDataset rasterXSize="{nx*256}" rasterYSize="{ny*256}"><SRS>EPSG:3857</SRS><GeoTransform>{left*tile-half},{tile/256},0,{half-top*tile},0,{-tile/256}</GeoTransform>')
        for i in (1,2,3):
            fp.write(f'<VRTRasterBand dataType="Byte" band="{i}">')
            for x,y,path in parts:
                fp.write(f'<SimpleSource><SourceFilename relativeToVRT="1">{path.name}</SourceFilename><SourceBand>{i}</SourceBand><SrcRect xOff="0" yOff="0" xSize="256" ySize="256"/><DstRect xOff="{(x-left)*256}" yOff="{(y-top)*256}" xSize="256" ySize="256"/></SimpleSource>')
            fp.write('</VRTRasterBand>')
        fp.write('</VRTDataset>')
    tmp=str(cache/(name+'.tif'))
    subprocess.run(['gdalwarp','-overwrite','-t_srs','EPSG:32617','-te',*map(str,extent),'-ts',str(width),str(height),'-r','bilinear',str(vrt),tmp],check=True)
    dst=Path('Content/City')/(name+'.jpg')
    subprocess.run(['gdal_translate','--config','GDAL_PAM_ENABLED','NO','-of','JPEG','-co','QUALITY=84',tmp,str(dst)],check=True)
    print(dst,dst.stat().st_size)
if __name__=='__main__':
    if len(sys.argv)==1 or 'Toronto' in sys.argv: map_layer('Toronto',[-2600,-2000,3600,3000],17,7168,5760)
    if len(sys.argv)==1 or 'City' in sys.argv: map_layer('City',[-22000,-8000,23000,25000],14,6400,4736)
