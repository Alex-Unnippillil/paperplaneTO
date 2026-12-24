import assert from 'node:assert/strict';
import * as T from 'three';
import {forecast,Weather,precipitation} from './src/weather.js';
import {lakeZ,mirrorCamera} from './src/harbor.js';
import {environment} from './src/visuals.js';

const weather=new Weather();
for(let i=0;i<120;i++)weather.step(1/60,false);
assert.equal(weather.cycle,0);
for(const [sec,mode] of [[0,1],[20,1],[50,2],[85,3],[105,4],[125,3],[148,2],[170,1],[180,1]])
 assert.deepEqual(forecast(0,sec),forecast(mode,0));

let peak=0;
for(let i=0;i<21600;i++){
 const previous=weather.rain;
 weather.step(1/60,true);
 assert(Math.abs(weather.rain-previous)<.002);
 for(const value of [weather.mist,weather.rain,weather.gust,weather.wet])assert(value>=0&&value<=1);
 peak=Math.max(weather.rain,peak);
}
assert(peak>.99&&weather.rain<.0001);
weather.set(4);
assert(weather.rain<.001);
for(let i=0;i<100;i++)weather.step(.1,true);
assert(weather.rain>.99&&weather.wet>.99);
weather.set(1);
for(let i=0;i<50;i++)weather.step(.1,true);
assert(weather.rain<.005&&weather.wet>.6);
for(let i=0;i<750;i++)weather.step(.1,true);
assert(weather.wet<.001);

// The projection of a point using the reflected camera must match the
// projection of the ray's intersection with the water in mirror texture UVs.
const main=new T.PerspectiveCamera(60,16/9,.6,38000),mirror=new T.PerspectiveCamera();
const vp=new T.Matrix4();
main.up.set(0,0,1);
for(const bank of [-.4,0,.3])for(const height of [4,73,350]){
 main.position.set(-490,-980,height);main.lookAt(0,0,0);main.rotateZ(bank);
 mirrorCamera(main,mirror,vp);
 assert(Math.abs(mirror.position.z+height-2*lakeZ)<1e-9);
 for(const roof of [new T.Vector3(0,0,552),new T.Vector3(-250,-400,110),new T.Vector3(32,450,1)]){
  const contact=mirror.position.clone().lerp(roof,(lakeZ-mirror.position.z)/(roof.z-mirror.position.z));
  const uv=contact.applyMatrix4(vp),projected=roof.project(mirror);
  assert(Math.hypot(uv.x-projected.x,uv.y-projected.y)<1e-9);
 }
}
const scene=new T.Scene();
const env=environment(scene,{shadowMap:{}},{detail:[],ortho:[],regional:[]},null,null,null);
const drops=precipitation(scene,env.uniforms);
const draw=mode=>{
 weather.set(mode,true);env.update(main.position,0,weather);
 drops(weather,{speed:88,yaw:0,pitch:0},true,true);
 assert.equal(scene.children.at(-1).visible,mode>=3);
 return scene.fog.density;
};
const clear=draw(1);
assert(draw(2)>clear*3);
assert(draw(3)>clear*2);
assert(draw(4)>clear*4);
console.log('Forecast, drying, precipitation, haze and 27 planar projection checks passed.');
