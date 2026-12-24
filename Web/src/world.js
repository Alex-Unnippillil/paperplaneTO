// All map and flight math uses (east, north, up), metres relative to the CN Tower.
import {unzlibSync} from 'fflate';
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const ease=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
export const yawTo=(p,g)=>Math.atan2(g[0]-p[0],g[1]-p[1]);
export const distance=(p,g)=>Math.hypot(g[0]-p[0],g[1]-p[1],g[2]-p[2]);
export const key=(x,y)=>(x+150)*4096+y+150;
export function terrain(bytes) {
 const s=new Int32Array(bytes.buffer,bytes.byteOffset,5),[x0,y0,step,w,h]=s;
 if(w*h*2+20!==bytes.length||step<=0)throw Error('Invalid terrain grid');
 const v=new Int16Array(bytes.buffer,bytes.byteOffset+20);
 return (e,n)=>{
   const x=(e-x0)/step,y=(n-y0)/step,i=Math.floor(x),j=Math.floor(y);
   if(i<0||j<0||i>=w-1||j>=h-1)return 0;
   const a=x-i,b=y-j,k=j*w+i;
   return .01*(v[k]*(1-Math.max(a,b))+v[k+w+1]*Math.min(a,b)+(a>b?v[k+1]*(a-b):v[k+w]*(b-a)));
 };
}
export class Atlas {
 constructor(bytes,grid,route,forDisplay=false){
  this.forDisplay=forDisplay;
  this.alt=terrain(grid);this.route=route;this.bytes=bytes;this.tiles=new Map();this.cache=new Map();
  this.footprints=new Map();this.probes=[];this.warmQueue=[];
  let v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(v.getUint32(0)!==0x50544f31)throw Error('Invalid Toronto map');
  const n=v.getUint32(4,true);for(let i=0;i<n;i++){
   let [x,y,off,len,size]=new Int32Array(bytes.buffer,bytes.byteOffset+8+i*20,5);
   if(off<8+n*20||off+len>bytes.length||size<4)throw Error('Invalid tile index');
   this.tiles.set(key(x,y),{x,y,off,len,size});
  }
 }
 read(id){
  if(this.cache.has(id)){
   const cached=this.cache.get(id);
   // Keep complete records available to consumers requesting full geometry.
   if(id!==this.lastUsed){this.cache.delete(id);this.cache.set(id,cached);this.lastUsed=id}
   return cached;
  }
  const meta=this.tiles.get(id);if(!meta)return [];
  const features=this.decode(meta,false);
  if(this.forDisplay)return features;
  this.cache.set(id,features);if(this.cache.size>70)this.cache.delete(this.cache.keys().next().value);
  return features;
 }
 decode(meta,physics){
  const {x,y,off,len,size}=meta,b=unzlibSync(this.bytes.subarray(off,off+len));
  if(b.length!==size)throw Error('Tile length mismatch');
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength),features=[];
  let i=4;const u=()=>{i+=2;return v.getUint16(i-2,true)};
  const count=v.getUint32(0,true);
  for(let j=0;j<count;j++){
   const type=b[i++],value=u()/10,n=u(),t=u();
   // Flight queries need building outlines. Skip the terrain tessellation,
   // road ribbons, triangle indices and other display-only allocations.
   if(physics&&type!==1){i+=4*n+6*t;continue}
   let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
   const p=new Float32Array(2*n),tri=physics?null:new Uint16Array(3*t);
   for(let k=0;k<2*n;k+=2){
    const e=x*1000+v.getInt16(i,true)*.1,r=y*1000+v.getInt16(i+2,true)*.1;i+=4;
    p[k]=e;p[k+1]=r;west=Math.min(west,e);east=Math.max(east,e);south=Math.min(south,r);north=Math.max(north,r);
   }
   if(physics)i+=6*t;
   else for(let k=0;k<tri.length;k++)tri[k]=u();
   const cx=(west+east)*.5,cy=(south+north)*.5;
   let roof=this.alt(cx,cy)+value,base=Infinity;
   // An extrusion must meet the low end of a sloping site as well as
   // clearing the high end. Physics and both mesh layers share this fit.
   if(type===1){
    for(let a=0;a<p.length;a+=2){
     const z=this.alt(p[a],p[a+1]);
     base=Math.min(base,z-1);roof=Math.max(roof,z+.5);
    }
   }
   features.push(physics?{type,p,west,east,south,north,roof}:{type,value,p,tri,n,cx,cy,west,east,south,north,roof,base});
  }
  if(i!==size)throw Error('Unexpected tile data');
  if(this.forDisplay&&!physics)return features;
  // The bin keys use world coordinates so footprints at a tile edge remain collidable.
  features.bins=new Map();
  for(const b of features){
   if(b.type!==1)continue;
   for(let x=Math.floor(b.west/64);x<=Math.floor(b.east/64);x++)
    for(let y=Math.floor(b.south/64);y<=Math.floor(b.north/64);y++){
     const k=key(x,y);
     if(!features.bins.has(k))features.bins.set(k,[]);
     features.bins.get(k).push(b);
    }
  }
  return features;
 }
 buildingBins(id){
  const meta=this.tiles.get(id);
  if(!meta)return;
  const complete=this.cache.get(id);
  if(complete)return complete.bins;
  let bins=this.footprints.get(id);
  if(bins)this.footprints.delete(id);
  else bins=this.decode(meta,true).bins;
  this.footprints.set(id,bins);
  if(this.footprints.size>24)this.footprints.delete(this.footprints.keys().next().value);
  return bins;
 }
 prewarm([x,y]){
  if(typeof window==='undefined'||this.forDisplay)return;
  const ix=Math.floor(x/1000),iy=Math.floor(y/1000);
  // Begin warming the next strip in the last 180 m before a tile seam.
  // Include the far corner on a diagonal approach.
  const edge=d=>d<180?-1:d>820?1:0;
  const dx=edge(x-1000*ix),dy=edge(y-1000*iy),hint=key(3*ix+dx,3*iy+dy);
  if(this.warmHint===hint)return;
  this.warmHint=hint;
  const queue=this.warmQueue;queue.length=0;
  const add=(i,j)=>{
   const id=key(ix+i,iy+j);
   if(this.tiles.has(id)&&!this.cache.has(id)&&!this.footprints.has(id))queue.push(id);
  };
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)add(i,j);
  for(let i=-1;i<=1;i++){if(dx)add(2*dx,i);if(dy)add(i,2*dy)}
  if(dx&&dy)add(2*dx,2*dy);
  if(this.warming||!queue.length)return;
  this.warming=true;
  const schedule=()=>window.requestIdleCallback?window.requestIdleCallback(step,{timeout:180}):window.setTimeout(step,16);
  const step=()=>{
   // A jump replaces the queue. A synchronous query always takes
   // precedence when the pilot gets there before an idle callback.
   while(queue.length){
    const id=queue.shift();
    if(this.cache.has(id)||this.footprints.has(id))continue;
    this.buildingBins(id);break;
   }
   if(queue.length)schedule();else this.warming=false;
  };
  schedule();
 }
 candidates(x,y){
  const ix=Math.floor(x/1000),iy=Math.floor(y/1000),owner=key(ix,iy);
  const cell=key(Math.floor(x/64),Math.floor(y/64));
  // The camera sweeps about 80 points per frame. Keep the last few
  // 64 m bins so wings and camera can straddle both types of seam
  // without rotating all nine owning tiles through the LRU on each ray.
  for(const p of this.probes)if(p.cell===cell&&p.owner===owner)return p.list;
  this.prewarm([x,y]);
  const list=[];
  for(let i=ix-1;i<=ix+1;i++)for(let j=iy-1;j<=iy+1;j++){
   const buildings=this.buildingBins(key(i,j))?.get(cell);
   if(buildings)for(const b of buildings)list.push(b);
  }
  this.probes.unshift({cell,owner,list});if(this.probes.length>8)this.probes.pop();
  return list;
 }
 // Only the City Hall model is north of the rail corridor in this landmark set.
 setLandmarks(points){
  this.hall=[];
  for(let i=0;i<points.length;i+=9){
   const x=points[i],y=points[i+1],z=points[i+2];if(y<1000)continue;
   const ax=points[i+3]-x,ay=points[i+4]-y,bx=points[i+6]-x,by=points[i+7]-y;
   const det=ax*by-ay*bx;
   if(Math.abs(det)<.001)continue;
   this.hall.push({x,y,z,ux:by/det,uy:-bx/det,vx:-ay/det,vy:ax/det,dz1:points[i+5]-z,dz2:points[i+8]-z});
  }
 }
 collision([x,y,z]){
  if(z<=this.alt(x,y)+.8)return 'Low altitude';
  const [rx,ry]=this.route.rogers;
  const tower=z-this.alt(0,0),r=Math.hypot(x,y);
  if(tower<554 && r<(tower<327?7+23*Math.pow(1-tower/327,2):tower<365?23:tower<445?6:tower<455?9:2.8))return 'CN Tower';
  let dome=((x-rx)/126)**2+((y-ry)/115)**2;
  if(dome<1 && z<this.alt(rx,ry)+34+60*Math.sqrt(1-dome))return 'Rogers Centre';
  if(this.hall&&x>150&&x<305&&y>1155&&y<1295&&z<118){
   for(const f of this.hall){
    const u=(x-f.x)*f.ux+(y-f.y)*f.uy,v=(x-f.x)*f.vx+(y-f.y)*f.vy;
    if(u>=0&&v>=0&&u+v<=1&&z<=f.z+u*f.dz1+v*f.dz2)return 'City Hall';
   }
  }
  if(z>430)return '';
  for(const b of this.candidates(x,y)){
   if(b.roof<z-.35||b.west>x||b.east<x||b.south>y||b.north<y)continue;
   let inside=false,p=b.p;
   for(let a=0,h=p.length-2;a<p.length;h=a,a+=2)
    if((p[a+1]>y)!==(p[h+1]>y)&& x<(p[h]-p[a])*(y-p[a+1])/(p[h+1]-p[a+1])+p[a])inside=!inside;
   if(inside)return 'Building';
  }
  return '';
 }
}
// Locations of the folded glider in metres. Test the nose, keel and both
// wings as well as the centre. The order matches the renderer's ZXY Euler.
const hull=[[0,2.95,.11],[0,-1.77,-.41],[-2.61,-2.12,.36],[2.61,-2.12,.36],[-1.31,-2,.2],[1.31,-2,.2]];
export function airframeHit(f,atlas){
 const p=f.pos,hit=atlas.collision(p);
 if(hit || p[2]>565)return hit;
 // Descending from above the building checks should also prefetch before
 // reaching roof height. The other probes share this one prefetch hint.
 if(p[2]>430)atlas.prewarm?.(p);
 const bank=f.bank+(f.roll||0),pitch=f.pitch+(f.flip||0);
 const cs=Math.cos(f.yaw),sn=Math.sin(f.yaw),cb=Math.cos(bank),sb=Math.sin(bank),cp=Math.cos(pitch),sp=Math.sin(pitch);
 for(const [x,y,z] of hull){
  const lateral=cb*x+sb*z,vertical=cb*z-sb*x,forward=cp*y-sp*vertical;
  const obstacle=atlas.collision([p[0]+cs*lateral+sn*forward,p[1]-sn*lateral+cs*forward,p[2]+sp*y+cp*vertical]);
  if(obstacle)return obstacle;
 }
 return '';
}
// Sweep the camera centre and both sides of its near plane. Retract before
// the first obstruction and damp expansion so a corner cannot fling it back.
export function cameraArm(atlas,start,end,right,previous,dt){
 const dx=end[0]-start[0],dy=end[1]-start[1],dz=end[2]-start[2];
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy,dz)*2));
 let limit=1;
 if(Math.min(start[2],end[2])<565){
  ray:for(let i=1;i<=steps;i++){
   const t=i/steps,x=start[0]+t*dx,y=start[1]+t*dy,z=start[2]+t*dz;
   for(const w of [0,-.52,.52]){
    if(atlas.collision([x+w*right[0],y+w*right[1],z-.18])){
     limit=Math.max(0,(i-2)/steps);break ray;
    }
   }
  }
 }
 return Math.min(limit,ease(previous,1,6,dt));
}
// Browser shortcut 0 starts along a verified low-level corridor. Keep the
// shared nine native launch sites and their numbering unchanged.
export function addStreetPass(route){
 const id=route.spawns.length;
 route.areas.push('Financial District');
 route.spawns.push([603,479,23]);
 route.lowPass={id,yaw:-.304,speed:31};
 return id;
}
export class Glider {
 constructor(route){this.route=route;this.reset()}
 reset(free=false,area=0){
  this.free=free;this.zone=area;this.elapsed=0;this.index=0;this.crashes=0;this.done=false;this.energy=1;this.checkpoint=null;
  const pass=free&&area===this.route.lowPass?.id?this.route.lowPass:null;
  this.setAt(free?this.route.spawns[area]:this.route.start,pass?.yaw??(free&&area!==0?0:null));
  if(pass)this.speed=this.groundSpeed=pass.speed;
 }
 setAt(pos,heading=null){
  this.pos=[...pos];this.yaw=heading??yawTo(pos,this.route.gates[this.index]);
  this.pitch=this.bank=this.roll=this.flip=0;this.speed=this.groundSpeed=42;
  this.powered=this.braking=false;this.move=this.lastTrick=null;this.progress=0;
 }
 trick(name){
  if(this.done||this.move||this.energy<.2||this.pos[2]>1240||
    (name!=='left'&&name!=='right'&&name!=='loop'))return false;
  // Don't flatten a loop against the flight ceiling.
  if(name==='loop'&&this.pos[2]+this.speed*.95>1250)return false;
  this.energy-=.2;this.move=name;this.progress=0;
  return true;
 }
 update(dt,turn,lift,boost,atlas,brake=false){
  if(this.done)return;
  this.elapsed+=dt;
  const loop=this.move==='loop';
  this.braking=brake&&!loop;this.powered=boost&&!brake&&!loop&&this.energy>.002;
  this.energy=clamp(this.energy+dt*(this.powered?-.235:boost?0:.095),0,1);
  if(!loop){
   // Tighter control response at every frame rate, still with a soft return
   // to level when the stick (or a digital key) is released.
   this.bank=ease(this.bank,turn*1.13,6.5,dt);
   const sink=.026+.043*Math.abs(this.bank)+Math.max(0,23-this.speed)*.043;
   this.pitch=ease(this.pitch,lift*.74-sink,5.5,dt);
   const thrust=this.braking?2.35*(23-this.speed):(this.powered?39:0)+.47*(42-this.speed);
   this.speed=clamp(this.speed+dt*(thrust-16*Math.sin(this.pitch)-2.2*Math.abs(this.bank)),14,88);
   this.yaw+=Math.sin(this.bank)*dt*1.53*Math.sqrt(42/this.speed);
  }
  let ahead=1,side=0,up=0,completed=false;
  if(this.move){
   // Integrate the tangent at the midpoint of each physics step. The
   // camera follows the displaced centre but keeps its horizon steady.
   const next=Math.min(1,this.progress+dt/(loop?2.55:1.45));
   const phase=Math.PI*(this.progress+next),end=2*Math.PI*next;
   if(loop){
    const angle=phase-.22*Math.sin(phase);
    ahead=Math.cos(angle);up=Math.sin(angle);
    this.flip=end-.22*Math.sin(end);
   }else{
    const sign=this.move==='left'?-1:1;
    side=sign*.28*(1-Math.cos(phase));up=.43*Math.sin(phase);
    ahead=Math.sqrt(1-side*side-up*up);
    this.roll=sign*(end-.48*Math.sin(end));
    this.flip=.21*Math.sin(end);
   }
   this.progress=next;
   if(next===1){
    this.lastTrick=this.move;this.move=null;this.roll=this.flip=0;completed=true;
   }
  }
  const p=this.pos,cp=Math.cos(this.pitch),sp=Math.sin(this.pitch);
  const forward=ahead*cp-up*sp,s=this.speed*dt,sn=Math.sin(this.yaw),cs=Math.cos(this.yaw);
  this.groundSpeed=this.speed*Math.hypot(forward,side);
  p[0]+=s*(sn*forward+cs*side);p[1]+=s*(cs*forward-sn*side);
  p[2]=Math.min(p[2]+s*(ahead*sp+up*cp),1250);
  let hit=Math.abs(p[0])>22000||p[1]<-8000||p[1]>25000?'Map edge':airframeHit(this,atlas);
  if(hit){
   this.crashes++;this.elapsed+=3;this.energy=1;
   if(this.free&&hit!=='Map edge')this.setAt([p[0],p[1],Math.max(hit==='CN Tower'?575:395,atlas.alt(p[0],p[1])+255,p[2]+80)],this.yaw);
   else if(this.free)this.setAt(this.route.spawns[this.zone],0);
   else this.setAt(this.checkpoint||this.route.start);
   return 'crash';
  }
  if(!this.free&&distance(p,this.route.gates[this.index])<=this.route.radius){
    this.checkpoint=this.route.gates[this.index++];this.energy=1;
    this.done=this.index===this.route.gates.length;
    return this.done?'finish':'gate';
  }
  if(completed){
   this.trickHeight=p[2]-atlas.alt(p[0],p[1]);
   return 'trick';
  }
 }
}
