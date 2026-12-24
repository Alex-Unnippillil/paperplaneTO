import * as T from 'three';
import {lakeZ} from './harbor.js';

// Same flight-time forecast and presets as the native game.
export const modes=['Auto','Clear','Mist','Rain','Storm'];
const values=[null,[0,0,.14],[.88,0,.21],[.48,.53,.53],[.74,1,1]];
const keys=[[0,1],[20,1],[50,2],[85,3],[105,4],[125,3],[148,2],[170,1],[180,1]];
export function forecast(mode,time){
 if(mode)return values[mode];
 const phase=time%180;
 for(let i=1;i<keys.length;i++){
  const [end,to]=keys[i];if(phase>=end)continue;
  const [start,from]=keys[i-1],t=(phase-start)/(end-start);
  return values[from].map((a,j)=>a+(values[to][j]-a)*t*t*(3-2*t));
 }
}
const ease=(a,b,k,t)=>a+(b-a)*(1-Math.exp(-t*k));
export class Weather {
 constructor(){this.elapsed=this.cycle=this.drift=0;this.set(0,true)}
 set(mode,preview=false){
  this.mode=mode;this.cycle=0;
  if(preview){
   [this.mist,this.rain,this.wind]=forecast(mode,0);
   this.wet=Math.min(1,this.rain*1.55);
  }
 }
 get gust(){return this.wind*(.85+.1*Math.sin(.81*this.elapsed)+.05*Math.sin(2.12*this.elapsed))}
 step(dt,flying){
  this.elapsed+=dt;
  if(!this.mode&&flying)this.cycle=(this.cycle+dt)%180;
  const [mist,rain,wind]=forecast(this.mode,this.cycle);
  this.mist=ease(this.mist,mist,.78,dt);
  this.rain=ease(this.rain,rain,1.1,dt);
  this.wind=ease(this.wind,wind,.9,dt);
  const wet=Math.min(1,this.rain*1.55);
  this.wet=ease(this.wet,wet,wet>this.wet?.64:.095,dt);
  this.drift+=dt*(.6+7*this.gust);
 }
}

// A periodic volume in world space. Every streak has a different fall speed.
// Only the transparent outer shell wraps, even when the pilot turns sharply.
export function precipitation(scene,uniforms){
 const count=18500,seeds=new Float32Array(count*6),ends=new Float32Array(count*2);
 let seed=3231;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<count;i++){
  const point=[rand(),rand(),rand()];
  seeds.set(point,i*6);seeds.set(point,i*6+3);ends[2*i+1]=1;
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(seeds,3));
 g.setAttribute('tail',new T.BufferAttribute(ends,1));
 const drift={value:0},velocity={value:new T.Vector3()};
 const mat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,uniforms:{...uniforms,velocity,drift},
  vertexShader:`
  attribute float tail;
  uniform float clock,drift,wind,rain;
  uniform vec3 velocity;
  varying float opacity;
  void main(){
   float size=fract(79.14*position.x+position.y*111.9);
   float speed=7.+5.*fract(43.78*position.z);
   vec3 delta=vec3(.88*drift,-.47*drift,-speed*clock);
   vec3 p=mod(position*54.+delta-cameraPosition+27.,54.)-27.;
   float d=length(p);
   vec3 fall=vec3(vec2(.88,-.47)*(.6+7.*wind),-speed);
   p-=tail*(fall-velocity)*(.018+.012*size);
   opacity=(.25+.30*size)*(1.-tail*.94)*smoothstep(1.7,5.,d)*(1.-smoothstep(16.,25.,d))
    *smoothstep(0.,.2,rain)*smoothstep(0.,.15,rain+.15-fract(dot(position,vec3(91.,61.,37.))));
   opacity*=smoothstep(${lakeZ},.02,p.z+cameraPosition.z);
   gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
  }`,
  fragmentShader:`
  uniform float night;
  varying float opacity;
  void main(){
   gl_FragColor=vec4(mix(vec3(.79,.88,1.),vec3(.45,.54,.69),night),opacity);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`
 });
 const rain=new T.LineSegments(g,mat);rain.frustumCulled=false;rain.renderOrder=5;scene.add(rain);
 return (weather,pilot,high,flying)=>{
  rain.visible=weather.rain>.008;
  if(!rain.visible)return;
  drift.value=weather.drift;
  const v=flying?pilot.speed:0,flat=v*Math.cos(pilot.pitch);
  velocity.value.set(flat*Math.sin(pilot.yaw),flat*Math.cos(pilot.yaw),v*Math.sin(pilot.pitch));
  g.setDrawRange(0,(high?count:9000)*2);
 };
}
