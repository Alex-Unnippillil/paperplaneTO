import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Atlas} from './src/world.js';
import {towerData} from './src/structure-data.js';
import {towerLayer} from './src/structures.js';
import {permanent} from './src/layers.js';

const load=name=>readFileSync(new URL('../Content/City/'+name+'.bin',import.meta.url));
const atlas=new Atlas(Buffer.concat([0,1,2].map(i=>load('Toronto.'+i))),load('Terrain'),{towerData},true);
const horizon=new Atlas(load('Horizon'),load('Terrain'),{towerData},true);
assert.equal(towerLayer({}),undefined);
assert.ok(towerData.length<685000);
const surface=towerLayer(atlas);
assert.equal(towerLayer(atlas),surface);
let sections=0,models=0,triangles=0,vertices=0,slopes=0,streamed=0;
const signatures=new Set();
const resident=new Set();
const id=f=>[f.cx,f.cy,f.value].join(',');
for(const [tile,{x,y}] of atlas.tiles){
 const stable=new Set(horizon.read(tile).filter(f=>f.type===1).map(id));
 for(const f of atlas.read(tile)){
  if(f.type!==1)continue;
  // The mesher may already hold arbitrary vertices from other features.
  const pos=[1,2,3],info=[5,0,0],indices=[];
  if(!surface.emit(f,pos,info,indices))continue;
  sections++;
  if(!permanent(1,f.value,x,y)){
   streamed++;
   assert.equal(indices.length,0,'a streamed podium emitted a second model');
  }else{
   assert.ok(stable.has(id(f)),'resident plate absent from horizon');
   assert.ok(!resident.has(id(f)),'duplicate plate');
   resident.add(id(f));
  }
  if(!indices.length)continue;
  models++;
  triangles+=indices.length/3;
  vertices+=pos.length/3-1;
  assert.equal(pos.length,info.length);
  assert.ok(pos.every(Number.isFinite)&&info.every(Number.isFinite));
  let bottom=Infinity,top=-Infinity;
  for(let k=3;k<pos.length;k+=3){
   bottom=Math.min(bottom,pos[k+2]);top=Math.max(top,pos[k+2]);
   assert.ok(Math.abs(pos[k]-f.cx)<250&&Math.abs(pos[k+1]-f.cy)<250);
   if(info[k]===1)signatures.add(info[k+1]);
  }
  assert.ok(bottom<=f.base&&Math.abs(top-f.roof)<.011,'model must meet terrain and retain the archive height '+JSON.stringify([x,y,f.cx,f.cy,bottom,f.base,top,f.roof]));
  const p=Float32Array.from(pos),normals=new Float32Array(p.length);
  for(let t=0;t<indices.length;t+=3){
   const a=3*indices[t],b=3*indices[t+1],c=3*indices[t+2];
   assert.ok(Math.min(a,b,c)>=3&&Math.max(a,b,c)<p.length);
   assert.ok(info[a]===1||info[a]===2);
   assert.ok(info[a]===info[b]&&info[a]===info[c]&&info[a+1]===info[b+1]&&info[a+1]===info[c+1]);
   const u=p[b]-p[a],v=p[b+1]-p[a+1],w=p[b+2]-p[a+2];
   const x=p[c]-p[a],y=p[c+1]-p[a+1],z=p[c+2]-p[a+2];
   const nx=v*z-w*y,ny=w*x-u*z,nz=u*y-v*x;
   const area=Math.hypot(nx,ny,nz);
   assert.ok(area>0);
   if(area>1&&Math.abs(nz)>.05*area&&Math.abs(nz)<.99*area)slopes++;
   for(const k of [a,b,c]){
    normals[k]+=nx;normals[k+1]+=ny;normals[k+2]+=nz;
   }
  }
  for(let k=3;k<p.length;k+=3)assert.ok(Math.hypot(normals[k],normals[k+1],normals[k+2])>0,'cancelled normals');
 }
}
for(const seed of [.91,.96,.54,.94,.99])assert.ok(signatures.has(seed));


assert.deepEqual([models,sections,triangles],[90,760,187591]);
assert.ok(streamed&&slopes>1000&&vertices<275000);
console.log('Toronto 3D surface models',{models,sections,streamed,vertices,triangles,slopes});
