import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {Atlas,key} from './src/world.js';
import {airport} from './src/airport.js';

const read=name=>readFileSync(new URL('../Content/City/'+name,import.meta.url));
const city=new Atlas(Buffer.concat([0,1,2].map(i=>read('Toronto.'+i+'.bin'))),read('Terrain.bin'),JSON.parse(read('Route.json')));
const scene=new T.Scene(),pos=[-712,-1332,45];
const step=airport(city,scene,{wet:{value:0},night:{value:0},rain:{value:0}});
const runway=scene.getObjectByName('Toronto Island runways').geometry;
const planes=scene.getObjectByName('Island turboprops');
const carts=scene.getObjectByName('Apron service convoy');
assert.equal(scene.children.length,5);
assert.equal(planes.count,5);assert.equal(carts.count,3);
assert(planes.geometry.index.count<4800&&runway.index.count<2000);
for(const obj of scene.children)for(const attr of Object.values(obj.geometry.attributes))assert(attr.array.every(Number.isFinite));

// The runtime airport works without the runway records. Check both
// threshold midpoints against the complete distribution before release.
const fields=[];
for(let x=-2;x<1;x++)for(let y=-3;y<0;y++)for(const f of city.read(key(x,y)))if(f.type===8)fields.push(f.p);
assert.equal(fields.length,2);
fields.sort((a,b)=>b.length-a.length);
const {position,uv}=runway.attributes;
for(const [i,p] of fields.entries()){
 const [x,y]=p,[u,v]=p.slice(-2);
 const len=Math.hypot(u-x,v-y);
 let min=Infinity,max=-Infinity;
 for(let k=0;k<position.count;k++){
  const s=uv.getX(k),d=uv.getY(k)-i*100;
  if(Math.abs(d)>25)continue;
  min=Math.min(min,s);max=Math.max(max,s);
  assert(Math.abs(position.getX(k)-x-((u-x)*s-(v-y)*d)/len)<.001);
  assert(Math.abs(position.getY(k)-y-((v-y)*s+(u-x)*d)/len)<.001);
 }
 assert(Math.abs(min)<.001&&Math.abs(max-len)<.001);
}
const point=new T.Vector3(),m=new T.Matrix4(),average=new T.Vector3();
for(let k=0;k<runway.index.count;k+=3){
 average.set(0,0,0);
 for(let j=0;j<3;j++)average.add(point.fromBufferAttribute(position,runway.index.getX(k+j)));
 average.multiplyScalar(1/3);
 assert(Math.abs(average.z-city.alt(average.x,average.y)-.071)<.001,'pavement detached from terrain');
}
step(pos,0,true);
for(let i=0;i<4;i++){
 planes.getMatrixAt(i,m);
 const body=planes.geometry.attributes.position;
 for(let j=0;j<body.count;j++){
  point.fromBufferAttribute(body,j).applyMatrix4(m);
  assert(point.z>=city.alt(point.x,point.y)-.05);
  assert.notEqual(city.collision(point.toArray()),'Building');
 }
}
for(let i=0;i<1100;i++){
 step(pos,i*.1,true);
 planes.getMatrixAt(4,m);
 for(const x of [-14,0,14]){
  point.set(x,0,3).applyMatrix4(m);
  assert.notEqual(city.collision(point.toArray()),'Building');
 }
 for(const [x,y] of [[0,10.9],[4.93,-1.4],[-4.93,-1.4]]){
  point.set(x,y,0).applyMatrix4(m);
  const d=point.z-city.alt(point.x,point.y);
  assert(d>.035);
  if(i<120)assert(d<.19);
 }
 for(let j=0;j<carts.count;j++){
  carts.getMatrixAt(j,m);
  for(const x of [-.8,.8]){
   point.set(x,0,1).applyMatrix4(m);
   assert(!city.collision(point.toArray()));
  }
 }
}
step([12600,6800,275],30,false);
assert(scene.children.every(o=>!o.visible));
step(pos,30,true);
assert(scene.children.every(o=>o.visible));
console.log('Island airport. Both runway alignments, ramp clearance, 110 s of aircraft and baggage movement and distant culling verified.');
