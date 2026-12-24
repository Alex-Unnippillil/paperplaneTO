import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import * as T from 'three';
import {Atlas,key} from './src/world.js';
import {meshData} from './src/mesh.js';
import {traffic} from './src/traffic.js';

const data=name=>read(new URL('../Content/City/'+name,import.meta.url));
const grid=data('Terrain.bin'),route=JSON.parse(data('Route.json'));
const roads=new Atlas(Buffer.concat([0,1,2].map(i=>data('Toronto.'+i+'.bin'))),grid,route,true);
const fixed=new Atlas(data('Horizon.bin'),grid,route,true);
const scene=new T.Scene(),u={transition:{value:new T.Vector2(3350,850)},night:{value:0},rain:{value:0}};
const step=traffic(roads,scene,u),cars=scene.getObjectByName('Toronto traffic'),lamps=scene.getObjectByName('Streetlights');
function add(city,id,stable){
 const {position,info}=meshData(city,[id],stable);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(position,3));
 g.setAttribute('info',new T.BufferAttribute(info,3));
 g.computeBoundingSphere();
 const mesh=new T.Mesh(g);
 scene.add(mesh);
 return mesh;
}
const buses=scene.getObjectByName('City buses');
const eye=[25,-340,120];
step(eye,0,true);
assert.equal(cars.count,0);
const parts=[];
for(let x=-2;x<2;x++)for(let y=-2;y<2;y++)parts.push(add(fixed,key(x,y),true));
step(eye,.01,false);
assert(cars.count>0,'Motorways must work when the compact atlas omits them');
assert.equal(lamps.count,0);
const motorway=cars.count;
for(let x=-2;x<2;x++)for(let y=-2;y<2;y++)parts.push(add(roads,key(x,y),false));
step(eye,.03,true);
const details=scene.getObjectByName('Near vehicle details');
assert(details.visible&&details.count>0&&details.instanceMatrix.count<=56);
const first=cars.instanceMatrix.array.slice();
const closeUp=details.geometry.attributes.kit;
const spin=closeUp.getY(0);
const classes=new Set(),streetTriangles=[cars,buses,details].map(o=>o.geometry.index.count/3);
for(let i=0;i<cars.count;i++)classes.add(cars.geometry.attributes.kit.getX(i));
assert.deepEqual(classes,new Set([0,1,2]),'sedans, SUVs and taxis');
assert(streetTriangles[0]<=105&&streetTriangles[1]<=600&&streetTriangles[2]<=400);
assert(cars.geometry.attributes.kit.array.some((x,i)=>i%4===2&&x>0),'braking near crossings');
for(let i=0;i<details.count;i++){
 const full=Array.from({length:cars.count},(_,j)=>j).find(j=>first[j*16+12]===details.instanceMatrix.array[i*16+12]&&
  first[j*16+13]===details.instanceMatrix.array[i*16+13]);
 assert.notEqual(full,undefined);
 assert.deepEqual(first.slice(full*16,full*16+16),details.instanceMatrix.array.slice(i*16,i*16+16));
 assert.equal(closeUp.getX(i),cars.geometry.attributes.kit.getX(full));
 assert(closeUp.getW(i)>=0&&closeUp.getW(i)<=1);
}
console.log('Triangles per vehicle and near-detail batch',streetTriangles,details.count,'near vehicles');
assert(cars.count>motorway);
assert(lamps.count>0);
assert(buses.count>0);
const firstBus=buses.instanceMatrix.array.slice();
const initial=cars.count,lights=lamps.count,transit=buses.count;
step(eye,.09,true);
assert.notDeepEqual(first,cars.instanceMatrix.array);
assert.notDeepEqual(firstBus,buses.instanceMatrix.array);
assert.notEqual(spin,closeUp.getY(0));
for(const part of [cars,buses,lamps,details]){
 const shape=part.geometry;
 assert(shape.index.array.every(i=>i<shape.attributes.position.count));
 for(const field of Object.values(shape.attributes))assert(field.array.every(Number.isFinite));
 assert(part.instanceMatrix.array.every(Number.isFinite));
 assert(part.count<=part.instanceMatrix.count);
 for(let i=0;i<part.count;i++){
  const e=part.instanceMatrix.array,k=i*16;
  assert(Math.abs(e[k+14]-roads.alt(e[k+12],e[k+13]))<3,'off the road');
 }
}
const sample=cars.instanceMatrix.array.slice(),rest=closeUp.array.slice();
step(eye,.09,true); // paused
assert.deepEqual(cars.instanceMatrix.array,sample);
assert.deepEqual(closeUp.array,rest);
let min=initial+transit,max=min;
for(let i=1;i<1200;i++){
 step(eye,i*.1,true);
 min=Math.min(cars.count+buses.count,min);max=Math.max(cars.count+buses.count,max);
}
assert(cars.count>10);
step([eye[0],eye[1],550],120,true);
assert(cars.visible&&!details.visible,'remove fittings above their visibility range');
for(const tile of parts)scene.remove(tile);
step(route.spawns[3],121,true);
assert(!cars.visible&&!lamps.visible&&!buses.visible);
console.log('Downtown test,',motorway,'performance-mode motorway vehicles,',initial,'High cars,',transit,'city buses and',lights,'lights. Two-minute range',min,max);

// Check a bend has shared edge endpoints and no decal geometry. The next
// strip must start on the same lane coordinate on both shoulders.
const roadsOf=p=>({tiles:new Map([[0,{x:0,y:0}]]),alt:()=>1,read:()=>p.map(points=>({type:5,value:15,p:points}))});
const bend=meshData(roadsOf([[0,0,0,16,3,32]]),[0],false);
assert.equal(bend.index.filter(i=>bend.info[3*i]===16).length,12);
assert(bend.index.some(i=>bend.info[3*i]===19));
assert.equal(bend.info[8*3],19);
assert(Math.abs(bend.position[8*3]-7.5)<.4);
assert(Math.abs(bend.info[8*3+2])<.001);
assert(bend.position[9*3+2]<bend.position[13*3+2],'dropped curb ramp');
assert(Math.abs(bend.position[13*3+2]-1.542)<.002);
assert(bend.position.every(Number.isFinite));
assert.deepEqual(bend.position.slice(3,6),bend.position.slice(12,15));
assert.deepEqual(bend.position.slice(6,9),bend.position.slice(21,24));
assert.equal(bend.info[5],bend.info[14]);
assert.equal(bend.info[8],bend.info[23]);

// Two sections meet nose-to-nose at the origin. Traffic should carry its
// tint, heading, speed and position across the centreline reversal.
const chain=roadsOf([[0,-440,0,0],[0,440,0,0]]);
add(chain,0,false);
const point=[0,0,12];
function matrices(){
 return Array.from({length:cars.count},(_,i)=>[...cars.instanceMatrix.array.subarray(i*16,(i+1)*16),
  ...cars.instanceColor.array.subarray(i*3,(i+1)*3)]);
}
let traversals=0;
for(let i=0;i<320;i++){
 step(point,i*.1,true);
 const before=matrices();
 step(point,i*.1+.1,true);
 const after=matrices();
 for(const b of before){
  if(Math.abs(b[13])>100)continue;
  const next=b[13]+1.22*Math.sign(b[5]);
  const a=after.find(v=>v[12]===b[12]&&Math.abs(v[13]-next)<.0001);
  assert(a&&a[5]===b[5]);
  assert.deepEqual(a.slice(16),b.slice(16));
  if(b[13]*a[13]<0)traversals++;
 }
}
assert(traversals>=2);
console.log('Continuous lane crossings over a reversed road section',traversals);
