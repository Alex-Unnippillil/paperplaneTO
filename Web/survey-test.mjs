import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {Survey,surveyUniforms} from './src/survey.js';
import {surveyCells,tileName,edgePixels} from './src/survey-grid.js';

const route=JSON.parse(readFileSync('../Content/City/Route.json'));
const panels=surveyCells(route);
assert.equal(panels.length,73);
assert.equal(new Set(panels.map(([x,y])=>tileName(x,y))).size,73);
for(const [x,y] of route.spawns)assert(panels.some(([i,j])=>i===Math.floor(x/512)&&j===Math.floor(y/512)));

let calls=0,uploads=0,disposed=0,closed=0;
const pending=[],u=surveyUniforms();
const loader=(name,size)=>new Promise((resolve,reject)=>{
 calls++;
 pending.push({name,size,resolve:()=>resolve({size,name,dispose(){disposed++},image:{close(){closed++}}}),reject});
});
const survey=new Survey(route,u,loader,()=>uploads++);
let high=true;
async function tick(p){
 const previous=uploads;
 survey.step(p,0,42,.08,high);
 assert(uploads-previous<=1);
 assert(survey.readyCount<=9);
 assert(survey.queue.length+survey.loading.size<=2);
 assert.equal(new Set([...survey.active.values()].map(c=>c.id)).size,survey.readyCount);
 for(const c of survey.active.values()){
  assert.equal(u['survey'+c.id].value.name,c.name);
  const {x,y,z}=u.surveyInfo.value[c.id];
  assert.equal(x,c.i);assert.equal(y,c.j);assert(z>=0&&z<=1);
 }
}
async function flush(p){
 for(let i=0;i<60;i++){
  await tick(p);
  if(!survey.busy)return;
  for(const response of pending.splice(0))response.resolve();
  await new Promise(setImmediate);
 }
 throw Error('Survey failed to settle');
}
await tick(route.start);
assert.equal(pending.length,2);
assert.equal(uploads,0);
// A jump during two downloads never exposes the wrong tile on arrival.
await flush(route.spawns[4]);
assert.equal(survey.readyCount,2);assert.equal(uploads,2);assert.equal(disposed,2);
const middle=[256,256,60];
await flush(middle);
assert.equal(survey.readyCount,9);
assert([...survey.active.values()].every(c=>c.size===edgePixels));
const stable=calls;
await flush(middle);assert.equal(calls,stable);
high=false;await flush(middle);
assert.equal(survey.readyCount,4);
assert([...survey.active.values()].every(c=>c.size===edgePixels/2));
for(let i=-3;i<=3;i++)await flush([i*512+.5,-.5,25]);
await tick(route.spawns[3]);
const missing=pending[0].name;
pending.shift().reject(Error('offline'));
await flush(route.spawns[3]);assert(survey.failed.has(missing));
assert.equal(survey.readyCount,1);
await flush([7800,19500,50]);assert.equal(survey.readyCount,0);
assert.equal(disposed,calls-1);assert.equal(closed,disposed);
for(let i=0;i<9;i++)assert.equal(u['survey'+i].value,null);
assert.equal(new Survey(route,u,null).step(middle,0,50,1,true),false);
console.log('Survey passed. Verified jumps, budgets, missing images, quality switches and texture disposal.');

// Stacked high-resolution panels have independent fade slots and share
// the same two-decode and one-upload budgets as the normal survey.
const detail=surveyUniforms(),delayed=[],history=[],retired=[];
let installed=0;
const near=new Survey(route,detail,(name,size)=>new Promise((resolve,reject)=>{
 history.push([name,size]);
 delayed.push({name,resolve:()=>resolve({name,size,image:{close(){retired.push(name)}},dispose(){}}),reject});
}),()=>installed++);
const street=[603,479,23];
async function approach(pos,h,high,heading=-.304,freeze=false){
 for(let t=0;t<120;t++){
  const last=installed;
  near.step(pos,heading,42,.07,high,h);
  assert(installed-last<=1);
  assert(near.loading.size+near.queue.length<=2);
  assert(near.readyCount<=11);
  assert.equal(near.active.size,new Set([...near.active.values()].map(v=>v.id)).size);
  if(freeze||!near.busy)return;
  for(const r of delayed.splice(0))r.resolve();
  await new Promise(setImmediate);
 }
 throw Error('Close panels did not settle');
}
await approach(street,300,true);
assert(!history.some(([name])=>name.startsWith('Close')));
await approach(street,37,true);
assert.equal(near.nearCount,2);
assert.equal(detail.streetDetail.value,1);
assert.equal(near.active.get('Close102101.webp').size,2112);
assert(near.active.has('Close102102.webp'));
await approach(street,173,true);
assert.equal(detail.streetDetail.value,0);assert.equal(near.nearCount,2);
await approach(street,205,true);
assert.equal(near.nearCount,0);
await approach(street,49,false);
assert.equal(near.nearCount,1);assert.equal(near.readyCount,5);
assert.equal(near.active.get('Close102101.webp').size,1584);
await approach(street,24,true,0,true);
await approach([-130,418,47],31,true,.89,true);
await approach([603,653,36],27,true,1.2);
assert.equal(near.nearCount,2);
assert(near.active.has('Close102102.webp'));
await approach([22000,23500,60],40,true);
assert.equal(near.readyCount,0);
assert.equal(retired.length,history.length);
const fallback=new Survey(route,surveyUniforms(),async name=>{
 if(name.startsWith('Close'))throw Error('missing');
 return {name,dispose(){}};
},()=>{});
for(let i=0;i<45;i++){
 fallback.step(street,-.304,42,.1,true,24);
 await new Promise(setImmediate);
}
assert.equal(fallback.nearCount,0);
assert(fallback.readyCount>=4&&!fallback.busy);
assert(fallback.failed.has('Close102101.webp'));
console.log('Camera descent, flyover, late decodes, tile failure and both quality presets passed.');
