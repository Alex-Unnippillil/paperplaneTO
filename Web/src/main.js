import * as T from 'three';
import {Atlas,Glider,yawTo,distance,cameraArm,ease} from './world.js';
import {download,fetchMap} from './download.js';
import {Weather,modes,precipitation} from './weather.js';
import {harbor} from './harbor.js';
import {settings} from './layers.js';
import {trees} from './trees.js';
import {StreamingCity,horizon} from './stream.js';
import {environment,landmarks,airplane,course} from './visuals.js';

const $=id=>document.getElementById(id), V=T.Vector3;
const on=(id,fn)=>$(id).addEventListener('click',fn);
const status=s=>{$('status').textContent=s};
const waitFrame=()=>new Promise(r=>requestAnimationFrame(r));
const timeStr=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')+'.'+String(Math.floor(s*100)%100).padStart(2,'0');
function decode(raw){
 const s=atob(raw),a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a;
}
async function localAssets(){
 if(PACK)return PACK.map((bytes,i)=>{const data=decode(bytes);PACK[i]=null;return data});
 status('Load the Toronto map');
 $('problem').textContent='Select the Content/City folder from the project. Files stay on your device.';$('choose').hidden=false;
 return new Promise((resolve)=>{
  $('pick').onchange=async event=>{
   const input=[...event.target.files],files=FILES.map(name=>input.find(f=>f.name===name));
   if(files.some(f=>!f)){$('problem').textContent='Choose the folder with the city .bin and .jpg files.';return}
   $('choose').hidden=true;$('problem').textContent='';
   resolve(await Promise.all(files.map(async f=>new Uint8Array(await f.arrayBuffer()))));
  };
 });
}
async function texture(d,software=false,limit=8192){
 const mip=d[0]===82&&d[1]===73&&d[2]===70&&d[3]===70;
 const blob=new Blob([d],{type:mip?'image/webp':'image/jpeg'});
 // The three source orthophotos are landscape, all at least 6400 px wide.
 // Ask the decoder for the final width before allocating any GPU textures.
 let t;
 if((mip||limit<=4096)&&typeof createImageBitmap==='function'){
  try{
   const image=await createImageBitmap(blob,{...(!mip&&{resizeWidth:limit,resizeQuality:'high'}),imageOrientation:'flipY'});
   t=new T.Texture(image);t.flipY=false;t.needsUpdate=true;
  }catch{} // Fall through for engines without bitmap resampling.
 }
 if(!t){
  const url=URL.createObjectURL(blob);
  try{t=await new T.TextureLoader().loadAsync(url)}finally{URL.revokeObjectURL(url)}
 }
 if(t.image.width>limit||t.image.height>limit){
  const ratio=limit/Math.max(t.image.width,t.image.height),canvas=document.createElement('canvas');
  canvas.width=Math.round(t.image.width*ratio);canvas.height=Math.round(t.image.height*ratio);
  const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
  ctx.drawImage(t.image,0,0,canvas.width,canvas.height);t.image=canvas;
 }
 t.colorSpace=T.SRGBColorSpace;t.anisotropy=software?2:8;return t;
}
async function boot(){
 let network=0,cells=0,lastProgress=-1;
 const show=(n,label)=>{
  const pct=Math.floor(n);
  if(pct<=lastProgress)return;
  lastProgress=pct;$('percent').textContent=pct+'%';$('meter').value=pct;status(label);
 };
 const progress=()=>show(network*61+cells*.24,network<1?'Loading the Toronto map':'Building the skyline');
 await waitFrame();
 const renderer=new T.WebGLRenderer({canvas:$('flight'),alpha:false,antialias:true,powerPreference:'high-performance'});
 const gl=renderer.getContext(),dbg=gl.getExtension('WEBGL_debug_renderer_info');
 const software=Boolean(dbg&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)));
 const pilot=new Glider(WORLD),scene=new T.Scene();
 const cam=new T.PerspectiveCamera(60,innerWidth/innerHeight,.6,38000);cam.up.set(0,0,1);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.10;
 const maxDimension=Math.min(renderer.capabilities.maxTextureSize,software?3072:matchMedia('(pointer:coarse)').matches?4096:8192);
 const env=environment(scene,renderer,WORLD,null,null,null);
 let landscape;
 async function prepare(grid,stable){
  landscape=await horizon(new Atlas(stable,grid,WORLD,true),scene,env.material,pc=>{cells=pc;progress()},WORKER,grid);
 }
 const hosted=!PACK&&location.protocol!=='file:';
 const bundle=hosted?await fetchMap(FILES,SITE,x=>{network=x;progress()},prepare):await localAssets();
 if(!hosted){network=1;progress();await prepare(bundle[3],bundle[8])}
 const data=new Uint8Array(bundle[0].length+bundle[1].length+bundle[2].length);
 for(let i=0,offset=0;i<3;i++){data.set(bundle[i],offset);offset+=bundle[i].length;bundle[i]=null}
 const grid=bundle[3],atlas=new Atlas(data,grid,WORLD);
 atlas.setLandmarks(landmarks(bundle[6],scene));
 atlas.prewarm(WORLD.start);
 const slots=['aerial','regional','detailed'],photos=[4,5,7];
 for(const [i,slot] of slots.entries()){
  show(86+i*2,'Laying down aerial imagery');
  const photo=await texture(bundle[photos[i]],software,maxDimension);
  env.uniforms[slot].value=photo;renderer.initTexture(photo);
 }
 show(92,'Planting the canopy');await waitFrame();
 const canopy=bundle[9];
 bundle.length=0;
 const climate=new Weather(),rain=precipitation(scene,env.uniforms);
 const forest=trees(canopy,atlas,scene,env.uniforms);
 show(95,'Preparing the harbour');await waitFrame();
 const reflections=harbor(scene,renderer,env.uniforms);
 const streets=new StreamingCity(atlas,scene,env.material,grid,WORKER),plane=airplane(),rings=course(WORLD,scene);
 let arm=1,treeX=Infinity,treeY=Infinity;
 const updateRange=()=>{
  const [x,y]=pilot.pos;
  if(Math.hypot(x-treeX,y-treeY)<65)return;
  landscape(x,y);forest(x,y,high,cam.position);treeX=x;treeY=y;
 };
 const keys=new Set();let state='ready',last=0,now=0,day=0,hud=true,counter=false,toastLeft=0,camYaw=pilot.yaw,camPitch=0,frames=0,ft=0;
 let high=!software&&matchMedia('(pointer:fine)').matches;
 const mobile=matchMedia('(pointer:coarse)').matches;
 // A failed optional upgrade leaves the base layer playable. Only one
 // decoded replacement and one temporary shader sampler are needed.
 const upgrades=hosted&&SITE?[0,2,1]:[];
 let updating=false,blending=-1;
 async function refine(){
  if(!high||updating||blending>=0||!upgrades.length||lost||document.hidden||streets.busy)return;
  updating=true;
  const i=upgrades.shift(),name=FILES[photos[i]];
  try{
   const bytes=await download(name,SITE[name],undefined,true);
   if(!high||lost){upgrades.unshift(i);return}
   const next=await texture(bytes,software,maxDimension);
   if(lost){next.dispose();upgrades.unshift(i);return}
   renderer.initTexture(next);
   env.uniforms.nextPhoto.value=next;env.uniforms.photoSlot.value=i+1;
   env.uniforms.photoMix.value=0;blending=i;
  }catch(e){console.warn('Keeping the base aerial layer for '+name,e.message)}
  finally{updating=false}
 }
 function blend(dt){
  if(blending<0)return;
  const u=env.uniforms;
  u.photoMix.value=Math.min(1,u.photoMix.value+dt*1.15);
  if(u.photoMix.value<1)return;
  const slot=u[slots[blending]],previous=slot.value;
  slot.value=u.nextPhoto.value;u.photoSlot.value=0;u.nextPhoto.value=null;
  previous.dispose();previous.image.close?.();blending=-1;
 }
 const offsets=[new V(),new V()],trails=offsets.map(()=>{
   const line=new T.Line(new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(36*3),3)),new T.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.35,depthWrite:false}));line.frustumCulled=false;scene.add(line);return line;
 });
 scene.add(plane);
 function resize(){
  reflections.invalidate();
  cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(high?1.6:1,devicePixelRatio,(high?3840:software?960:1620)/Math.max(innerWidth,innerHeight)));
  renderer.setSize(innerWidth,innerHeight,false);
 }
 addEventListener('resize',resize);resize();
 function quality(){
  const cfg=settings(high);env.transition.set(cfg.end,cfg.fade);
  treeX=Infinity;updateRange();renderer.shadowMap.enabled=high;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;streets.quality=high;streets.mat.needsUpdate=true;
  $('quality').textContent=high?'High':'Performance';resize();streets.refresh(pilot.pos[0],pilot.pos[1],true,pilot.yaw,pilot.speed);
 }
 function lighting(){
  renderer.shadowMap.needsUpdate=true;reflections.invalidate();day=(day+1)%3;env.setTime(day);
  $('light').textContent=['Late sun','Daylight','Dusk'][day];
 }
 function weather(){
  climate.set((climate.mode+1)%modes.length,state!=='play');
  $('conditions').textContent=modes[climate.mode];reflections.invalidate();
  if(state==='play')flash('Weather · '+modes[climate.mode]);
 }
 function flash(str){$('toast').textContent=str;$('toast').hidden=false;toastLeft=1.45}
 function snap(){
  atlas.prewarm(pilot.pos);arm=1;treeX=Infinity;updateRange();renderer.shadowMap.needsUpdate=true;
  camYaw=pilot.yaw;camPitch=pilot.pitch;
  for(const l of trails)l.userData.empty=true;
  reflections.invalidate();streets.refresh(pilot.pos[0],pilot.pos[1],true,pilot.yaw,pilot.speed);streets.process(true);
 }
 function setState(s){
  state=s;keys.clear();const play=s==='play';
  document.body.classList.toggle('live',play);
  for(const id of ['menu','controls','tools'])$(id).hidden=play;
  $('hud').hidden=!play||!hud;$('pause').hidden=!play;$('touch').hidden=!play||!mobile;
  $('toast').hidden=true;$('topinfo').textContent='TORONTO  /  CANADA';
  const finish=s==='finish',pause=s==='pause';
  if(play)return;
  $('tag').textContent=pause?'FLIGHT PAUSED':finish?'ROUTE COMPLETE':'01   /   THE WATERFRONT';
  $('title').innerHTML=pause?'Take five.':finish?'Touchdown.':'Toronto<br><em>by air.</em>';
  $('intro').innerHTML=pause?(pilot.free?'Free flight':'Gate '+(pilot.index+1)+' of '+rings.length)+' · '+timeStr(pilot.elapsed)+'<br>Resume or start over.':finish?timeStr(pilot.elapsed)+' · '+pilot.crashes+' collisions<br>All '+rings.length+' gates cleared.':'Thread the skyline through '+rings.length+' gates,<br>or take the long way home.';
  $('go').innerHTML=(pause?'Resume':finish?'Fly again':'Fly the course')+' <span class="north"></span>';$('free').textContent=pause?'Main menu':'Free flight';
  try{let best=Number(localStorage.getItem('pto-v1'));if(finish&&(!best||pilot.elapsed<best)){best=pilot.elapsed;localStorage.setItem('pto-v1',String(best))}
   $('record').textContent=best?'PERSONAL BEST   '+timeStr(best):'';
  }catch{}
 }
 function start(free=false,area=0){pilot.reset(free,area);snap();setState('play');if(free)flash(WORLD.areas[area]);last=performance.now()}
 function menu(){pilot.reset();snap();setState('ready')}
 function resume(){setState('play');last=performance.now()}
 function pause(){if(state==='play')setState('pause');else if(state==='pause')resume()}
 function play(){if(state==='pause')resume();else start(false)}
 function modal(help){$('guide').hidden=!help;$('legal').hidden=help;$('modal').showModal()}
 on('credits',()=>modal(false));on('help',()=>modal(true));on('close',()=>$('modal').close());
 on('go',play);on('free',()=>state==='pause'?menu():start(true));on('pause',pause);
 on('light',lighting);on('weather',weather);on('quality',()=>{high=!high;quality()});
 WORLD.areas.forEach((label,i)=>{let b=document.createElement('button');b.textContent=(i+1)+'   '+label;
  b.onclick=()=>{$('modal').close();start(true,i)};$('areas').appendChild(b)});
 window.addEventListener('blur',()=>{if(state==='play')pause();keys.clear()});
 window.addEventListener('keydown',e=>{
  const k=e.code;if($('modal').open||e.altKey||e.metaKey||e.ctrlKey)return;
  if(['Space','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k))e.preventDefault();
  if(e.repeat)return;
  if(k==='KeyP'||k==='Escape')pause();
  else if(k==='KeyM')menu();
  else if(k==='KeyR')start(pilot.free,pilot.zone);
  else if(k==='KeyF')start(state==='ready'||!pilot.free);
  else if(/^Digit[1-9]$/.test(k))start(true,+k[5]-1);
  else if(k==='KeyH'){hud=!hud;$('hud').hidden=state!=='play'||!hud}
  else if(k==='KeyV'){counter=!counter;$('perf').hidden=!counter}
  else if(k==='KeyT')lighting();
  else if(k==='KeyY')weather();
  else if(k==='KeyQ'){high=!high;quality()}
  else if(state!=='play'&&['Enter','Space','KeyW','ArrowUp'].includes(k))play();
  keys.add(k);
 });
 addEventListener('keyup',e=>keys.delete(e.code));
 document.querySelectorAll('[data-key]').forEach(b=>{
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key)};
  b.onlostpointercapture=b.onpointercancel=b.onpointerup=()=>keys.delete(b.dataset.key);
 });
 const has=(a,b)=>Number(keys.has(a)||keys.has(b));
 function control(dt){
  const t=has('KeyD','ArrowRight')-has('KeyA','ArrowLeft'),l=has('KeyW','ArrowUp')-has('KeyS','ArrowDown');
  while(dt>1e-6){
   const d=Math.min(1/90,dt);dt-=d;
   const event=pilot.update(d,t,l,keys.has('Space'),atlas);
   if(event==='finish'){setState('finish');break}
   if(event==='crash'){snap();flash(pilot.free?'Back in the air':'Recovered   +3 s');break}
   if(event==='gate')flash('Gate '+pilot.index+'   /   Boost restored');
  }
 }
 function displays(){
  const p=pilot.pos,g=WORLD.gates[pilot.index],heading=(360+Math.round(pilot.yaw*180/Math.PI)%360)%360;
  $('speed').textContent=Math.round(pilot.speed*Math.cos(pilot.pitch)*3.6);
  $('alt').textContent=Math.round(p[2]-atlas.alt(...p));
  $('compass').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(heading/45)%8]+'  '+String(heading).padStart(3,'0')+'°';
  $('timer').textContent=timeStr(pilot.elapsed);
  $('boost').querySelector('b').style.width=pilot.energy*100+'%';
  $('direction').hidden=pilot.free||!g;
  $('topinfo').textContent=pilot.free?'FREE FLIGHT':('GATE '+(pilot.index+1)+' / '+rings.length);
  if(!pilot.free&&g){
   const d=distance(p,g),dz=g[2]-p[2];
   $('distance').textContent=Math.round(d)+' m   '+(Math.abs(dz)<22?'':(dz>0?'CLIMB ':'DIVE ')+Math.round(Math.abs(dz))+' m');
   $('arrow').style.transform='rotate('+(yawTo(p,g)-pilot.yaw)+'rad)';
  }
 }
 function draw(dt){
  blend(dt);
  const pos=new V(...pilot.pos),menu=state==='ready';
  plane.position.copy(pos);plane.rotation.set(pilot.pitch,pilot.bank,-pilot.yaw,'ZXY');
  plane.visible=!menu||innerWidth>560;plane.updateMatrixWorld();
  camYaw=ease(camYaw,pilot.yaw,7,dt);camPitch=ease(camPitch,pilot.pitch,6,dt);
  const yaw=menu?.245+Math.sin(now*.085)*.07:camYaw;
  const pitch=menu?-.145:camPitch*.77-.128;
  const forward=new V(Math.sin(yaw)*Math.cos(pitch),Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch));
  const right=new V(Math.cos(yaw),-Math.sin(yaw),0);
  const up=right.clone().cross(forward).normalize();
  const dist=menu?13.6:11.6+pilot.speed*.032;
  cam.position.copy(pos).addScaledVector(forward,-dist).addScaledVector(up,menu?1.7:2.06);
  if(menu)cam.position.addScaledVector(right,-4.1);
  else{
   arm=cameraArm(atlas,pilot.pos,cam.position.toArray(),right.toArray(),arm,dt);
   cam.position.lerp(pos,1-arm);
   plane.visible=arm*dist>3.6;
  }
  cam.near=arm>.54?.9:.18;
  cam.up.copy(up);cam.lookAt(cam.position.clone().add(forward));cam.rotateZ(-pilot.bank*.12);
  cam.fov=ease(cam.fov,(menu?50:59)+(pilot.powered?9:0),4.5,dt);cam.updateProjectionMatrix();
  if(menu){plane.rotation.set(-.014,-.23,-.40,'ZXY');plane.position.z+=.32*Math.sin(now*1.25)}
  env.update(cam.position,climate.elapsed,climate);
  rain(climate,pilot,high,state==='play');
  trails.forEach((line,i)=>{
   line.visible=state==='play'&&plane.visible;const p=offsets[i].set(i===0?-2.57:2.57,-2.1,.36).applyMatrix4(plane.matrixWorld);
   const a=line.geometry.attributes.position;
   if(line.userData.empty){for(let k=0;k<a.count;k++)a.setXYZ(k,p.x,p.y,p.z);line.userData.empty=false}
   a.array.copyWithin(3,0);a.setXYZ(0,p.x,p.y,p.z);a.needsUpdate=true;
   line.material.opacity=pilot.powered?.68:.14;
  });
  rings.forEach(({ring,mat,tick},i)=>{
   ring.visible=!menu&&!pilot.free&&i>=pilot.index&&i<pilot.index+3;
   if(ring.visible)mat.opacity=tick.opacity=i===pilot.index?1:i===pilot.index+1?.38:.14;
  });
  updateRange();streets.refresh(pos.x,pos.y,false,pilot.yaw,pilot.speed);
  const pending=streets.busy;streets.process(false,dt);env.transition.x=streets.visibleRadius;
  if(pending&&!streets.busy)renderer.shadowMap.needsUpdate=true;
  reflections.draw(cam,high,climate.elapsed);
  renderer.render(scene,cam);
 }
 function frame(ms){
  if(lost){last=ms;requestAnimationFrame(frame);return}
  const dt=Math.min(.10,Math.max(0,(ms-last)*.001));last=ms;
  if(state==='play'||state==='ready'){now+=dt;climate.step(dt,state==='play')}
  if(state==='play'){control(dt);if(state==='play')displays()}
  if((toastLeft-=dt)<=0)$('toast').hidden=true;
  frames++;if(ms-ft>600){$('perf').textContent=Math.round(frames*1000/(ms-ft))+' FPS';frames=0;ft=ms}
  if(!document.hidden){
   if(state==='play'||(state==='ready'&&!software)||streets.busy||blending>=0||renderOnce){draw(dt);renderOnce=false}
   if(upgrades.length&&!updating&&blending<0&&high)refine();
  }
  requestAnimationFrame(frame);
 }
 let renderOnce=true,lost=false;
 renderer.domElement.addEventListener('webglcontextlost',e=>{
  e.preventDefault();lost=true;if(state==='play')pause();
  status('Graphics interrupted · restoring Toronto');$('loader').hidden=false;
 });
 renderer.domElement.addEventListener('webglcontextrestored',()=>{
  lost=false;$('loader').hidden=true;quality();renderOnce=true;
 });
 quality();menu();show(98,'Warming up the flight camera');await waitFrame();
 draw(0);show(100,'Ready for takeoff');await waitFrame();
 $('loader').hidden=true;last=performance.now();
 $('perf').hidden=true;
 window.addEventListener('resize',()=>renderOnce=true);
 document.addEventListener('click',()=>renderOnce=true);
 window.addEventListener('keydown',()=>renderOnce=true);
 if(location.hash==='#test')window.pto={pilot,atlas,renderer,streets,cam,draw,snap,control,climate,reflections,env,remaining:()=>upgrades.length+Number(updating||blending>=0),mode:()=>state};
 requestAnimationFrame(frame);
}
on('retry',()=>location.reload());
boot().catch(e=>{
 console.error(e);$('loader').hidden=false;status('Could not open Paperplane TO');
 $('problem').textContent=e.message;$('retry').hidden=false;
 $('meter').hidden=$('percent').hidden=true;
});
