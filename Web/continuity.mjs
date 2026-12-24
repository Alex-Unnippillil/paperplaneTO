import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {addStreetPass,Atlas,airframeHit,cameraArm,Glider,key} from './src/world.js';
import {meshData} from './src/mesh.js';
import {permanent,settings,localReach,scanStep,cameraOffset} from './src/layers.js';
import {StreamingCity,horizon} from './src/stream.js';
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
 const {end,fade,preload,evict,lead}=settings(high);
 assert(evict>preload+lead && preload-end>localReach+scanStep+cameraOffset+88*4 && fade>600);
}
const view=new StreamingCity(city,new T.Scene(),new T.MeshLambertMaterial(),grid);
// Compare the bounded grid query to a full scan of every cell at both
// detail settings. Include negative coordinates, turns and exact tangencies.
const coverage=new StreamingCity(city,new T.Scene(),view.mat,grid);
for(const high of [true,false]){
 coverage.quality=high;
 const {preload,lead}=settings(high);
 for(const [x,y] of [...route.spawns,[500-preload,500],[500+preload,500],[-500,-500]]){
  for(const yaw of [-Math.PI,.33,Math.PI/2,2.25]){
   coverage.refresh(x,y,true,yaw,88);
   const expected=new Set();
   const dx=Math.sin(yaw)*lead,dy=Math.cos(yaw)*lead;
   for(const [id,t] of city.tiles){
    const e=t.x*1000+500-x,n=t.y*1000+500-y;
    if(Math.min(Math.hypot(e,n),Math.hypot(e-dx,n-dy))<=preload)expected.add(id);
   }
   assert.deepEqual(coverage.wanted,expected);
  }
 }
}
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
  if(!permanent(f.type,f.value,t.x,t.y)){
   if(f.type===7||(f.type===5&&f.value<8))continue; // orthophoto-only details
   const width=f.type===5?f.value*.5:0;
   for(let i=0;i<f.p.length;i+=2)
    assert(Math.hypot(f.p[i]-t.x*1000-500,f.p[i+1]-t.y*1000-500)+width<=localReach);
   continue;
  }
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
// A warp never forces synchronous district generation. The fallback must
// finish in bounded steps and preserve meshes inside the retention band.
function drain(stream){
 let frames=0;
 while(stream.busy){
  assert(++frames<3000,'stalled queue');
  const size=stream.active.size,prev=stream.visibleRadius;
  stream.process();
  assert(stream.active.size-size<=1);
  assert(stream.visibleRadius-prev<=60.001);
  for(const job of stream.missing.values())
   assert(stream.visibleRadius<=Math.max(0,Math.hypot(job.x-stream.x,job.y-stream.y)-localReach-cameraOffset));
 }
 for(const id of stream.wanted)assert(stream.active.has(id));
 assert.equal(stream.visibleRadius,settings(stream.quality).end);
}
for(const high of [true,false]){
 view.quality=high;
 view.refresh(-490,-980,true);view.process(true);
 assert(!view.active.has(key(0,0))&&view.busy);
 drain(view);
 const centre=view.active.get(key(0,0));
 assert(centre);
 for(let step=0;step<=24;step++){
  const x=-490+step*90,y=-980+step*55;
  view.refresh(x,y,false,Math.PI/3,88);view.process();
  assert.equal(centre,view.active.get(key(0,0)));
 }
 // Reversing the warp before the next frame must recycle the actual GPU
 // objects. Each subsequent frame can dispose at most four outgoing meshes.
 const old=new Set(view.active.values()),disposed=new Set();
 for(const t of old)t.geometry.addEventListener('dispose',()=>{
  assert(!disposed.has(t));disposed.add(t);
 });
 const far=route.spawns[4];view.refresh(far[0],far[1],true);view.process(true);
 assert.equal(view.active.size,0);assert.equal(view.visibleRadius,0);
 assert.equal(disposed.size,0);
 for(const t of old)assert(!t.visible);
 view.refresh(-490,-980,true);view.process(true);
 assert.equal(view.active.get(key(0,0)),centre);
 view.refresh(far[0],far[1],true);view.process(true);
 assert.equal(disposed.size,0);
 for(let i=0;view.retired.size;i++){
  assert(i<100);
  const before=disposed.size;
  view.process();
  assert(disposed.size-before<=4);
 }
 assert.deepEqual(disposed,old);
 drain(view);
 assert.equal(view.scene.children.length,view.active.size);
 assert.equal(view.active.size,view.wanted.size);
}

