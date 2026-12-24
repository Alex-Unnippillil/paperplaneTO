import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import * as T from 'three';
import {Atlas,key} from './src/world.js';
import {meshData} from './src/mesh.js';
import {furniture} from './src/furniture.js';

const data=name=>read(new URL('../Content/City/'+name,import.meta.url));
const grid=data('Terrain.bin'),route=JSON.parse(data('Route.json'));
const local=new Atlas(Buffer.concat([0,1,2].map(i=>data('Toronto.'+i+'.bin'))),grid,route);
const permanent=new Atlas(data('Horizon.bin'),grid,route,true);
const scene=new T.Scene(),uniforms={transition:{value:new T.Vector2(3350,850)},night:{value:0},wet:{value:0}};
function install(city,ids,fixed){
 const {position,info,index}=meshData(city,ids,fixed);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(position,3));
 g.setAttribute('info',new T.BufferAttribute(info,3));
 g.setIndex(new T.BufferAttribute(index,1));
 g.computeBoundingSphere();
 scene.add(new T.Mesh(g));
}
for(let x=-2;x<2;x+=2)for(let y=-2;y<2;y+=2){
 const ids=[key(x,y),key(x+1,y),key(x,y+1),key(x+1,y+1)];
 install(permanent,ids,true);
 for(const id of ids)install(local,[id],false);
}
const step=furniture(local,scene,uniforms),parts=scene.children.filter(o=>o.isInstancedMesh);
assert.equal(parts.length,8);
const counts=()=>parts.map(o=>o.count);
function draw(pos,high){
 const times=[];
 for(let i=0;i<170;i++){
  const t=performance.now();
  step(pos,2*i,high);
  times.push(+(performance.now()-t).toFixed(2));
 }
 console.log(pos,counts(),{slices:times.filter(d=>d>.01).length,peakMs:Math.max(...times)});
}
const point=[410,585,50];
draw(point,true);
for(const part of parts){
 assert(part.count>0&&part.visible&&part.count<=part.instanceMatrix.count,part.name);
 const attr=part.geometry.attributes;
 assert.equal(attr.position.count,attr.fitting.count);
 assert.equal(attr.position.count,attr.normal.count);
 assert(attr.normal.array.every(Number.isFinite));
 for(let i=0;i<part.count;i++){
  const [x,y,z]=part.instanceMatrix.array.slice(i*16+12,i*16+15);
  if(part.name==='Kerbside ledges'){
   const width=Math.hypot(...part.instanceMatrix.array.slice(i*16,i*16+2));
   assert(width>=4&&width<=90);
   assert(z>local.alt(x,y)-2);
   continue;
  }
  assert(Math.abs(z-local.alt(x,y)-.5)<.1);
  assert.equal(local.collision([x,y,z+1.8]),'');
 }
}
const snapshot=parts.map(p=>p.instanceMatrix.array.slice());
step(point,114,true);
assert.deepEqual(snapshot,parts.map(p=>p.instanceMatrix.array));
draw([25,-340,30],true);
draw([-150,-400,20],false);
draw([154,1256,80],true);
draw(point,true);
assert(snapshot.every((m,i)=>m.slice(0,16*parts[i].count).every((v,k)=>v===parts[i].instanceMatrix.array[k])));
step([0,0,1250],116,true);
assert(parts.every(p=>!p.visible));
step([5000,4000,60],117,true);
assert(parts.every(p=>!p.visible));
