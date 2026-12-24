import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {PhotoCamera} from './src/photo.js';
const view=new PhotoCamera(),cam=new PerspectiveCamera(59,1.7,.6,38000);
const pilot={pos:[45,482,70],pitch:0,yaw:.23};
const clear={collision:()=>false},wall={collision:([x,y])=>y<475};
view.reset(pilot);const initial=JSON.stringify(pilot);
for(let i=0;i<145;i++){
 view.orbit(.11,.09*Math.cos(i*.04));
 view.zoom(1);
 assert(view.place(cam,pilot,clear));
 assert(cam.matrixWorld.elements.every(Number.isFinite));
 const focus=cam.position.clone().set(...pilot.pos);
 assert(Math.abs(cam.position.distanceTo(focus)-16)<1e-5);
 assert(cam.getWorldDirection(focus.clone()).dot(focus.sub(cam.position).normalize())>.999);
 assert(cam.fov<=82&&cam.fov>=22);
}
view.reset(pilot);view.zoom(-90);assert.equal(view.fov,22);
assert(view.place(cam,pilot,wall));assert(cam.position.y>475);
view.show=false;assert(!view.place(cam,pilot,clear));
view.reset(pilot);assert(view.show);
assert.equal(JSON.stringify(pilot),initial);
console.log('Orbit, pitch limits, zoom, wall clearance and photo reset passed.');
