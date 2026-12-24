import assert from 'node:assert/strict';
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {zlibSync} from 'fflate';
import * as T from 'three';
import {Atlas,key} from './src/world.js';

const base=process.env.PTO_CITY||'../Content/City';
const asset=n=>read(base+'/'+n);
const atlas=new Atlas(Buffer.concat([0,1,2].map(i=>asset('Toronto.'+i+'.bin'))),
 asset('Terrain.bin'),JSON.parse(asset('Route.json')));

// Pages intentionally drops type 7. Retain only downtown heavy rail from
// the full City archive at its original decimetre precision. Streetcars and
// service spurs outside the Union approaches are outside the selection.
const lines=[];
const roads=[];
for(let i=-3;i<=2;i++)for(let j=-2;j<=1;j++){
 for(const {type,value,p} of atlas.read(key(i,j))){
  if((type===5&&value>=8)||type===6){
   for(let k=2;k<p.length;k+=2){
    const x=p[k-2],y=p[k-1],dx=p[k]-x,dy=p[k+1]-y;
    if(dx||dy)roads.push({x,y,dx,dy,width:value});
   }
  }
  if(type!==7||value!==3)continue;
  const points=[];
  for(let k=0;k<p.length;k+=2)points.push([Math.round(p[k]*10),Math.round(p[k+1]*10)]);
  if(!points.some(([x,y])=>Math.abs(x)<18500&&Math.abs(y-.315*x-600)<1550))continue;
  if(points[0][0]>points.at(-1)[0])points.reverse();
  lines.push(points);
 }
}
// Specify routes by matching surveyed endpoints. No hardcoded tile IDs or
// presumed ordering. End before the road crossings and the covered station.
const routes=[
 [[-10926,-2396],[-9868,-2084],[-8802,-1608],[-8749,-1587],[-8707,-1571],[-5859,-501],[-5753,-474]],
 [[-763,430],[840,780],[1484,913]],
 [[8729,2938],[11661,3862],[12066,3990],[12305,4065],[12583,4153],[12789,4219],[12954,4269],[13409,4412]]
];
const words=[];
for(const points of lines)words.push(points.length,...points.flat());
words.push(0);
for(const path of routes){
 words.push(path.length-1);
 for(let i=1;i<path.length;i++){
  const indices=lines.flatMap((p,j)=>String(p[0])===String(path[i-1])&&String(p.at(-1))===String(path[i])?[j]:[]);
  assert.equal(indices.length,1,'Check surveyed alignment at '+path[i]);
  words.push(indices[0]);
 }
}
const bytes=Buffer.alloc(words.length*2);
words.forEach((n,i)=>bytes.writeInt16LE(n,i*2));
const packed=Buffer.from(zlibSync(bytes,{level:9})).toString('base64');
const source="// City of Toronto railway centrelines. Rebuild with node rail-test.mjs --bake\nexport default '"+packed+"';\n";
if(process.argv.includes('--bake'))write('src/rail-data.js',source);
assert.equal(read('src/rail-data.js','utf8'),source);
console.log(lines.length,'mapped lines;',packed.length,'encoded bytes');

const {rail}=await import('./src/rail.js');
const scene=new T.Scene();
const step=rail(atlas,scene,{night:{value:0},wet:{value:0}});
const [bed,train]=scene.children;
assert.equal(scene.children.length,2);
assert(bed.geometry.index.count/3<35000);
const pos=bed.geometry.attributes.position;
const ids=bed.geometry.index.array;
const terrainHeader=asset('Terrain.bin');
assert.equal(terrainHeader.readInt32LE(8),32);
for(const offset of [0,4])assert(!((terrainHeader.readInt32LE(offset))%32));
for(let i=0;i<pos.count;i++){
 const above=pos.getZ(i)-atlas.alt(pos.getX(i),pos.getY(i));
 assert(above>.16&&above<.23);
}
for(let i=0;i<ids.length;i+=3){
 const a=ids[i],b=ids[i+1],c=ids[i+2];
 const x=(pos.getX(a)+pos.getX(b)+pos.getX(c))/3;
 const y=(pos.getY(a)+pos.getY(b)+pos.getY(c))/3;
 const z=(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
 assert(z-atlas.alt(x,y)>.16&&z-atlas.alt(x,y)<.23,'Check terrain fit inside triangle');
}
const mat=new T.Matrix4(),sample=new T.Vector3();
function roadClearance(x,y){
 let clearance=Infinity;
 for(const s of roads){
  const u=x-s.x,v=y-s.y;
  if(Math.abs(u)>Math.abs(s.dx)+30||Math.abs(v)>Math.abs(s.dy)+30)continue;
  const t=Math.max(0,Math.min(1,(u*s.dx+v*s.dy)/(s.dx*s.dx+s.dy*s.dy)));
  clearance=Math.min(clearance,Math.hypot(u-t*s.dx,v-t*s.dy)-s.width*.5);
 }
 return clearance;
}
let moved=false,prev=0,worst=0;
for(let frame=0;frame<360;frame++){
 step([0,0,120],frame*.25,true);
 assert.equal(train.count,15);
 for(let i=0;i<train.count;i++){
  train.getMatrixAt(i,mat);
  assert(Math.abs(mat.determinant()-1)<.001);
  if(frame%5===0)for(const d of [-12.3,0,12.3]){
   const {x,y}=sample.set(0,d,0).applyMatrix4(mat);
   assert(roadClearance(x,y)>2,'Possible road crossing at '+x+','+y);
  }
  for(const side of [-1.58,0,1.58])for(const d of [-12.3,0,12.3]){
   const {x,y,z}=sample.set(side,d,1.45).applyMatrix4(mat);
   assert.equal(atlas.collision([x,y,z]),'','Unexpected overlap at '+x+','+y);
  }
  for(const d of [-9.28,9.28]){
   const {x,y,z}=sample.set(0,d,0).applyMatrix4(mat);
   worst=Math.max(worst,Math.abs(z-atlas.alt(x,y)-.212));
  }
  if(!i){
   if(Math.abs(mat.elements[12]-prev)>1&&frame)moved=true;
   prev=mat.elements[12];
  }
 }
}
assert(worst<.025);assert(moved);
step([14300,11900,500],1,false);
assert(!bed.visible&&!train.visible);
step([0,0,50],1,false);
assert(bed.visible&&train.visible);
console.log('Union approaches:',bed.geometry.index.count/3,'track triangles,',train.geometry.index.count/3,
 'per coach. Max bogie contact error',worst.toFixed(4),'m');
