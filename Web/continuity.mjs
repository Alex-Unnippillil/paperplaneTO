import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {Atlas,airframeHit,cameraArm,Glider,key} from './src/world.js';
import {meshData} from './src/mesh.js';
import {permanent,settings} from './src/layers.js';
import {StreamingCity} from './src/stream.js';
import {bake} from './bake.mjs';
import * as T from 'three';

const file=name=>read(new URL('../Content/City/'+name,import.meta.url));
const raw=Buffer.concat([0,1,2].map(i=>file('Toronto.'+i+'.bin')));
const route=JSON.parse(file('Route.json')),grid=file('Terrain.bin');
const fixed=file('Horizon.bin');
assert(bake(raw).equals(fixed),'The fixed and streamed archives must have the same source');
const city=new Atlas(raw,grid,route),sky=new Atlas(fixed,grid,route,true);
assert.equal(sky.tiles.size,city.tiles.size);

const glider=new Glider(route);
glider.setAt([0,0,90],0);
for(const test of [p=>p[0]>2.5,p=>p[0]<-2.5,p=>p[1]>2.8,p=>p[2]<89.7])
 assert(airframeHit(glider,{collision:p=>test(p)?'Hull':''}));
const wall={collision:([x,y])=>x>.4&&y< -5?'Wall':''};
const arm=cameraArm(wall,[0,0,40],[0,-14,40],[1,0,0],1,1/60);
assert(arm>0 && arm<5/14);
const recovered=cameraArm({collision:()=>''},[0,0,40],[0,-14,40],[1,0,0],arm,1/60);
assert(recovered>arm&&recovered<1);
assert(!city.collision([-38,-2190,3]),'marina must have open water');

// At maximum speed there must be several seconds to finish a worker job
// before any short-range feature crosses the outer fade radius.
for(const high of [true,false]){
 const {end,fade,preload,evict}=settings(high);
 assert(evict>preload && preload-end>Math.SQRT2*500+80+88*4 && fade>600);
}
const view=new StreamingCity(city,new T.Scene(),new T.MeshLambertMaterial(),grid);
let stableBuildings=0,land=0,piers=0,total=0;
for(const [id,t] of city.tiles){
 const full=city.read(id),far=sky.read(id);
 let j=0;
 for(const f of full){
  if(f.type===1){
   total++;
   for(let i=0;i<f.p.length;i+=2){
    const z=city.alt(f.p[i],f.p[i+1]);
    assert(f.base<=z-1+.00001&&f.roof+.00001>=z+.5);
   }
  }
  if(!permanent(f.type,f.value,t.x,t.y))continue;
  const a=far[j++];
  assert(a.type===f.type&&a.roof===f.roof&&a.cx===f.cx&&a.cy===f.cy);
  if(f.type===1)stableBuildings++;
  if(f.type===2)land++;
  if(f.type===5&&f.value<4)piers++;
 }
 assert.equal(j,far.length);
}
assert.equal(land,626146);assert.equal(piers,69);assert.equal(total,483679);
for(const id of [key(-1,-2),key(0,-3),key(0,0),key(1,1),key(-7,-1),key(5,5)]){
 for(const [a,stable] of [[city,false],[sky,true]]){
  const g=meshData(a,[id],stable);
  assert.equal(g.position.length,g.info.length);
  assert.equal(g.index.length%3,0);
  assert(g.position.every(Number.isFinite));
  assert(g.index.every(i=>i<g.position.length/3));
  for(let i=0;i<g.info.length;i+=3)assert.equal(g.info[i]<10,stable);
 }
}
// Simulate loading and eviction under rapid changes of location. A mesh
// retained through the hysteresis band must never be replaced in place.
for(const high of [true,false]){
 view.quality=high;
 view.refresh(-490,-980,true);view.process(true);
 const centre=view.active.get(key(0,0));
 for(let step=0;step<=24;step++){
  const x=-490+step*90,y=-980+step*55;
  view.refresh(x,y);view.process();
  assert.equal(centre,view.active.get(key(0,0)));
 }
 const far=route.spawns[4];view.refresh(far[0],far[1],true);view.process(true);
 assert(!view.active.has(key(0,0)));
 assert.equal(view.active.size,view.wanted.size);
}
const tree=file('Canopy.bin');
assert.equal(tree.length%8,0);assert.equal(tree.length/8,102043);
console.log('Verified permanent geometry:',land,'ground polygons,',stableBuildings,'building parts,',piers,'dock runs.');
console.log('Slope fit, wing and camera clearance, preload margin and district changes passed.');
