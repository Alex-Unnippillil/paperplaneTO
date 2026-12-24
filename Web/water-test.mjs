// GPU regression test. Run with "node water-test.mjs [path-to-chromium]".
// Requires Playwright for this optional test. No map or network is needed.
import {buildSync} from 'esbuild';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
import assert from 'node:assert/strict';

const source=buildSync({stdin:{contents:`
import * as T from 'three';
import {environment} from './src/visuals.js';
import {Weather} from './src/weather.js';
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(416,234);
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
const gl=renderer.getContext(),buffer=new Uint8Array(416*234*4);
const scene=new T.Scene(),cam=new T.PerspectiveCamera(59,16/9,.9,38000);
cam.up.set(0,0,1);
const env=environment(scene,renderer,{detail:[],ortho:[],regional:[]},null,null,null);
const weather=new Weather();
weather.set(1,true);
let holes=0,frames=0;
// The old 140 km mesh dropped triangles on otherwise clear frames.
// Sweep close to the water, at typical flight altitude and at the ceiling.
for(const z of [1.2,8,70,290,1200])for(const yaw of [-.74,1.7]){
 const dx=Math.sin(yaw),dy=Math.cos(yaw),pitch=z>120?-.36:-.12;
 for(let i=0;i<16;i++){
  cam.position.set(-2400+1.3*i*dx,-3900+1.3*i*dy,z);
  cam.lookAt(cam.position.x+dx,cam.position.y+dy,z+Math.tan(pitch));cam.rotateZ(.1);
  env.update(cam.position,i/60,weather);renderer.render(scene,cam);
  gl.readPixels(0,0,416,234,gl.RGBA,gl.UNSIGNED_BYTE,buffer);
  if(gl.getError()||gl.isContextLost())throw Error('WebGL error');
  for(let k=0;k<buffer.length;k+=4)if(!(buffer[k]+buffer[k+1]+buffer[k+2]))holes++;
  frames++;
 }
}
document.body.textContent='water-test '+frames+' '+holes;
`,resolveDir:resolve('.')},bundle:true,write:false,format:'iife'}).outputFiles[0].text;
const browser=await chromium.launch({
 executablePath:process.argv[2]||process.env.CHROME_BIN,
 args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try{
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
 await page.addScriptTag({content:source});
 assert.deepEqual(errors,[]);
 assert.equal(await page.locator('body').innerText(),'water-test 160 0','Uncovered pixels or incomplete test');
 console.log('160 banked views across ten water paths. All pixels covered.');
}finally{await browser.close()}
