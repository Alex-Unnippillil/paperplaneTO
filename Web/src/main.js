import * as T from 'three';
import {Atlas,Glider,addStreetPass,yawTo,distance,cameraArm,ease} from './world.js';
import {download,fetchMap} from './download.js';
import {Weather,modes,precipitation} from './weather.js';
import {harbor} from './harbor.js';
import {settings} from './layers.js';
import {trees} from './trees.js';
import {StreamingCity,horizon} from './stream.js';
import {environment,landmarks,airplane,course} from './visuals.js';

import {architecturalDetails} from './architecture.js';
import {traffic} from './traffic.js';
import {airport} from './airport.js';
import {ferries} from './ferries.js';
import {destinations} from './post.js';
import {PhotoCamera,photoControls,saveFrame} from './photo.js';
import {mailVisuals} from './post-visuals.js';
import {Challenges} from './challenges.js';

import {towerData} from './structure-data.js';
import {Survey} from './survey.js';
import {StreetIndex,StreetCaption} from './street-names.js';
import {furniture} from './furniture.js';
import {rail} from './rail.js';

WORLD.towerData=towerData;
const financial=addStreetPass(WORLD);
const billy=WORLD.spawns.length;
WORLD.spawns.push([-1328,-1719,37]);WORLD.areas.push('Billy Bishop');
const localDetail=new Map();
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
   for(const f of input)if(/^(Survey|Close)[0-9]+\.webp$/.test(f.name))localDetail.set(f.name,f);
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
   const image=await createImageBitmap(blob,{...((!mip||limit<=2112)&&{resizeWidth:limit,resizeQuality:'high'}),imageOrientation:'flipY'});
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
  ctx.drawImage(t.image,0,0,canvas.width,canvas.height);t.image.close?.();t.image=canvas;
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
 const photo=new PhotoCamera();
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
 architecturalDetails(scene,env.uniforms);
 atlas.prewarm(WORLD.start);
 const slots=['aerial','regional','detailed'],photos=[4,5,7];
 for(const [i,slot] of slots.entries()){
  show(86+i*2,'Laying down aerial imagery');
  const photo=await texture(bundle[photos[i]],software,maxDimension);
  env.uniforms[slot].value=photo;renderer.initTexture(photo);
 }
 show(92,'Planting the canopy');await waitFrame();
 const canopy=bundle[9],streetIndex=new StreetIndex(bundle[10]);
 const caption=new StreetCaption(streetIndex);
 bundle.length=0;
 const climate=new Weather(),rain=precipitation(scene,env.uniforms);
 const forest=trees(canopy,atlas,scene,env.uniforms);
 show(95,'Preparing the harbour');await waitFrame();
 const vessels=ferries(atlas,scene,env.uniforms);
 const reflections=harbor(scene,renderer,env.uniforms);
 const streets=new StreamingCity(atlas,scene,env.material,grid,WORKER),plane=airplane(),rings=course(WORLD,scene);
 const games=new Challenges(scene),drive=traffic(atlas,scene,env.uniforms);
 const furnishings=furniture(atlas,scene,env.uniforms,streetIndex),trains=rail(atlas,scene,env.uniforms);
 const airfield=airport(atlas,scene,env.uniforms),mail=mailVisuals(scene);
 let runwayStart=0,mailPitch=0;
 const panel=async(name,size)=>{
  const bytes=hosted?await download(SITE?name:'Detail/'+name,SITE?.[name],undefined,true):
   new Uint8Array(await localDetail.get(name).arrayBuffer());
  return texture(bytes,software,Math.min(size,maxDimension));
 };
 const survey=new Survey(WORLD,env.uniforms,
  (hosted||localDetail.size)&&!navigator.connection?.saveData?panel:null,t=>renderer.initTexture(t));
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let nose=false;
 let arm=1,treeX=Infinity,treeY=Infinity,horizonRange=0;
 const updateRange=()=>{
  const [x,y]=pilot.pos;
  // Exp2 fog leaves less than 1/512 contrast beyond this radius. Round
  // outwards so small forecast changes do not constantly rescan the map.
  const reach=Math.max(3650,Math.ceil(2.51/env.uniforms.visibility.value/250)*250+100);
  const moved=Math.hypot(x-treeX,y-treeY)>=65;
  if(moved||horizonRange!==reach){landscape(x,y,reach);horizonRange=reach}
  if(moved){forest(x,y,high,cam.position);treeX=x;treeY=y}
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
  $('quality').querySelector('span').textContent=high?'High':'Performance';resize();streets.refresh(pilot.pos[0],pilot.pos[1],true,pilot.yaw,pilot.speed);
 }
 function lighting(){
  renderer.shadowMap.needsUpdate=true;reflections.invalidate();day=(day+1)%3;env.setTime(day);
  $('light').querySelector('span').textContent=['Late sun','Daylight','Dusk'][day];
 }
 function weather(){
  climate.set((climate.mode+1)%modes.length,state!=='play');
  $('conditions').textContent=modes[climate.mode];reflections.invalidate();
  if(state==='play')flash('Weather · '+modes[climate.mode]);
 }
 function flash(str){$('toast').textContent=str;$('toast').hidden=false;toastLeft=1.45}
 function snap(){
  caption.reset();
  atlas.prewarm(pilot.pos);arm=1;treeX=Infinity;updateRange();renderer.shadowMap.needsUpdate=true;
  camYaw=pilot.yaw;camPitch=pilot.pitch;
  for(const l of trails)l.userData.empty=true;
  reflections.invalidate();streets.refresh(pilot.pos[0],pilot.pos[1],true,pilot.yaw,pilot.speed);streets.process(true);
 }
 const renderText=(node,value)=>{
  const text=String(value);
  if(node.textContent!==text)node.textContent=text;
 };
 const modeName=()=>games.mode==='mail'?'Island mail':games.mode==='stunt'?'Skyline stunts':games.mode==='dash'?'Harbour dash':pilot.free?'Free flight':'Waterfront run';
 function bestRecord(finish){
  const kind=games.mode;
  const key=kind?'pto-'+kind:'pto-v1';
  const points=kind==='stunt',value=points?games.score:pilot.elapsed;
  try{
   let best=Number(localStorage.getItem(key));
   if(finish&&value>0&&(!kind||points||games.won)&&(!best||(points?value>best:value<best))){
    localStorage.setItem(key,String(value));best=value;
   }
   return best?'BEST   '+(points?best+' PTS':timeStr(best)):'';
  }catch{return ''}
 }
 function setState(s){
  state=s;keys.clear();const play=s==='play',ready=s==='ready',finish=s==='finish',pause=s==='pause';
  document.body.classList.toggle('live',play);
  document.body.classList.toggle('photography',s==='photo');
  $('studio').hidden=s!=='photo';$('photo').hidden=!pause;
  for(const id of ['menu','tools'])$(id).hidden=play||s==='photo';
  $('send').hidden=!play||games.mode!=='mail';
  document.body.classList.toggle('delivery',play&&games.mode==='mail');
  $('hud').hidden=!play||!hud;$('pause').hidden=!play;$('touch').hidden=!play||!mobile;
  $('toast').hidden=true;$('topinfo').textContent='';
  if(play){displays();return}
  if(s==='photo')return;
  $('title').hidden=!ready;
  for(const id of ['intro','tag','result'])$(id).hidden=ready;
  $('mail').hidden=$('stunt').hidden=$('dash').hidden=!ready;
  $('tag').textContent=pause?'FLIGHT PAUSED':modeName().toUpperCase();
  $('result').textContent=pause?'Paused':games.mode?(games.won?'Cleared!':'Time’s up'):'Touchdown';
  const progress=games.mode==='mail'?games.score+' / '+games.total+' deliveries':
   games.mode==='stunt'?games.score+' / '+games.goal+' points':
   games.mode==='dash'?games.score+' / '+games.total+' stars':pilot.free?WORLD.areas[pilot.zone]:
   finish?'14 gates cleared':'Gate '+(pilot.index+1)+' of '+rings.length;
  if(finish&&games.mode==='mail'&&games.won)$('result').textContent=pilot.elapsed<=50?'Gold delivery':pilot.elapsed<=65?'Silver delivery':'Bronze delivery';
  $('intro').textContent=pause?modeName()+' · '+progress:progress+' · '+timeStr(pilot.elapsed)+' · '+pilot.crashes+(pilot.crashes===1?' crash':' crashes');
  $('go').querySelector('span').textContent=pause?'Resume':finish?'Fly again':'Waterfront run';
  $('free').querySelector('span').textContent=ready?'Free flight':'Main menu';
  $('free').querySelector('kbd').textContent=ready?'F':'M';
  $('record').textContent=pause?'':bestRecord(finish);
 }
 function start(free=false,area=0,mode=null){
  keyboardNavigation=false;
  pilot.reset(free||!!mode,area);games.start(mode,pilot);
  if(free&&area===billy){
   pilot.setAt(WORLD.spawns[billy],1.22526);pilot.pitch=-.07;runwayStart=now;
  }
  mailPitch=0;snap();setState('play');
  if(mode==='mail')flash(mobile?'Hold Send as you line up with each ferry':'Hold E as you line up with each ferry');
  else if(mode==='dash')flash('12 stars in 75 seconds · Follow the arrow');
  else if(mode==='stunt')flash(mobile?'Alternate rolls and loops · 4,000 points':'Alternate Z, X and C · 4,000 points in 60 s');
  else if(free)flash(area===financial&&!streets.lowPassReady?'Preparing the Financial District':WORLD.areas[area]);
  last=performance.now();
 }
 function resetMode(){start(pilot.free,pilot.zone,games.mode)}
 function menu(){pilot.reset();games.start(null);snap();setState('ready')}
 function resume(){setState('play');last=performance.now()}
 function pause(){if(state==='play')setState('pause');else if(state==='pause')resume()}
 function play(){if(state==='pause')resume();else if(state==='finish')resetMode();else start(false)}
 const photoUI=photoControls(photo,renderer.domElement,()=>state==='photo',()=>{
  reflections.invalidate();renderOnce=true;
 },()=>{
  if(state!=='photo'||lost)return;
  reflections.invalidate();draw(0);
  saveFrame(renderer.domElement,()=>flash('Photo could not be saved'));
 });
 let previousFov=60;
 function openPhoto(){
  if(state!=='pause'&&state!=='play')return;
  previousFov=cam.fov;photo.reset(pilot);
  setState('photo');photoUI.refresh();
 }
 function exitPhoto(){
  if(state!=='photo')return;
  cam.fov=previousFov;cam.updateProjectionMatrix();reflections.invalidate();resume();
 }
 on('photo',openPhoto);on('returnFlight',exitPhoto);
 function maneuver(k){
  const move=({KeyZ:'left',KeyX:'right',KeyC:'loop'})[k];
  if(state==='play'&&move&&!pilot.move&&!pilot.trick(move))flash(pilot.energy<.2?'Recharge one boost segment':'Descend to start a stunt');
 }
 function modal(help){$('guide').hidden=!help;$('legal').hidden=help;$('modal').showModal()}
 on('credits',()=>modal(false));on('help',()=>modal(true));on('close',()=>$('modal').close());
 on('go',play);on('free',()=>state==='ready'?start(true):menu());
 on('mail',()=>start(true,0,'mail'));
 on('stunt',()=>start(true,0,'stunt'));on('dash',()=>start(true,0,'dash'));on('pause',pause);
 on('light',lighting);on('weather',weather);on('quality',()=>{high=!high;quality()});
 WORLD.areas.forEach((label,i)=>{let b=document.createElement('button');b.textContent=(i===financial?0:i===billy?'L':i+1)+'   '+label;
  b.onclick=()=>{$('modal').close();start(true,i)};$('areas').appendChild(b)});
 window.addEventListener('blur',()=>{if(state==='play')pause();keys.clear()});
 let keyboardNavigation=false;
 window.addEventListener('pointerdown',()=>keyboardNavigation=false);
 window.addEventListener('keydown',e=>{
  if(e.code==='Tab')keyboardNavigation=true;
  const k=e.code;if(!$('loader').hidden||$('modal').open||e.altKey||e.metaKey||e.ctrlKey)return;
  if(state==='photo'){
   if(['KeyO','KeyP','Escape'].includes(k)){if(!e.repeat)exitPhoto();e.preventDefault()}
   else if(photoUI.key(k))e.preventDefault();
   return;
  }
  if(e.target instanceof HTMLButtonElement&&keyboardNavigation&&
     (k==='Enter'||k==='Space')&&state!=='play')return;
  if(['Space','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k))e.preventDefault();
  if(e.repeat)return;
  if(k==='KeyO'){openPhoto();return}
  if(k==='KeyP'||k==='Escape')pause();
  else if(k==='KeyM')menu();
  else if(k==='KeyR')resetMode();
  else if(k==='KeyI')start(true,0,'mail');
  else if(k==='KeyL')start(true,billy);
  else if(k==='KeyG')start(true,0,'stunt');
  else if(k==='KeyB')start(true,0,'dash');
  else if(k==='KeyN'&&state==='play'){nose=!nose;arm=1;reflections.invalidate();flash(nose?'Nose view':'Chase view')}
  else if(k==='KeyF')start(state==='ready'||!pilot.free||!!games.mode);
  else if(k==='Digit0')start(true,financial);
  else if(/^Digit[1-9]$/.test(k))start(true,+k[5]-1);
  else if(k==='KeyH'){hud=!hud;$('hud').hidden=state!=='play'||!hud}
  else if(k==='KeyV'){counter=!counter;$('perf').hidden=!counter}
  else if(k==='KeyT')lighting();
  else if(k==='KeyY')weather();
  else if(k==='KeyQ'){high=!high;quality()}
  else if(state!=='play'&&['Enter','Space','KeyW','ArrowUp'].includes(k))play();
  maneuver(k);keys.add(k);
  if(k==='KeyE'&&state==='play'&&games.mode==='mail')games.post.queued=.4;
 });
 addEventListener('keyup',e=>keys.delete(e.code));
 document.querySelectorAll('[data-key]').forEach(b=>{
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);
   if(b.dataset.key==='KeyE')games.post.queued=.4;
   maneuver(b.dataset.key);keys.add(b.dataset.key)
  };
  b.onlostpointercapture=b.onpointercancel=b.onpointerup=()=>keys.delete(b.dataset.key);
 });
 const has=(a,b)=>Number(keys.has(a)||keys.has(b));
 function control(dt){
  const t=has('KeyD','ArrowRight')-has('KeyA','ArrowLeft'),l=has('KeyW','ArrowUp')-has('KeyS','ArrowDown');
  while(dt>1e-6){
   const d=Math.min(1/90,dt);dt-=d;
   const event=pilot.update(d,t,l,keys.has('Space'),atlas,keys.has('ShiftLeft')||keys.has('ShiftRight'));
   const message=games.step(d,pilot,event,keys.has('KeyE'),climate.gust);
   if(message)flash(message);
   if(event==='finish'||games.done){setState('finish');break}
   if(event==='crash'){snap();flash(pilot.free&&!games.mode?'Back in the air':'Recovered   +3 s');break}
   if(event==='gate')flash('Gate '+pilot.index+'   /   Boost restored');
  }
 }
 function displays(){
  const p=pilot.pos,g=games.mode?games.target:pilot.free?null:WORLD.gates[pilot.index];
  const heading=(360+Math.round(pilot.yaw*180/Math.PI)%360)%360;
  renderText($('speed'),Math.round(pilot.groundSpeed*3.6));
  const agl=p[2]-atlas.alt(p[0],p[1]);
  renderText($('alt'),Math.round(agl));
  const street=caption.update(p[0],p[1],agl,pilot.yaw);
  const captionBox=$('street');
  if(captionBox.hidden===!!street)captionBox.hidden=!street;
  if(street)renderText($('streetName'),street.name);
  document.body.classList.toggle('streetVisible',!!street&&hud);
  renderText($('compass'),['N','NE','E','SE','S','SW','W','NW'][Math.round(heading/45)%8]+'  '+String(heading).padStart(3,'0')+'°');
  renderText($('timer'),timeStr(games.mode?games.remaining:pilot.elapsed));
  $('timer').classList.toggle('short',!!games.mode&&games.remaining<=10);
  $('boost').querySelector('b').style.width=pilot.energy*100+'%';
  renderText($('boost').querySelector('small'),pilot.braking?'AIRBRAKE':pilot.powered?'BOOSTING':'BOOST');
  $('boost').classList.toggle('braking',pilot.braking);
  $('direction').hidden=!g;
  $('challenge').hidden=!games.mode;
  if(games.mode==='mail'){
   const post=games.post;
   renderText($('challenge'),destinations[games.score]+'  ·  '+(games.score+1)+' / '+games.total);
   renderText($('sendHint'),post.hint(pilot));
   $('send').classList.toggle('onTarget',post.ready||!!post.sent);
   $('send').classList.toggle('holding',post.held&&!post.sent);
  }else if(games.mode)renderText($('challenge'),games.mode==='stunt'?
   games.score+' / '+games.goal+' PTS  ·  '+games.combo+'×':games.score+' / '+games.total+' STARS');
  renderText($('topinfo'),pilot.free?modeName().toUpperCase():('GATE '+(pilot.index+1)+' / '+rings.length));
  if(g){
   const d=distance(p,g),dz=g[2]-p[2];
   const cue=games.mode==='mail'?'':Math.abs(dz)<(games.mode?10:22)?'':(dz>0?'CLIMB ':'DIVE ')+Math.round(Math.abs(dz))+' m';
   renderText($('distance'),Math.round(games.mode==='mail'?games.post.distance:d)+' m'+(cue?'   '+cue:''));
   $('arrow').style.transform='rotate('+(yawTo(p,g)-pilot.yaw)+'rad)';
  }
 }
 function draw(dt){
  blend(dt);
  const pos=new V(...pilot.pos),menu=state==='ready';
  const portrait=innerWidth<660&&innerWidth<innerHeight;
  const scenic=menu&&!reduced?now:0;
  plane.position.copy(pos);plane.rotation.set(pilot.pitch+pilot.flip,pilot.bank+pilot.roll,-pilot.yaw,'ZXY');
  plane.visible=true;plane.updateMatrixWorld();
  camYaw=ease(camYaw,pilot.yaw,7,dt);camPitch=ease(camPitch,pilot.pitch,6,dt);
  const yaw=menu?(portrait?.35:.31)+Math.sin(scenic*.115)*.033:camYaw;
  // Pitch the chase camera gently toward the recipient on approach.
  // Leave the flight model, nose camera and reduced-motion view unchanged.
  const courier=games.mode==='mail'&&!reduced&&!nose&&!games.done;
  const dip=courier?Math.max(0,Math.min(1,(250-games.post.distance)/180)):0;
  mailPitch=ease(mailPitch,dip,3.4,dt);
  const pitch=menu?(portrait?-.18:-.123):camPitch*.77-(nose?.05:.128)-mailPitch*.33;
  const forward=new V(Math.sin(yaw)*Math.cos(pitch),Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch));
  const right=new V(Math.cos(yaw),-Math.sin(yaw),0);
  const up=right.clone().cross(forward).normalize();
  const dist=menu?(portrait?15.5/cam.aspect:10.3):11.6+pilot.speed*.032+mailPitch*6;
  cam.position.copy(pos).addScaledVector(forward,-dist).addScaledVector(up,menu?1.7:2.06);
  if(menu){
   const offset=Math.min(5.1,dist*cam.aspect*(portrait?.12:.21));
   cam.position.addScaledVector(right,-offset);
   if(portrait)cam.position.addScaledVector(up,-1.7-dist*.055);
  }else if(nose){
   arm=1;cam.position.copy(pos);plane.visible=false;
  }
  else{
   // Offset the plane to the right during a delivery so that the
   // envelope and passenger deck remain visible to its left.
   cam.position.addScaledVector(right,-mailPitch*Math.min(5.1,cam.aspect*5.2));
   arm=cameraArm(atlas,pilot.pos,cam.position.toArray(),right.toArray(),arm,dt);
   cam.position.lerp(pos,1-arm);
   plane.visible=arm*dist>3.6;
  }
  cam.near=nose&&!menu?.22:arm>.54?.9:.18;
  cam.up.copy(up);cam.lookAt(cam.position.clone().add(forward));cam.rotateZ(-pilot.bank*.12);
  // In nose view a roll turns the horizon with the wings. The default
  // chase view always keeps the horizon steady during aerobatics.
  if(nose&&!menu&&!reduced){
   cam.up.set(0,0,1).applyQuaternion(plane.quaternion);
   forward.set(0,1,0).applyQuaternion(plane.quaternion);
   cam.lookAt(cam.position.clone().add(forward));
  }
  cam.fov=menu?(portrait?63:50):ease(cam.fov,(nose?69:59)+(pilot.powered?9:pilot.braking?-4:0),4.5,dt);cam.updateProjectionMatrix();
  if(state==='photo'){
   plane.visible=photo.place(cam,pilot,atlas);
   // Rain, wave and vehicle clocks stay frozen. The reflected viewpoint
   // still changes with each drag and quality upgrade.
   reflections.invalidate();
  }
  if(menu){plane.rotation.set(.14,-.38+.065*Math.sin(scenic*.72),-yaw-.38,'ZXY');plane.position.z+=.16*Math.sin(scenic*1.25)}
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
   ring.visible=state!=='photo'&&!menu&&!pilot.free&&i>=pilot.index&&i<pilot.index+3;
   if(ring.visible)mat.opacity=tick.opacity=i===pilot.index?1:i===pilot.index+1?.38:.14;
  });
  updateRange();streets.refresh(pos.x,pos.y,false,pilot.yaw,pilot.speed);
  const pending=streets.busy;streets.process(false,dt);env.transition.x=streets.visibleRadius;
  if(pending&&!streets.busy)renderer.shadowMap.needsUpdate=true;
  drive(pilot.pos,now,high);
  furnishings(pilot.pos,now,high);
  trains(pilot.pos,now,high);
  vessels(pilot.pos,games.mode==='mail'?games.time:now,high);
  airfield(pilot.pos,pilot.zone===billy?now-runwayStart:now,high);
  mail(games,reduced,state==='photo');
  reflections.draw(cam,high,climate.elapsed);
  renderer.render(scene,cam);
 }
 function stepSurvey(dt,cold=false){
  const [x,y,z]=pilot.pos;
  const eye=cam.position;
  // A cold jump has no valid chase camera until the first frame.
  const height=cold||Math.hypot(x-eye.x,y-eye.y)>40?z-atlas.alt(x,y):eye.z-atlas.alt(eye.x,eye.y);
  return survey.step(pilot.pos,pilot.yaw,pilot.speed,dt,high,height);
 }
 function frame(ms){
  if(lost){last=ms;requestAnimationFrame(frame);return}
  const dt=Math.min(.10,Math.max(0,(ms-last)*.001));last=ms;
  // Keep the last complete frame during a cold street jump. Advance the
  // existing worker queue and tile fades without moving the glider over
  // empty ground. Warm launches and every other mode start immediately.
  if(state==='play'&&pilot.zone===financial&&pilot.elapsed===0&&!streets.lowPassReady){
   if(!document.hidden){
    streets.process(false,Math.max(dt,1/60));
    env.transition.x=streets.visibleRadius;
    stepSurvey(dt,true);
    if(streets.lowPassReady){
     renderer.shadowMap.needsUpdate=true;flash(WORLD.areas[financial]);
    }
   }
   requestAnimationFrame(frame);return;
  }
  if(state==='play'||state==='ready'){now+=dt;climate.step(dt,state==='play')}
  if(state==='play'){control(dt);if(state==='play')displays()}
  if((toastLeft-=dt)<=0)$('toast').hidden=true;
  frames++;if(ms-ft>600){$('perf').textContent=Math.round(frames*1000/(ms-ft))+' FPS';frames=0;ft=ms}
  if(!document.hidden){
   // Cap an idle, animated title at 30 Hz. Keep input, the active
   // flight and streaming responsive even on a high refresh monitor.
   const wasBusy=survey.busy;
   const updatingMap=stepSurvey(dt);
   if(software?wasBusy&&!survey.busy:updatingMap)renderOnce=true;
   const animate=state==='ready'&&!software&&!reduced&&ms-lastDraw>=32;
   // Software rasterizers can take seconds to draw a city frame. Fill
   // the resting menu's queue without drawing each partially built layer.
   if(software&&state!=='play'&&streets.busy&&!renderOnce&&blending<0){
    streets.process(false,dt);
    if(!streets.busy){renderer.shadowMap.needsUpdate=true;renderOnce=true}
   }
   if(state==='play'||animate||(!software&&streets.busy)||blending>=0||renderOnce){
    draw(dt);renderOnce=false;lastDraw=ms;
   }
   if(upgrades.length&&!updating&&blending<0&&high)refine();
  }
  requestAnimationFrame(frame);
 }
 let renderOnce=true,lost=false,lastDraw=0;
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
 if(location.hash==='#test')window.pto={caption,streetIndex,photo,airfield,vessels,survey,furnishings,trains,pilot,games,atlas,renderer,streets,cam,draw,snap,control,climate,reflections,env,remaining:()=>upgrades.length+Number(updating||blending>=0),mode:()=>state};
 requestAnimationFrame(frame);
}
on('retry',()=>location.reload());
boot().catch(e=>{
 console.error(e);$('loader').hidden=false;status('Could not open Paperplane TO');
 $('problem').textContent=e.message;$('retry').hidden=false;
 $('meter').hidden=$('percent').hidden=true;
});
