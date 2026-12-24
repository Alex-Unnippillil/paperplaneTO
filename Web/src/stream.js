import * as T from 'three';
import {meshData,meshSteps} from './mesh.js';
import {Atlas} from './world.js';
import {localReach,scanStep,cameraOffset,settings} from './layers.js';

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
 g.setIndex(new T.BufferAttribute(data.index,1));
 if(data.normal){
  g.setAttribute('normal',new T.BufferAttribute(data.normal,3,true));
  const [x,y,z,r]=data.bounds;
  g.boundingSphere=new T.Sphere(new T.Vector3(x,y,z),r);
 }else{g.computeVertexNormals();g.computeBoundingSphere()}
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

const pipelineDepth=3;
const byPriority=(a,b)=>a.score-b.score||a.id-b.id;
export class StreamingCity {
 constructor(atlas,scene,mat,grid,workerCode){
  this.atlas=atlas;this.grid=grid;this.scene=scene;this.mat=mat;this.quality=true;
  this.active=new Map();this.queue=[];this.wanted=new Set();this.missing=new Map();
  this.ready=[];this.pending=new Map();this.ticket=0;this.streamTime=0;this.visibleRadius=0;
  this.worker=null;this.partial=null;
  if(workerCode&&typeof Worker!=='undefined'){
   let url;
   try{
    url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}));
    const worker=this.worker=new Worker(url);
    worker.onmessage=({data})=>{
     if(worker!==this.worker)return;
     const request=this.pending.get(data.ticket);
     if(!request)return;
     this.pending.delete(data.ticket);
     if(request.id!==data.id){this.stopWorker();return}
     if(!request.cancelled&&this.missing.has(data.id))this.ready.push(data);
    };
    worker.onerror=worker.onmessageerror=event=>{
     event.preventDefault();
     if(worker===this.worker)this.stopWorker();
    };
    worker.postMessage({city:atlas.bytes,grid,route:atlas.route});
   }catch{this.stopWorker()}
   finally{if(url)URL.revokeObjectURL(url)}
  }
 }
 stopWorker(){
  this.worker?.terminate();this.worker=null;this.pending.clear();
  if(this.e!==undefined)this.refresh(this.x,this.y,true,this.yaw,this.speed);
 }
 refresh(e,n,force=false,yaw=0,speed=0){
  this.x=e;this.y=n;
  const cfg=settings(this.quality);
  // A turn can change future demand even before the next position scan.
  const lead=Math.min(cfg.lead,Math.max(0,speed)*9);
  const dx=Math.sin(yaw)*lead,dy=Math.cos(yaw)*lead;
  if(!force&&Math.hypot(this.e-e,this.n-n)<scanStep&&Math.hypot(this.dx-dx,this.dy-dy)<160)return;
  this.e=e;this.n=n;this.dx=dx;this.dy=dy;this.yaw=yaw;this.speed=speed;
  this.wanted.clear();this.missing.clear();
  for(const [id,t] of this.atlas.tiles){
   const x=t.x*1000+500,y=t.y*1000+500;
   const dist=Math.hypot(x-e,y-n),ahead=Math.hypot(x-e-dx,y-n-dy);
   const prev=this.active.get(id);
   if(prev&&dist>cfg.evict){
    prev.removeFromParent();prev.geometry.dispose();this.active.delete(id);
   }
   // Retain the omnidirectional buffer for reversals and add a forward lobe.
   if(Math.min(dist,ahead)>cfg.preload)continue;
   this.wanted.add(id);
   if(!prev){
    const bonus=Math.min(Math.max(0,dist-1400),Math.max(0,dist-ahead)*.65);
    this.missing.set(id,{id,x,y,score:dist-bonus});
   }
  }
  // Cancelled requests still occupy a physical worker slot until their
  // replies arrive. A return to the same district gets a new ticket.
  const scheduled=new Set();
  for(const request of this.pending.values()){
   if(!this.missing.has(request.id))request.cancelled=true;
   if(!request.cancelled)scheduled.add(request.id);
  }
  this.ready=this.ready.filter(r=>this.missing.has(r.id));
  for(const item of this.ready)scheduled.add(item.id);
  if(this.partial){
   if(this.missing.has(this.partial.id))scheduled.add(this.partial.id);
   else this.partial=null;
  }
  this.queue=Array.from(this.missing.values()).filter(job=>!scheduled.has(job.id)).sort(byPriority);
 }
 dispatch(){
  while(this.queue.length&&this.pending.size+this.ready.length<pipelineDepth){
   const {id}=this.queue.shift(),ticket=++this.ticket;
   this.pending.set(ticket,{id,started:this.streamTime});
   try{this.worker.postMessage({id,ticket})}
   catch{this.stopWorker();return}
  }
 }
 stepFallback(){
  if(!this.partial&&this.queue.length){
   // Do not evict nearby collision data while prefetching display geometry.
   this.display??=new Atlas(this.atlas.bytes,this.grid,this.atlas.route,true);
   const {id}=this.queue.shift();
   this.partial={id,it:meshSteps(this.display,[id],false)};
  }
  if(!this.partial)return;
  const {id,it}=this.partial,deadline=performance.now()+2.5;
  do{
   const step=it.next();
   if(step.done){this.ready.push({id,result:step.value});this.partial=null;break}
  }while(performance.now()<deadline);
 }
 install(dt){
  this.ready.sort((a,b)=>byPriority(this.missing.get(a.id),this.missing.get(b.id)));
  const limit=this.quality&&dt<.024?2:1;
  let budget=2*1024*1024;
  for(let i=0;i<limit&&this.ready.length;i++){
   const {id,result}=this.ready[0];
   const bytes=result.position.byteLength+result.info.byteLength+result.index.byteLength+result.normal.byteLength;
   if(i&&bytes>budget)break; // A single oversize tile must still make progress.
   budget-=bytes;this.ready.shift();
   const tile=mesh(result,this.mat);
   this.scene.add(tile);this.active.set(id,tile);this.missing.delete(id);
  }
 }
 process(initial=false,dt=1/60){
  // Warps only seed the pipeline. Never synchronously mesh a new district.
  if(!initial){
   // Count active frame time so a backgrounded tab does not disable a
   // healthy worker. A lost response must not keep this district waiting.
   this.streamTime+=Math.min(dt,.1);
   const oldest=this.pending.values().next().value;
   if(oldest&&this.streamTime-oldest.started>6)this.stopWorker();
   if(!this.worker&&!this.ready.length)this.stepFallback();
   if(this.ready.length)this.install(dt);
  }
  if(this.worker)this.dispatch();
  // Fade only into an area known to be complete. The fixed skyline and
  // ground never depend on this radius, even if the worker falls behind.
  const {end}=settings(this.quality);
  let target=end;
  for(const job of this.missing.values()){
   target=Math.min(target,Math.hypot(job.x-this.x,job.y-this.y)-localReach-cameraOffset);
  }
  this.visibleRadius=Math.max(0,Math.min(target,this.visibleRadius+3600*Math.min(.033,dt)));
  // Keep prefetched cells available in CPU memory. Submit geometry to the
  // renderer shortly before it can enter the fade, even during a turn.
  for(const tile of this.active.values()){
   const {center:c,radius:r}=tile.geometry.boundingSphere;
   tile.visible=(c.x-this.x)**2+(c.y-this.y)**2<(end+cameraOffset+160+r)**2;
  }
 }
 get busy(){
  return this.missing.size>0||this.pending.size>0||
   (this.e!==undefined&&this.visibleRadius<settings(this.quality).end);
 }
}
