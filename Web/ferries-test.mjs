import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {ferryPosition,ferries} from './src/ferries.js';
import {Atlas,key} from './src/world.js';

const read=name=>readFileSync(new URL('../Content/City/'+name+'.bin',import.meta.url));
const atlas=new Atlas(read('Horizon'),read('Terrain'),{},true);
const scene=new T.Scene(),u={night:{value:0},skyCol:{value:new T.Color()},visibility:{value:.0002}};
const update=ferries(atlas,scene,u),eye=[790,-1174,65];
const ships=scene.getObjectByName('Island ferries'),boats=scene.getObjectByName('Harbour sailboats'),wakes=scene.getObjectByName('Boat wakes');
assert.equal(scene.children.length,3);
let triangles=0;
for(const g of scene.children){
 assert(g.isInstancedMesh);
 triangles+=g.geometry.index.count/3*g.instanceMatrix.count;
 for(const a of Object.values(g.geometry.attributes))assert(a.array.every(Number.isFinite));
}
assert(triangles<18000);
assert.equal(ships.userData.ferryReflection,true);
assert.equal(boats.userData.ferryReflection,true);
assert(!wakes.userData.ferryReflection);

// Bucket the game's shoreline, piers and resident buildings into 32 m
// cells. A vessel may never enter a cell touching a mapped feature, even
// midway through a leg. Expand the hull by one second of travel.
const occupied=new Set();
const cell=p=>Math.floor(p/32);
for(let x=-2;x<4;x++)for(let y=-4;y<2;y++){
 for(const f of atlas.read(key(x,y))){
  if(f.type!==2&&f.type!==1&&f.type!==5)continue;
  for(let i=cell(f.west);i<=cell(f.east);i++)
   for(let j=cell(f.south);j<=cell(f.north);j++)occupied.add(key(i,j));
 }
}
const matrix=new T.Matrix4(),previous=[];
let separation=Infinity;
for(let t=0;t<710;t++){
 update(eye,t,true);
 assert.deepEqual(scene.children.map(c=>c.count),[3,9,12]);
 const centres=[];
 for(const batch of [ships,boats])for(let i=0;i<batch.count;i++){
  batch.getMatrixAt(i,matrix);
  assert(matrix.elements.every(Number.isFinite));
  const [x,y,z]=matrix.elements.slice(12,15);
  const radius=batch===ships?28:11;
  for(let a=cell(x-radius);a<=cell(x+radius);a++)
   for(let b=cell(y-radius);b<=cell(y+radius);b++)
    assert(!occupied.has(key(a,b)),batch.name+' '+i+' too close to shore at '+t+' s, '+x+', '+y);
  for(const [a,b,r] of centres)separation=Math.min(separation,Math.hypot(a-x,b-y)-r-radius);
  centres.push([x,y,radius]);
  if(batch===ships){
   const q=ferryPosition(i,t);
   assert(new T.Vector3(0,0,6.5).applyMatrix4(matrix).distanceTo(new T.Vector3(...q))<.001);
   if(previous[i])assert(Math.hypot(previous[i][0]-q[0],previous[i][1]-q[1])<=5.700001);
   previous[i]=q;
  }
  assert(Math.abs(z+.4)<.13);
 }
}
assert(separation>0);
update(eye,20,false);
const before=ships.instanceMatrix.array.slice();
update(eye,20,false);
assert.deepEqual(ships.instanceMatrix.array,before);
update([9500,8500,380],23,false);
assert(scene.children.every(g=>!g.visible));
console.log('3 island ferries and 9 sailboats clear shoreline for 710 s. Full fleet triangles',triangles);
