import {Vector3} from 'three';
import {cameraArm,clamp} from './world.js';

// Use the same swept near-plane probes as the chase camera. Even at the
// widest zoom the lens stays inside the normal streaming safety margin.
export class PhotoCamera{
 constructor(){
  this.eye=new Vector3();this.forward=new Vector3();this.right=new Vector3();
 }
 reset(pilot){
  this.yaw=pilot.yaw;this.pitch=clamp(pilot.pitch*.62-.25,-1.4,.55);
  this.fov=53;this.show=true;
 }
 orbit(x,y){
  this.yaw+=x;this.pitch=clamp(this.pitch+y,-1.49,1.34);
 }
 zoom(delta){this.fov=clamp(this.fov+delta,22,82)}
 place(camera,pilot,atlas){
  const sn=Math.sin(this.yaw),cs=Math.cos(this.yaw),cp=Math.cos(this.pitch);
  const forward=this.forward.set(sn*cp,cs*cp,Math.sin(this.pitch));
  const p=this.eye.fromArray(pilot.pos),distance=16;
  camera.position.copy(p).addScaledVector(forward,-distance);
  const arm=cameraArm(atlas,pilot.pos,camera.position.toArray(),this.right.set(cs,-sn,0).toArray(),1,0);
  camera.position.lerp(p,1-arm);
  camera.near=.18;camera.fov=this.fov;camera.up.set(0,0,1);
  camera.lookAt(p.copy(camera.position).add(forward));camera.updateProjectionMatrix();
  return this.show&&arm*distance>3.7;
 }
}

export function photoControls(camera,canvas,isOpen,redraw,save){
 const el=id=>document.getElementById(id);
 let drag=null;
 function refresh(){
  el('showPlane').setAttribute('aria-pressed',String(camera.show));
  el('showPlane').textContent=camera.show?'Hide plane':'Show plane';
  el('lens').textContent=camera.fov+'°';
  redraw();
 }
 const zoom=d=>{camera.zoom(d);refresh()};
 el('wide').onclick=()=>zoom(5);
 el('tele').onclick=()=>zoom(-5);
 el('showPlane').onclick=()=>{camera.show=!camera.show;refresh()};
 el('savePhoto').onclick=save;
 canvas.addEventListener('pointerdown',e=>{
  if(!isOpen()||drag||e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};
 });
 canvas.addEventListener('pointermove',e=>{
  if(!isOpen()||drag?.id!==e.pointerId)return;
  const sensitivity=.005*camera.fov/53;
  camera.orbit((drag.x-e.clientX)*sensitivity,(e.clientY-drag.y)*sensitivity);
  drag.x=e.clientX;drag.y=e.clientY;redraw();
 });
 canvas.addEventListener('lostpointercapture',()=>drag=null);
 canvas.addEventListener('wheel',e=>{
  if(!isOpen()||e.ctrlKey)return;
  e.preventDefault();zoom(Math.sign(e.deltaY)*3);
 },{passive:false});
 return {
  refresh,
  key(code){
   switch(code){
    case 'ArrowRight':camera.orbit(.075,0);break;
    case 'ArrowLeft':camera.orbit(-.075,0);break;
    case 'ArrowUp':camera.orbit(0,.055);break;
    case 'ArrowDown':camera.orbit(0,-.055);break;
    case 'Equal':case 'NumpadAdd':camera.zoom(-3);break;
    case 'Minus':case 'NumpadSubtract':camera.zoom(3);break;
    default:return false;
   }
   refresh();return true;
  }
 };
}

export function saveFrame(canvas,onError){
 // Read immediately after drawing. No persistent drawing buffer is needed.
 try{
  canvas.toBlob(blob=>{
   if(!blob){onError();return}
   const link=document.createElement('a'),url=URL.createObjectURL(blob);
   link.download='Paperplane-TO.png';link.href=url;link.click();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
  },'image/png');
 }catch{onError()}
}
