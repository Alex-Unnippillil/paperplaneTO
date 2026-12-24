import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {download,fetchMap} from './src/download.js';

const original=globalThis.fetch;
const data=new Uint8Array([10,20,30,40,50]);
const meta=b=>({bytes:b.length,rev:createHash('sha256').update(b).digest('hex').slice(0,16),url:'map-abc.bin'});
try{
 const tries=[];
 globalThis.fetch=async (url,options)=>{
  assert.equal(url,'Content/City/map-abc.bin');
  tries.push(options.cache);
  return new Response(tries.length===1?data.subarray(0,4):tries.length===2?data.slice().reverse():data);
 };
 assert.deepEqual(await download('map.bin',meta(data)),data);
 assert.deepEqual(tries,['force-cache','reload','reload']);
 const compressed=deflateSync(data);
 globalThis.fetch=async()=>new Response(compressed);
 assert.deepEqual(await download('terrain.bin',{...meta(compressed),packed:true}),data);
 let failures=0;
 globalThis.fetch=async()=>{failures++;return new Response('Unavailable',{status:503})};
 await assert.rejects(download('photo.jpg',meta(data),undefined,true),/HTTP 503/);
 assert.equal(failures,3);
 const names=Array.from({length:11},(_,i)=>i+'.bin');
 const site=Object.fromEntries(names.map(name=>[name,{...meta(data),url:name}]));
 let inflight=0,max=0,finished=0,prepared=0,last=0;
 globalThis.fetch=async url=>{
  assert.match(url,/^Content\/City\/\d+\.bin$/);
  inflight++;max=Math.max(max,inflight);
  await new Promise(r=>setTimeout(r,5));inflight--;finished++;
  return new Response(data);
 };
 const result=await fetchMap(names,site,x=>{assert(x>=last&&x<=1);last=x},async(grid,horizon)=>{
  prepared=finished;assert.deepEqual(grid,data);assert.deepEqual(horizon,data);
 });
 assert.equal(max,4);assert.equal(last,1);assert(prepared>0&&prepared<names.length);
 assert.equal(result.length,11);
 await assert.rejects(fetchMap(names,site,()=>{},async()=>{throw Error('invalid horizon')}),/invalid horizon/);
 console.log('Verified retries, corrupt transfers, decompression, bounded parallel downloads and early skyline preparation.');
}finally{globalThis.fetch=original}
