import {Vector3} from 'three';
import {surveyCells,stride,tileName,apron,edgePixels,nearCells,nearName,nearStride,nearApron} from './survey-grid.js';

const slots=Array.from({length:11},(_,i)=>i);
const mod=x=>((x%3)+3)%3;
const index=(i,j)=>mod(j)*3+mod(i);
const dispose=t=>{if(t){t.dispose();t.image?.close?.()}};

export function surveyUniforms(){
 const uniforms={streetDetail:{value:0},surveyInfo:{value:slots.map(()=>new Vector3())}};
 for(const i of slots)uniforms['survey'+i]={value:null};
 return uniforms;
}

// WebGL2 supports at least 16 fragment samplers. Use literal names, since
// some mobile GLSL compilers reject even a uniform sampler array index.
export const surveyShader=`
uniform vec3 surveyInfo[11];
uniform float streetDetail;
${slots.map(i=>'uniform sampler2D survey'+i+';').join('\n')}
int slotOf(vec2 ij){vec2 q=mod(ij,3.);return int(q.x+3.*q.y+.5);}
float gainAt(vec2 ij){
 vec3 m=surveyInfo[slotOf(ij)];
 return all(equal(m.xy,ij))?m.z:0.;
}
vec3 surveyOrtho(vec2 xy,vec2 dx,vec2 dy){
 vec2 cell=floor(xy/${stride}.);
 vec2 p=xy-cell*${stride}.;
 float gain=gainAt(cell);
 float dist=distance(cameraPosition.xy,xy);
 if(gain<=0.||dist>510.)return baseOrtho(xy,dx,dy);
 // Match the lower of the two fades on a boundary. Two resident neighbours
 // meet at full resolution, even where four map cells meet at a corner.
 vec2 edge=min(p,${stride}.-p),s=sign(p-${stride/2}.);
 vec2 f=smoothstep(vec2(0.),vec2(22.),edge);
 if(edge.x<22.)gain=min(gain,mix(gainAt(cell+vec2(s.x,0.)),1.,f.x));
 if(edge.y<22.)gain=min(gain,mix(gainAt(cell+vec2(0.,s.y)),1.,f.y));
 if(max(edge.x,edge.y)<22.)gain=min(gain,mix(gainAt(cell+s),1.,max(f.x,f.y)));
 gain*=1.-smoothstep(355.,510.,dist);
 const float span=${stride+apron*2}.;
 vec2 uv=(p+${apron}.)/span;
 vec3 color=vec3(0.);
 int id=slotOf(cell);
 ${slots.slice(0,9).map(i=>'if(id=='+i+')color=textureGrad(survey'+i+',uv,dx/span,dy/span).rgb;').join('else ')}
 if(gain>=1.)return color;
 return mix(baseOrtho(xy,dx,dy),color,gain);
}
// Two additional samplers fit the WebGL 2 minimum, including the four
// regional photographs and the sun shadow map. Keep both scales resident.
// Near a missing neighbour, resolve to the coarser survey over 14 metres.
float closeWeight(vec2 p,vec2 cell,vec3 other){
 const float size=${nearStride}.;
 vec2 edge=min(p,size-p);
 vec2 q=smoothstep(vec2(0.),vec2(14.),edge);
 vec2 stepCell=sign(p-size*.5);
 if(all(equal(cell+vec2(stepCell.x,0.),other.xy)))q.x=mix(q.x,1.,other.z);
 if(all(equal(cell+vec2(0.,stepCell.y),other.xy)))q.y=mix(q.y,1.,other.z);
 return q.x*q.y;
}
vec3 ortho(vec2 xy,vec2 dx,vec2 dy){
 float gain=streetDetail*(1.-smoothstep(84.,168.,distance(cameraPosition.xy,xy)));
 if(gain<=0.)return surveyOrtho(xy,dx,dy);
 vec2 cell=floor(xy/${nearStride}.);
 vec2 p=xy-cell*${nearStride}.;
 vec3 a=surveyInfo[9],b=surveyInfo[10];
 bool first=all(equal(a.xy,cell))&&a.z>0.;
 if(!first&&(!all(equal(b.xy,cell))||b.z<=0.))return surveyOrtho(xy,dx,dy);
 gain*=(first?a.z:b.z)*closeWeight(p,cell,first?b:a);
 const float w=${nearStride+2*nearApron}.;
 vec2 uv=(p+${nearApron}.)/w;
 vec3 color=first?textureGrad(survey9,uv,dx/w,dy/w).rgb:textureGrad(survey10,uv,dx/w,dy/w).rgb;
 if(gain>=1.)return color;
 return mix(surveyOrtho(xy,dx,dy),color,gain);
}
`;

