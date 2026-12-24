import * as T from 'three';
import {meshData} from './mesh.js';
import {settings} from './layers.js';

// Receivers such as runways, water and roads lie within centimetres of
// each other. Only raised geometry belongs in the sun's caster map.
const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
depth.onBeforeCompile=shader=>{
 shader.vertexShader='attribute vec3 info;\n'+shader.vertexShader.replace('#include <project_vertex>',`
  #include <project_vertex>
  float surface=mod(info.x,10.);
  if(surface>2.5&&surface<6.5)gl_Position=vec4(2.,2.,2.,1.);
 `);
};
function mesh(data,mat){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(data.position,3));
 g.setAttribute('info',new T.BufferAttribute(data.info,3));
 g.setIndex(new T.BufferAttribute(data.index,1));g.computeVertexNormals();g.computeBoundingSphere();
 const part=new T.Mesh(g,mat);part.customDepthMaterial=depth;part.receiveShadow=true;part.castShadow=true;
 return part;
}

// Permanent ground and true roof silhouettes in spatial batches. A district
// jump cannot uncover a hole between the ground, water and the next tile.
export async function horizon(atlas,scene,mat,progress){
 const groups=new Map(),batches=[];
 for(const [id,{x,y}] of atlas.tiles){
  const k=Math.floor(x/2)*1000+Math.floor(y/2);
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push(id);
 }
 let done=0,last=performance.now();
 for(const ids of groups.values()){
  const data=meshData(atlas,ids,true);
  if(data.index.length){
   const part=mesh(data,mat);
   part.visible=false;scene.add(part);batches.push(part);
  }
  done++;
  if(performance.now()-last>100){
   progress(Math.floor(100*done/groups.size));
   await new Promise(resolve=>setTimeout(resolve,0));last=performance.now();
  }
 }
 return (x,y)=>{
  for(const part of batches){
   const {center:c,radius:r}=part.geometry.boundingSphere;
   const d=Math.hypot(c.x-x,c.y-y)-r;
   // Below 0.1% contrast at the outer boundary of the haze.
   part.visible=d<13500;
   part.castShadow=d<3400;
  }
 };
}

export class StreamingCity {
 constructor(atlas,scene,mat,grid,workerCode){
  this.atlas=atlas;this.scene=scene;this.mat=mat;this.active=new Map();this.queue=[];this.quality=true;
  this.ready=[];this.pending=new Set();this.wanted=new Set();this.worker=null;
  if(workerCode&&typeof Worker!=='undefined'){
   const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}));
   try{
    const worker=new Worker(url);this.worker=worker;
    worker.onmessage=({data})=>{
     if(this.wanted.has(data.id)&&!this.active.has(data.id))this.ready.push(data);
     else this.pending.delete(data.id);
    };
    worker.onerror=event=>{
     event.preventDefault();this.stopWorker();
     this.refresh(this.e,this.n,true);
    };
    worker.postMessage({city:atlas.bytes,grid,route:atlas.route});
   }catch{this.stopWorker()}
   finally{URL.revokeObjectURL(url)}
  }
 }
 stopWorker(){
  this.worker?.terminate();this.worker=null;this.pending.clear();this.ready=[];
 }
 refresh(e,n,force=false){
  if(!force && Math.hypot(this.e-e,this.n-n)<80)return;
  this.e=e;this.n=n;this.queue=[];this.wanted.clear();
  const {preload,evict}=settings(this.quality);
  for(const [id,t] of this.atlas.tiles){
   const dist=Math.hypot(t.x*1000+500-e,t.y*1000+500-n);
   const prev=this.active.get(id);
   if(dist>evict&&prev){
    prev.removeFromParent();prev.geometry.dispose();this.active.delete(id);
   }
   if(dist>preload)continue;
   this.wanted.add(id);
   if(!prev&&!this.pending.has(id))this.queue.push({id,dist});
  }
  this.queue.sort((a,b)=>a.dist-b.dist);
 }
 put(id,data){
  if(this.active.has(id)||!this.wanted.has(id))return;
  const tile=mesh(data,this.mat);
  this.scene.add(tile);this.active.set(id,tile);
 }
 process(initial=false){
  if(initial){
   // A warp can overtake the worker. Fill all currently visible cells
   // before publishing this camera and ignore duplicate late results.
   for(const id of this.wanted){
    if(!this.active.has(id))this.put(id,meshData(this.atlas,[id],false));
   }
   this.ready.forEach(r=>this.pending.delete(r.id));this.ready=[];this.queue=[];
   return;
  }
  if(!this.worker){
   const job=this.queue.shift();
   if(job)this.put(job.id,meshData(this.atlas,[job.id],false));
   return;
  }
  const item=this.ready.shift();
  if(item){this.pending.delete(item.id);this.put(item.id,item.result)}
  while(this.queue.length&&this.pending.size<3){
   const {id}=this.queue.shift();this.pending.add(id);this.worker.postMessage({id});
  }
 }
 get busy(){return this.queue.length+this.pending.size>0}
}
