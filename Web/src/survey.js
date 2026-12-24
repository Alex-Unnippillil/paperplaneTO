import {Vector3} from 'three';
import {surveyCells,stride,tileName,apron,edgePixels} from './survey-grid.js';

const slots=Array.from({length:9},(_,i)=>i);
const mod=x=>((x%3)+3)%3;
const index=(i,j)=>mod(j)*3+mod(i);
const dispose=t=>{if(t){t.dispose();t.image?.close?.()}};

export function surveyUniforms(){
 const uniforms={surveyInfo:{value:slots.map(()=>new Vector3())}};
 for(const i of slots)uniforms['survey'+i]={value:null};
 return uniforms;
}

// WebGL2 supports at least 16 fragment samplers. Use literal names, since
// some mobile GLSL compilers reject even a uniform sampler array index.
export const surveyShader=`
uniform vec3 surveyInfo[9];
${slots.map(i=>'uniform sampler2D survey'+i+';').join('\n')}
int slotOf(vec2 ij){vec2 q=mod(ij,3.);return int(q.x+3.*q.y+.5);}
float gainAt(vec2 ij){
 vec3 m=surveyInfo[slotOf(ij)];
 return all(equal(m.xy,ij))?m.z:0.;
}
vec3 ortho(vec2 xy,vec2 dx,vec2 dy){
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
 ${slots.map(i=>'if(id=='+i+')color=textureGrad(survey'+i+',uv,dx/span,dy/span).rgb;').join('else ')}
 if(gain>=1.)return color;
 return mix(baseOrtho(xy,dx,dy),color,gain);
}
`;

// Three consecutive rows and columns map to unique slots, even west and
// south of the CN Tower. Prefetch along the heading and retain near ties.
export class Survey{
 constructor(route,uniforms,read,upload){
  this.u=uniforms;
  this.cells=new Set(surveyCells(route).map(([x,y])=>tileName(x,y)));
  this.read=read;this.upload=upload;
  this.active=new Map();this.loading=new Map();this.failed=new Set();
  this.queue=[];this.busy=false;
 }
 get readyCount(){return this.active.size}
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
  this.wanted=new Map(candidates.slice(0,high?9:4).map(c=>[c.name,c]));
  this.origin=[x,y,yaw,high];
 }
 request(cell){
  const {name,size}=cell;
  this.loading.set(name,cell);
  this.read(name,size).then(texture=>{
   if(this.wanted.get(name)?.size===size)this.queue.push({...cell,texture});
   else dispose(texture);
  }).catch(()=>{this.failed.add(name);this.wanted.delete(name)})
   .finally(()=>this.loading.delete(name));
 }
 step(pos,yaw,speed,dt,high){
  if(!this.read)return false;
  const prev=this.origin;
  if(!prev||high!==prev[3]||Math.hypot(pos[0]-prev[0],pos[1]-prev[1])>18||Math.abs(yaw-prev[2])>.32)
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
   if(installed||this.active.size>=(high?9:4)||this.u['survey'+c.id].value)return true;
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
