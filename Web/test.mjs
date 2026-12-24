import assert from 'node:assert/strict';
import fs from 'node:fs';
import {addStreetPass,Glider,Atlas,distance,yawTo,clamp} from './src/world.js';
const read=f=>new Uint8Array(fs.readFileSync(new URL('../Content/City/'+f,import.meta.url)));
const r=JSON.parse(new TextDecoder().decode(read('Route.json'))),atlas=new Atlas(new Uint8Array(Buffer.concat([0,1,2].map(i=>read('Toronto.'+i+'.bin')))),read('Terrain.bin'),r);
assert.equal(r.gates.length,14);assert.equal(r.spawns.length,9);assert.equal(atlas.tiles.size,731);
assert(atlas.alt(0,0)>3&&atlas.alt(0,0)<10);assert(atlas.collision([0,0,240]));assert(atlas.collision([-168,-106,52]));
const landmarkData=read('Landmarks.bin'),dv=new DataView(landmarkData.buffer),n=dv.getUint32(0,true);
assert.equal(4+37*n,dv.byteLength);
const pts=new Float32Array(n*9);
for(let i=0;i<n;i++)for(let j=0;j<9;j++)pts[9*i+j]=dv.getFloat32(5+i*37+j*4,true);
atlas.setLandmarks(pts);
assert.equal(atlas.collision([227.83,1254.12,100]),'City Hall');
assert(!atlas.collision([227.83,1254.12,130]));
for(const p of r.spawns)assert(!atlas.collision(p));
const p=new Glider(r);let maxTime=260;let minClearance=Infinity;
while(!p.done&&p.elapsed<maxTime){
 const target=r.gates[p.index],heading=yawTo(p.pos,target)-p.yaw;
 const turn=clamp(Math.atan2(Math.sin(heading),Math.cos(heading))*2.4,-1,1);
 const elev=Math.asin(clamp((target[2]-p.pos[2])/distance(p.pos,target),-1,1));
 const climb=clamp((elev+.026+.043*Math.abs(p.bank))/.74,-1,1);
 const event=p.update(1/60,turn,climb,false,atlas);
 if(event==='crash')throw Error('Blocked on approach to gate '+(p.index+1));
 minClearance=Math.min(minClearance,p.pos[2]-atlas.alt(...p.pos));
}
assert(p.done&&p.index===14&&p.crashes===0&&p.elapsed>90);
console.log('Course clear,',p.index,'gates,',p.elapsed.toFixed(2),'simulated seconds, min terrain clearance',minClearance.toFixed(2),'m');
p.reset();p.pos=[0,0,100];assert.equal(p.update(.01,0,0,false,atlas),'crash');assert.deepEqual(p.pos,r.start);assert(p.elapsed>=3);
p.reset(true,4);for(let i=0;i<100;i++)p.update(.01,.2,.4,true,atlas);
assert(p.speed>50&&p.energy<1&&p.bank>0&&p.pitch>0);assert(!p.done&&p.index===0);
const features=[0,0,0,0,0,0,0,0,0];
for(const id of atlas.tiles.keys())for(const b of atlas.read(id)){
 features[b.type]++;
 assert(b.tri.length%3===0&&Number.isFinite(b.roof));
 for(const i of b.tri)assert(i<b.n);
}
console.log('Tile validation',features);assert(features[1]>470000);

// The street shortcut starts between towers, with time to look around.
const localRoute=structuredClone(r),financial=addStreetPass(localRoute),low=new Glider(localRoute);
low.reset(true,financial);
assert.equal(low.speed,31);
assert.equal(low.zone,9);
for(let i=0;i<900;i++)assert.notEqual(low.update(1/90,0,0,false,atlas),'crash');
assert.equal(low.crashes,0);
assert(low.pos[1]>830);
