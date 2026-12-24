import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {landmarks} from './src/visuals.js';
import {architecturalDetails} from './src/architecture.js';
import {facadeSeed} from './src/materials.js';
import {Atlas, key} from './src/world.js';

const load=stem=>readFileSync(new URL('../Content/City/'+stem+'.bin',import.meta.url));
const scene=new T.Scene();
const base=landmarks(load('Landmarks'),scene);
architecturalDetails(scene,{});
architecturalDetails(scene,{}); // also safe if restored twice
assert.equal(scene.children.length,1);
const mesh=scene.children[0],{position,normal,color,zone}=mesh.geometry.attributes;
assert.equal(mesh.userData.reflect,true);
assert.deepEqual(position.array.subarray(0,base.length),base);
assert.ok(position.count>base.length/3&&position.count<base.length/3+6000);
for(const a of [normal,color,zone]){
 assert.equal(a.count,position.count);
 assert.ok(a.array.every(Number.isFinite));
}
const counts=[0,0,0,0,0];
for(let i=0;i<zone.count;i+=3){
 const code=zone.getX(i);
 assert.equal(code,zone.getX(i+1));
 assert.equal(code,zone.getX(i+2));
 counts[code]++;
 if(i>=base.length/3)assert.ok(new T.Vector3().fromBufferAttribute(normal,i).lengthSq()>.99);
}
assert.deepEqual(counts.slice(0,3),[9992,9073,1232]);
assert.ok(counts[3]>0&&counts[4]>0);

// These are real section centres and heights, so a replacement dataset that
// relocates a tower will force a review of the corresponding finish.
const atlas=new Atlas(Buffer.concat([0,1,2].map(i=>load('Toronto.'+i))),load('Terrain'));
const core=atlas.read(key(0,0)).filter(f=>f.type===1);
for(const [x,y,h,material] of [
 [419,697,287.4,.91],[590,781,279.8,.96],[472,559,222.8,.54],
 [597,634,238.9,.94],[580,431,175.2,.99],[532,473,113.6,.99]
]){
 const f=core.find(f=>Math.hypot(x-f.cx,y-f.cy)<1&&f.value===h);
 assert.ok(f,'missing tower at '+[x,y]);
 for(const hash of [0,.999])assert.equal(facadeSeed(f.cx,f.cy,f.value,hash),material);
}
assert.ok(facadeSeed(0,0,40,.9)<.5);
assert.ok(facadeSeed(0,0,80,.9)<.9);
console.log('City landmark triangles',counts,'and six downtown tower finishes passed');
assert.equal(facadeSeed(-670,-1232,13.3,.46),.527);
assert.equal(facadeSeed(-901,-1291,15.2,.31),.513);
assert.equal(facadeSeed(-1092,-915,11.2,.42),.21);
