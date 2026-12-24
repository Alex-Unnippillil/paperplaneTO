import * as T from 'three';
import {MailRun,destinations} from './post.js';
import {yawTo} from './world.js';

// An open arc from the Islands towards downtown, turning east before
// Queens Quay. All 12 centres and their approach corridors clear the map.
const launch=[-590,-2280,145],radius=32;
const stars=[
 [-572,-2130,141],[-502,-1954,132],[-400,-1790,118],[-265,-1638,99],
 [-132,-1470,79],[12,-1339,58],[180,-1260,52],[362,-1210,66],
 [546,-1200,82],[712,-1280,91],[825,-1425,95],[856,-1618,99]
];
const names={left:'Left roll',right:'Right roll',loop:'Loop'};

// One billboard batch. The thin orbit shows the actual pickup radius.
// Shrink the solid centre on approach so the next star stays visible.
function beacons(scene,hits){
 const pos=[],index=[],uv=[],id=[];
 // Draw back to front along the default route. Distant markers never
 // overwrite the current pickup on the approach from the Islands.
 for(let i=stars.length-1;i>=0;i--){
  const point=stars[i],n=id.length;
  for(let k=0;k<4;k++){pos.push(...point);id.push(i)}
  uv.push(-1,-1,1,-1,1,1,-1,1);
  index.push(n,n+1,n+2,n,n+2,n+3);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setAttribute('slot',new T.Float32BufferAttribute(id,1));g.setIndex(index);
 g.computeBoundingSphere();g.boundingSphere.radius+=48;
 const uniforms={hits:{value:hits},clock:{value:0},closest:{value:0}};
 const mat=new T.ShaderMaterial({
  uniforms,transparent:true,depthWrite:false,toneMapped:false,
  vertexShader:`
   attribute float slot;
   uniform float hits[${stars.length}],closest,clock;
   varying float age,d,focus;
   varying vec2 offset;
   void main(){
    age=clock-hits[int(slot)];
    if(age>.42){gl_Position=vec4(2.,2.,2.,1.);return;}
    vec4 p=modelViewMatrix*vec4(position,1.);
    d=length(p.xyz);focus=1.-step(.5,abs(slot-closest));
    offset=uv*48.;
    p.xy+=offset;
    gl_Position=projectionMatrix*p;
   }`,
  fragmentShader:`
   uniform float clock;
   varying float age,d,focus;
   varying vec2 offset;
   void main(){
    float r=length(offset);
    float theta=atan(offset.x,offset.y+.0001);
    float pulse=.5+.5*sin(4.*clock);
    float rad=min(d*.095,10.+focus*(1.7+1.1*pulse));
    float a=mod(theta+.628319,1.256637)-.628319;
    // Fold into five points, then intersect each facet's straight edge.
    float edge=dot(vec2(sin(abs(a)),cos(a))*r,vec2(.65,.26))-.26*rad;
    float aa=max(.01,.65*fwidth(edge));
    float cover=1.-smoothstep(-aa,aa,edge);
    float light=.5+.5*cos(theta-a+.4);
    vec3 gold=mix(vec3(1.,.29,.015),vec3(1.,.88,.18),.32*step(0.,a)+.68*light);
    vec3 col=mix(gold,vec3(1.,.98,.73),smoothstep(-.075*rad,-.028*rad,edge));
    float glow=.50*exp(-1.8*r/max(.01,rad))*(1.+pulse);
    float orbit=abs(r-${radius.toFixed(1)});
    float width=max(.48,fwidth(r));
    float ring=(1.-smoothstep(.2,width+.35,orbit))*smoothstep(48.,102.,d);
    ring*=focus*(.43+.39*smoothstep(.48,.67,sin(12.*theta+clock*2.)));
    col=mix(col,vec3(1.,.54,.08),smoothstep(.36*rad,1.14*rad,r)*(1.-cover));
    float alpha=max(cover,max(glow,ring))*(.66+.34*focus)*(1.-smoothstep(510.,1740.,d));
    if(age>=0.){
     float t=age/.42;
     float burst=1.-smoothstep(0.,2.8,abs(r-10.-34.*t));
     alpha=(1.-t)*burst*(.6+.4*cos(theta*16.));
     col=vec3(1.,.91,.46);
    }
    gl_FragColor=vec4(col,alpha);
    #include <colorspace_fragment>
   }`
 });
 const mesh=new T.Mesh(g,mat);mesh.visible=false;mesh.renderOrder=3;scene.add(mesh);
 return mesh;
}

export class Challenges {
 constructor(scene){
  this.post=new MailRun();this.goal=4000;
  this.hits=new Float32Array(stars.length);
  this.mesh=beacons(scene,this.hits);
  this.start(null);
 }
 start(mode,pilot){
  this.mode=mode;this.done=this.won=false;
  this.score=0;this.combo=1;this.chain=0;this.previous=null;
  this.total=mode==='mail'?destinations.length:stars.length;
  this.remaining=mode==='mail'?90:mode==='dash'?75:mode==='stunt'?60:0;
  this.target=null;this.time=0;
  this.mesh.visible=mode==='dash';
  if(mode==='mail'){this.post.start(pilot);this.target=this.post.target}
  if(mode==='stunt')pilot.setAt([-980,-1940,99],.49);
  if(mode==='dash'){
   this.hits.fill(1000);this.respawn=launch;
   pilot.setAt(launch,yawTo(launch,stars[0]));
   this.nearest(launch);
  }
 }
 nearest(pos){
  let best=Infinity,id=-1;
  for(let i=0;i<this.total;i++){
   if(this.hits[i]<1000)continue;
   const q=stars[i];
   const sq=(pos[0]-q[0])**2+(pos[1]-q[1])**2+(pos[2]-q[2])**2;
   if(sq<best){best=sq;id=i}
  }
  this.closest=id;this.target=stars[id]??null;
  this.mesh.material.uniforms.closest.value=id;
  this.mesh.material.uniforms.clock.value=this.time;
  return best;
 }
 step(dt,pilot,event,send=false,gust=0){
  if(this.done)return '';
  const trick=event==='trick'?pilot.lastTrick:null;
  if(!this.mode)return trick?names[trick]:'';
  this.time+=dt;
  const crash=event==='crash';
  this.remaining=Math.max(0,this.remaining-dt-(crash?3:0));
  let message='';
  if(this.mode==='mail'){
   message=this.post.step(dt,pilot,crash,send,gust);
   this.score=this.post.score;this.target=this.post.target;
  }else if(this.mode==='stunt'){
   this.chain=crash?0:Math.max(0,this.chain-dt);
   if(!this.chain)this.combo=1;
   if(trick){
    this.combo=this.chain&&trick!==this.previous?Math.min(5,this.combo+1):1;
    this.chain=5;this.previous=trick;
    const low=pilot.trickHeight<=50;
    const bonus=(trick==='loop'?160:100)*this.combo*(low?2:1);
    this.score+=bonus;
    message=names[trick]+(low?' · Low pass':'')+'  +'+bonus;
   }
  }else if(crash){
   this.nearest(this.respawn);
   pilot.setAt(this.respawn,yawTo(this.respawn,this.target));
  }else if(this.nearest(pilot.pos)<=radius*radius){
   this.hits[this.closest]=this.time;
   this.respawn=this.target;
   this.score++;pilot.energy=1;
   this.nearest(pilot.pos);
   message='Star '+this.score+' / '+this.total+'  ·  Boost restored';
  }
  if(this.remaining<1e-7)this.remaining=0;
  if(!this.remaining||(this.mode!=='stunt'&&this.score===this.total)){
   this.done=true;pilot.done=true;
   this.won=this.mode==='stunt'?this.score>=this.goal:this.score===this.total;
   this.mesh.visible=false;
  }
  return message;
 }
}
