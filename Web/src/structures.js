// Toronto City Planning's original 3D faces for selected building complexes.
// The resident mesh owns these once. The regular Atlas plates remain the
// collision envelope, and the fallback for builds without surface data.
import {unzlibSync} from 'fflate';
import {facadeSeed} from './materials.js';

const layers=new WeakMap();

// Plate centres are midpoints of two decimetre bounds. The height separates
// nested sections with identical bounds. Keep all 52 bits in a JS Number.
const section=(x,y,z)=>((x+524288)*1048576+(y+524288))*4096+z;

function decode(encoded){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(encoded);
 const input=atob(encoded),bytes=new Uint8Array(input.length);
 for(let i=0;i<bytes.length;i++)bytes[i]=input.charCodeAt(i);
 return bytes;
}

function words(bytes){
 return new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
}

function lookup(encoded){
 const table=decode(encoded.slice(0,encoded.indexOf('.')));
 const data=new Int32Array(table.buffer,table.byteOffset,table.length/4);
 const records=new Map();
 let at=0,start=0;
 while(at<data.length){
  const count=data[at++],vertices=data[at++],triangles=data[at++];
  // Only the highest section emits the model. All other matching plates
  // are consumed, including podiums in the locally streamed layer.
  const model={start,vertices,triangles};
  for(let j=0;j<count;j++){
   const id=section(data[at++],data[at++],data[at++]);
   records.set(id,j===0?model:null);
  }
  start+=3*vertices+4*triangles;
 }
 return records;
}

function append(data,{start,vertices,triangles},f,position,info,index){
 const {cx,cy,value}=f,base=f.roof-value;
 const hash=Math.abs(Math.sin(cx*.034+cy*.045)*7919)%1;
 const family=facadeSeed(cx,cy,value,hash);
 const points=new Int16Array(3*vertices);
 for(let i=0;i<points.length;i+=vertices){
  let coord=0;
  for(let v=i;v<i+vertices;v++)points[v]=coord+=data[start++];
 }
 const headings=start+3*triangles;
 // Each point has a short list of faces sharing it. Avoid a heap object
 // per corner when meshing the busiest permanent group on mobile.
 const head=new Uint32Array(vertices);
 const next=new Uint32Array(3*triangles+1),code=new Uint16Array(next.length);
 const first=position.length/3;
 let emitted=0;
 let vertex=0;
 for(let t=0;t<triangles;t++){
  const face=data[headings+t],direction=face&2047,angle=(direction-1)*Math.PI/1800;
  const seed=(face&2048) ? .56+hash*.09 : family;
  const dx=Math.cos(angle),dy=Math.sin(angle);
  for(let j=0;j<3;j++){
   vertex+=data[start++];
   // Split hard corners but share all vertices along a continuous facade.
   let k=head[vertex];
   while(k&&code[k]!==face)k=next[k];
   if(!k){
    k=++emitted;
    next[k]=head[vertex];head[vertex]=k;code[k]=face;
    const x=points[vertex]/50,y=points[vertex+vertices]/50,z=points[vertex+2*vertices]/50;
    position.push(cx+x,cy+y,base+z);
    info.push(direction?1:2,seed,direction?x*dx+y*dy:0);
   }
   index.push(first+k-1);
  }
 }
}

export function towerLayer(atlas){
 if(!atlas.route?.towerData)return;
 let layer=layers.get(atlas);
 if(layer)return layer;
 const encoded=atlas.route.towerData;
 let records,data;
 layer={emit(f,position,info,index){
  if(f.value>=409.6||Math.abs(f.cx)>=26214||Math.abs(f.cy)>=26214)return false;
  records??=lookup(encoded);
  const match=records.get(section(Math.round(f.cx*20),Math.round(f.cy*20),Math.round(f.value*10)));
  if(match===undefined)return false;
  if(match){
   // Streamed tiles only see the lookup table. Decompress the geometry
   // once, and only in workers assigned a group containing a tower.
   data??=words(unzlibSync(decode(encoded.slice(encoded.indexOf('.')+1))));
   append(data,match,f,position,info,index);
  }
  return true;
 }};
 layers.set(atlas,layer);
 return layer;
}
