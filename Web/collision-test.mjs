// Run against the real Toronto archive. Test operation counts rather than
// elapsed times so busy CI runners and different CPU models give stable results.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {Atlas,cameraArm,key} from './src/world.js';

const file=name=>read(new URL('../Content/City/'+name,import.meta.url));
const bytes=Buffer.concat([0,1,2].map(i=>file('Toronto.'+i+'.bin')));
const grid=file('Terrain.bin'),route=JSON.parse(file('Route.json'));
const reference=new Atlas(bytes,grid,route);

class FlightMap extends Atlas {
 decodes=0;
 visits=0;
 decode(meta,physics){
  assert(physics,'flight should never decode full render meshes');
  this.decodes++;
  return super.decode(meta,physics);
 }
 buildingBins(id){this.visits++;return super.buildingBins(id)}
}
const atlas=new FlightMap(bytes,grid,route);
const idle=[];
globalThis.window={requestIdleCallback:fn=>idle.push(fn)};
const drain=()=>{
 while(idle.length){
  const old=atlas.decodes;
  idle.shift()();
  assert(atlas.decodes-old<=1,'each idle task is limited to one cell');
 }
};
try{
 // A district jump supersedes queued work, including an approach to a
 // corner where camera and wing rays can straddle four 1 km cells.
 atlas.prewarm(route.spawns[8]);
 atlas.prewarm([993,1994]);
 assert.equal(idle.length,1);
 drain();
 assert.equal(atlas.decodes,16);
 const warmed=atlas.decodes;
 for(const x of [999.95,1000,1000.05])for(const y of [1999.95,2000,2000.05]){
  const ix=Math.floor(x/1000),iy=Math.floor(y/1000);
  const cell=key(Math.floor(x/64),Math.floor(y/64)),expected=[];
  for(let i=ix-1;i<=ix+1;i++)for(let j=iy-1;j<=iy+1;j++){
   for(const f of reference.read(key(i,j)).bins?.get(cell)??[])expected.push(f);
  }
  assert(expected.length);
  const actual=atlas.candidates(x,y);
  assert.equal(actual.length,expected.length);
  for(let i=0;i<actual.length;i++){
   for(const field of ['p','west','east','north','south','roof'])assert.deepEqual(actual[i][field],expected[i][field]);
  }
 }
 assert.equal(atlas.decodes,warmed,'crossing the seam must use preloaded collision data');
 const sweep=()=>cameraArm(atlas,[1000,2003,320],[1000,1989,320],[1,0,0],1,1/60);
 sweep();
 const visits=atlas.visits;
 for(let i=0;i<100;i++)assert.equal(sweep(),1);
 assert.equal(atlas.visits,visits,'repeating the sweep must not touch the tile LRU');

 // Correctness cannot depend on the idle queue being drained.
 for(const pos of route.spawns){
  atlas.prewarm(pos);
  assert.equal(atlas.collision(pos),reference.collision(pos));
  drain();
  assert(atlas.footprints.size<=24&&atlas.probes.length<=8);
 }
 assert.equal(atlas.cache.size,0);
}finally{delete globalThis.window}
console.log('Collision prefetch, diagonal seams, camera reuse and district changes passed.');
