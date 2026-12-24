import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {readdirSync,readFileSync as read} from 'node:fs';
import {output} from './pages.mjs';
import {Atlas} from './src/world.js';
import {meshData} from './src/mesh.js';
import {towerData} from './src/structure-data.js';
import {surveyCells,tileName,edgePixels,nearCells,nearName} from './src/survey-grid.js';
import sharp from 'sharp';

const base=process.env.PTO_CITY||'../Content/City';
const html=read(output+'/index.html','utf8');
const [site,route,files]=html.match(/const SITE=(.+?), WORLD=(.+?), FILES=(.+?), WORKER=/).slice(1).map(v=>JSON.parse(v));
assert(html.includes(', PACK=null;'));
const ids=Array.from(html.split('<script>')[0].matchAll(/\sid="([^"]+)"/g),m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate UI id could shadow a control');
for(const id of ['go','free','dash','stunt','mail','send','sendHint','photo','studio','returnFlight','savePhoto','street','streetName','weather','light','help','quality'])assert(ids.includes(id));
assert.deepEqual(route,JSON.parse(read(base+'/Route.json')));
route.towerData=towerData;
const panels=new Set(surveyCells(route).map(([i,j])=>tileName(i,j)));
for(const [i,j] of nearCells(route))panels.add(nearName(i,j));
assert.equal(panels.size,125);
assert.deepEqual(readdirSync(output).sort(),['.nojekyll','Content','NOTICE.md','index.html']);
assert.deepEqual(readdirSync(output+'/Content'),['City']);
assert.deepEqual(readdirSync(output+'/Content/City').sort(),Object.values(site).map(x=>x.url).sort());
assert.equal(files.length,11);
assert.equal(files[10],'Streets.bin');
let initial=0,previous=0;
const raw=name=>read(base+'/'+name);
const buffers={};
for(const [name,entry] of Object.entries(site)){
 assert.match(entry.url,/^[a-zA-Z0-9.]+-[a-f0-9]{16}\.(jpg|webp|bin)$/);
 const bytes=read(output+'/Content/City/'+entry.url);
 assert.equal(bytes.length,entry.bytes);
 assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,16),entry.rev);
 if(panels.delete(name)){
  const m=await sharp(bytes).metadata();
  assert.deepEqual([m.width,m.height,m.format],[edgePixels,edgePixels,'webp']);
  assert(bytes.equals(raw('Detail/'+name)));continue;
 }
 if(!name.endsWith('.jpg'))initial+=bytes.length;
 buffers[name]=entry.packed?inflateSync(bytes):bytes;
}
assert.equal(panels.size,0);
for(const name of files)previous+=raw(name).length;
for(const name of files.slice(3)){
 assert(raw(name).equals(buffers[name]));
 if(name.endsWith('.jpg')){
  const source=await sharp(raw(name)).metadata();
  const mip=await sharp(buffers[name.replace('.jpg','.webp')]).metadata();
  assert.equal(mip.format,'webp');assert.equal(mip.width,2304);
  assert(Math.abs(mip.height-mip.width*source.height/source.width)<1);
 }
}
const atlas=load=>new Atlas(Buffer.concat(files.slice(0,3).map(load)),buffers['Terrain.bin'],route,true);
const full=atlas(raw),compact=atlas(name=>buffers[name]);
assert.deepEqual([...compact.tiles.keys()],[...full.tiles.keys()]);
let buildings=0;
for(const id of full.tiles.keys()){
 // Verify each building record exactly, including the permanent towers used
 // by collision. Mesh comparison also covers local parks and road widths.
 const subset=compact.read(id).filter(b=>b.type===1);
 const original=full.read(id).filter(b=>b.type===1);
 assert.deepEqual(subset,original);
 buildings+=subset.length;
 assert.deepEqual(meshData(full,[id],false),meshData(compact,[id],false));
}
assert.equal(buildings,483679);
assert(initial<previous*.55,'Initial map payload exceeded its budget');
console.log('Pages checks passed for',full.tiles.size,'tiles and',buildings,'buildings.');
console.log('Map before flight:',initial,'bytes, previously',previous);