// Drive the worker entry point with delayed, reversed and duplicate replies.
// Transfer real geometry so the main thread also exercises packed normals.
const originalWorker=globalThis.Worker,originalSelf=globalThis.self;
const sent=[],replies=[];
globalThis.self={postMessage:(data,transfer)=>replies.push(structuredClone(data,{transfer}))};
await import('./src/worker.js');
// Exercise the actual worker message format with two startup groups. Use
// the permanent subset alone, and retry locally on an interrupted transfer.
const sample=new Atlas(fixed,grid,route,true);
sample.tiles=new Map([key(0,0),key(1,0),key(-1,-1),key(-2,-1)].map(id=>[id,sky.tiles.get(id)]));
let referenceGroups;
try{
 for(const outcome of ['local','worker','interrupted']){
  let workers=0,terminated=0,requests=0;
  globalThis.Worker=class {
   constructor(){workers++}
   postMessage(data){
    if(data.city){self.onmessage({data});return}
    requests++;
    if(outcome==='interrupted'&&requests>=2){this.onerror({preventDefault(){}});return}
    self.onmessage({data});
    const reply=replies.shift();
    queueMicrotask(()=>this.onmessage({data:reply}));
   }
   terminate(){terminated++}
  };
  const scene=new T.Scene(),progress=[];
  const update=await horizon(sample,scene,view.mat,p=>progress.push(p),outcome==='local'?null:'worker',grid);
  assert.deepEqual(progress,[50,100]);
  if(outcome==='interrupted')assert(requests>=2&&requests<=3);
  else assert.equal(requests,outcome==='local'?0:2);
  assert.equal(terminated,workers);
  assert.equal(scene.children.length,2);
  assert(scene.children.every(t=>!t.visible));
  update(0,0);
  assert(scene.children.every(t=>t.visible&&t.castShadow&&t.geometry.attributes.normal.normalized));
  const groups=scene.children.map(t=>t.geometry).sort((a,b)=>a.boundingSphere.center.x-b.boundingSphere.center.x);
  referenceGroups??=groups;
  for(const [i,g] of groups.entries()){
   assert.deepEqual(g.boundingSphere,referenceGroups[i].boundingSphere);
   assert.deepEqual(g.index.array,referenceGroups[i].index.array);
   for(const name of ['position','info','normal'])
    assert.deepEqual(g.attributes[name].array,referenceGroups[i].attributes[name].array);
  }
  update(25000,25000);
  assert(scene.children.every(t=>!t.visible&&!t.castShadow));
 }
}finally{globalThis.Worker=originalWorker}
globalThis.Worker=class {
 postMessage(data){
  if(data.city)self.onmessage({data});
  else sent.push(data);
 }
 terminate(){this.terminated=true}
};
try{
 const v=new StreamingCity(city,new T.Scene(),view.mat,grid,'worker');
 const worker=v.worker;
 const respond=()=>{
  while(sent.length)self.onmessage({data:sent.pop()});
  for(const data of replies.splice(0)){
   worker.onmessage({data});worker.onmessage({data});
  }
 };
 v.refresh(500,5500,true,0,88);
 assert(v.wanted.has(key(0,10))&&!v.wanted.has(key(0,0)));
 assert(v.queue.findIndex(x=>x.id===key(0,8))<v.queue.findIndex(x=>x.id===key(0,2)));
 v.refresh(500,5500,false,Math.PI,88);
 assert(!v.wanted.has(key(0,10))&&v.wanted.has(key(0,0)));
 v.refresh(500,500,true,Math.PI,88);
 v.process(true);assert.equal(sent.length,3);
 assert.equal(sent[0].id,key(0,0));
 // Warp away and back before the original replies arrive.
 v.refresh(12564,6615,true);v.process(true);
 v.refresh(500,500,true,Math.PI,88);v.process(true);
 assert.equal(sent.length,3);respond();
 assert.equal(v.ready.length,0);
 v.process();assert.equal(sent.length,3);respond();assert.equal(v.ready.length,3);
 v.process(false,.05);assert.equal(v.active.size,1);
 const g=v.active.get(key(0,0)).geometry;
 assert(g.attributes.normal.normalized);
 const reference=new T.BufferGeometry();
 reference.setAttribute('position',g.attributes.position);reference.setIndex(g.index);
 reference.computeVertexNormals();
 for(let i=0;i<g.attributes.position.count;i++){
  const p=new T.Vector3().fromBufferAttribute(g.attributes.position,i);
  assert(g.boundingSphere.distanceToPoint(p)<.001);
  const n=new T.Vector3().fromBufferAttribute(g.attributes.normal,i);
  assert(n.distanceTo(new T.Vector3().fromBufferAttribute(reference.attributes.normal,i))<.0001);
 }
 // Verify each pending cell appears exactly once in the pipeline.
 for(let i=0;v.busy;i++){
  assert(i<250);
  respond();
  const size=v.active.size;
  v.process();
  assert(v.active.size-size<=2);
  assert(v.pending.size+v.ready.length<=3);
  assert.equal(v.queue.length+v.pending.size+v.ready.length,v.missing.size);
 }
 assert.equal(v.active.size,v.wanted.size);
 assert.equal(v.visibleRadius,settings(true).end);
 // Cached outer tiles must not consume draws until near the fade.
 assert([...v.active.values()].some(tile=>!tile.visible));
 for(const tile of v.active.values()){
  const {center:c,radius:r}=tile.geometry.boundingSphere;
  if(!tile.visible)assert(Math.hypot(c.x-v.x,c.y-v.y)-r>v.visibleRadius+cameraOffset);
 }
 // Follow a high-speed path with 100 ms of worker latency and a reversal.
 for(let frame=0;frame<4800;frame++){
  const east=frame<2400,travel=east?frame:4800-frame;
  v.refresh(500+travel*88/60,500,false,east?Math.PI/2:-Math.PI/2,88);
  if(frame%6===0)respond();
  v.process();
  assert.equal(v.visibleRadius,settings(true).end);
  assert(v.pending.size+v.ready.length<=3);
 }
 v.refresh(12564,6615,true);v.process(true);
 assert(sent.length>0);
 worker.onerror({preventDefault(){}});
 assert(worker.terminated&&!v.worker);
 respond();assert.equal(v.ready.length,0);
 drain(v);
 assert.equal(v.scene.children.length,v.active.size);

 // Even a worker that never delivers an event must release its tickets.
 const stalled=new StreamingCity(city,new T.Scene(),view.mat,grid,'worker');
 stalled.refresh(0,0,true);stalled.process(true);
 stalled.process(false,100);assert(stalled.worker); // tab suspended
 for(let i=0;i<65;i++)stalled.process(false,.1);
 assert(!stalled.worker&&!stalled.pending.size);
 drain(stalled);
}finally{
 globalThis.Worker=originalWorker;globalThis.self=originalSelf;
}
const tree=file('Canopy.bin');
assert.equal(tree.length%8,0);assert.equal(tree.length/8,102043);
console.log('Verified permanent geometry:',land,'ground polygons,',stableBuildings,'building parts,',piers,'dock runs.');
console.log('Horizon workers, fallback, slope fit, wing and camera clearance, preload, warp reuse, bounded disposal and 88 m/s flight passed.');


// Launching directly into the street must allow time for the road and
// curb triangles to arrive. It must not wait for the whole district.
for(const high of [false,true]){
 const r=structuredClone(route),id=addStreetPass(r),pilot=new Glider(r);
 pilot.reset(true,id);
 const stream=new StreamingCity(city,new T.Scene(),view.mat,grid);
 stream.quality=high;
 stream.refresh(...pilot.pos.slice(0,2),true,pilot.yaw,pilot.speed);stream.process(true);
 assert(!stream.lowPassReady);
 let frames=0;
 while(!stream.lowPassReady&&++frames<500)stream.process(false,1/60);
 assert(stream.lowPassReady&&stream.busy);
 assert(stream.visibleRadius-settings(high).fade>=260);
 const info=stream.active.get(key(0,0)).geometry.attributes.info.array;
 for(const kind of [16,19])assert(info.some((value,i)=>i%3===0&&value===kind));
}
console.log('Cold Financial District launch has road and curb coverage in both presets.');