// Three consecutive rows and columns map to unique slots, even west and
// south of the CN Tower. Prefetch along the heading and retain near ties.
export class Survey{
 constructor(route,uniforms,read,upload){
  this.u=uniforms;
  this.cells=new Set(surveyCells(route).map(([x,y])=>tileName(x,y)));
  this.near=new Set(nearCells(route).map(([x,y])=>nearName(x,y)));
  this.close=false;
  this.read=read;this.upload=upload;
  this.active=new Map();this.loading=new Map();this.failed=new Set();
  this.queue=[];this.busy=false;
 }
 get readyCount(){return this.active.size}
 get nearCount(){
  let n=0;
  for(const tile of this.active.values())if(tile.id>=9)n++;
  return n;
 }
 closePanels(x,y,yaw,speed,high){
  const ix=Math.floor(x/nearStride),iy=Math.floor(y/nearStride);
  const lead=Math.min(145,Math.max(0,speed*2.5));
  const px=x+Math.sin(yaw)*lead,py=y+Math.cos(yaw)*lead;
  const list=[];
  for(let i=ix-1;i<=ix+1;i++)for(let j=iy-1;j<=iy+1;j++){
   const name=nearName(i,j);
   if(!this.near.has(name)||this.failed.has(name))continue;
   const cx=(i+.5)*nearStride,cy=(j+.5)*nearStride;
   const edge=(a,b)=>Math.hypot(Math.max(0,Math.abs(cx-a)-nearStride/2),Math.max(0,Math.abs(cy-b)-nearStride/2));
   const here=edge(x,y),ahead=edge(px,py);
   if(Math.min(here,ahead)>168)continue;
   const rank=here===0?-100:here*.45+ahead*.55-(this.active.has(name)?16:0);
   list.push({i,j,name,rank,size:high?edgePixels:edgePixels*.75});
  }
  list.sort((a,b)=>a.rank-b.rank);
  list.length=Math.min(list.length,high?2:1);
  // A retained, loading or already decoded panel owns the same slot
  // across replans, even after its rank changes on a turn.
  const free=new Set([9,10]);
  for(const c of list){
   const old=this.active.get(c.name)||this.loading.get(c.name)||this.queue.find(t=>t.name===c.name);
   if(old&&free.delete(old.id))c.id=old.id;
  }
  for(const c of list)if(c.id===undefined){
   c.id=free.values().next().value;free.delete(c.id);
  }
  return list;
 }
 plan([x,y],yaw,speed,high){
  const ix=Math.floor(x/stride),iy=Math.floor(y/stride);
  const lead=Math.min(225,Math.max(0,speed*3));
  const px=x+Math.sin(yaw)*lead,py=y+Math.cos(yaw)*lead;
  const candidates=[];
  for(let i=ix-1;i<=ix+1;i++)for(let j=iy-1;j<=iy+1;j++){
   const name=tileName(i,j);
   if(!this.cells.has(name)||this.failed.has(name))continue;
   const cx=(i+.5)*stride,cy=(j+.5)*stride;
   const toEdge=(x,y)=>Math.hypot(Math.max(0,Math.abs(cx-x)-stride/2),Math.max(0,Math.abs(cy-y)-stride/2));
   const here=toEdge(x,y),ahead=toEdge(px,py);
   if(Math.min(here,ahead)>510)continue;
   const rank=here*.56+ahead*.44-(this.active.has(name)?42:0);
   candidates.push({i,j,name,id:index(i,j),rank,size:high?edgePixels:edgePixels/2});
  }
  candidates.sort((a,b)=>a.rank-b.rank);
  const wanted=candidates.slice(0,high?9:4);
  if(this.close){
   const [under,ahead]=this.closePanels(x,y,yaw,speed,high);
   if(under)wanted.splice(1,0,under);
   if(ahead)wanted.splice(3,0,ahead);
  }
  this.wanted=new Map(wanted.map(c=>[c.name,c]));
  this.origin=[x,y,yaw,high];
 }
 request(cell){
  const {name,size}=cell;
  this.loading.set(name,cell);
  this.read(name,size).then(texture=>{
   const desired=this.wanted.get(name);
   if(desired?.size===size)this.queue.push({...desired,texture});
   else dispose(texture);
  }).catch(()=>{this.failed.add(name);this.wanted.delete(name)})
   .finally(()=>this.loading.delete(name));
 }
 step(pos,yaw,speed,dt,high,above=Infinity){
  // Ground-relative camera altitude, not elevation above lake level.
  const low=this.close,limit=high?165:120;
  this.close=above<limit+(low?24:0);
  const u=Math.max(0,Math.min(1,(limit-above)/85));
  this.u.streetDetail.value=u*u*(3-2*u);
  if(!this.read)return false;
  const prev=this.origin;
  if(!prev||low!==this.close||high!==prev[3]||Math.hypot(pos[0]-prev[0],pos[1]-prev[1])>(this.close?9:18)||Math.abs(yaw-prev[2])>.32)
   this.plan(pos,yaw,speed,high);
  const meta=this.u.surveyInfo.value;
  let dirty=false,fading=false;
  for(const [name,c] of this.active){
   const v=meta[c.id],before=v.z,keep=this.wanted.get(name)?.size===c.size;
   v.z=keep?Math.min(1,before+dt*1.8):Math.max(0,before-dt*2.8);
   if(before!==v.z)dirty=true;
   if(v.z>0&&v.z<1)fading=true;
   if(!keep&&!v.z){
    this.active.delete(name);this.u['survey'+c.id].value=null;
    dispose(c.texture);
   }
  }
  // A warp or a quality change can invalidate a decode while in flight.
  // Stop at one upload per frame and never hold more than two decodes.
  let installed=false;
  this.queue=this.queue.filter(c=>{
   if(this.wanted.get(c.name)?.size!==c.size){dispose(c.texture);return false}
   c.id=this.wanted.get(c.name).id;
   const closeCount=this.nearCount;
   const full=c.id>=9?closeCount>=(high?2:1):this.active.size-closeCount>=(high?9:4);
   if(installed||full||this.u['survey'+c.id].value)return true;
   this.upload(c.texture);
   this.u['survey'+c.id].value=c.texture;
   meta[c.id].set(c.i,c.j,0);
   this.active.set(c.name,c);installed=true;
   return false;
  });
  for(const [name,c] of this.wanted){
   if(this.queue.length+this.loading.size>=2)break;
   if(this.active.has(name)||this.loading.has(name)||this.queue.some(t=>t.name===name))continue;
   this.request(c);
  }
  this.busy=!!(installed||fading||this.queue.length||this.loading.size||this.active.size!==this.wanted.size);
  return dirty;
 }
}
