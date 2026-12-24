import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {Scene} from 'three';
import {Atlas,Glider,clamp,yawTo} from './src/world.js';
import {Challenges} from './src/challenges.js';
import {ferryPosition} from './src/ferries.js';
import {letterPoint,catchRadius} from './src/post.js';

const load=f=>read('../Content/City/'+f);
const route=JSON.parse(load('Route.json'));
const atlas=new Atlas(Buffer.concat([0,1,2].map(i=>load('Toronto.'+i+'.bin'))),load('Terrain.bin'),route);
const pilot=new Glider(route),games=new Challenges(new Scene());
const post=games.post,dt=1/90;
function restart(){
 pilot.reset(true);games.start('mail',pilot);
 assert.equal(games.total,3);assert.equal(games.remaining,90);
 assert(!games.mesh.visible);assert(!post.sent);assert.equal(post.score,0);
}
function tick(turn=0,lift=0,send=false,gust=0){
 const event=pilot.update(dt,turn,lift,false,atlas);
 games.step(dt,pilot,event,send,gust);
 return event;
}
for(const wind of [0,.55,1]){
 restart();
 let sent=0,count=0;
 // Real flight, first delivery with no control input except holding E.
 while(!games.done){
  const angle=yawTo(pilot.pos,games.target)-pilot.yaw;
  const turn=clamp(Math.atan2(Math.sin(angle),Math.cos(angle))*2.7,-1,1);
  const lift=clamp((.026+.043*Math.abs(pilot.bank)+(46-pilot.pos[2])*.02)/.74,-1,1);
  const previous=post.sent;
  assert.notEqual(tick(games.score?turn:0,games.score?lift:0,true,wind),'crash');
  if(!previous&&post.sent){
   const l=post.sent;
   assert(post.offset<=catchRadius);
   assert.deepEqual(letterPoint(l,0,[]),l.from);
   assert.deepEqual(l.end,ferryPosition(sent,l.start+l.duration));
   const final=letterPoint(l,1,[]);
   for(let i=0;i<3;i++)assert(Math.abs(final[i]-l.end[i])<1e-6);
   for(let i=0;i<20;i++)assert(!atlas.collision(letterPoint(l,i/20,[])));
   sent++;
  }
  if(count!==games.score){
   assert.equal(++count,games.score);
   assert.equal(pilot.energy,1);assert(post.impact);
  }
 }
 assert.equal(sent,3);assert.equal(games.score,3);assert(games.won&&pilot.done);
 assert.equal(games.target,null);assert(pilot.elapsed<55);
 console.log('Island Mail, wind',wind,'completed in',pilot.elapsed.toFixed(2),'seconds.');
}
restart();
for(let i=0;i<90*12;i++)tick();
assert.equal(post.score,0);assert(!post.sent);
pilot.pos=[0,0,55];assert.equal(tick(),'crash');
assert(!atlas.collision(pilot.pos));assert(Math.abs(75-dt-games.remaining)<.001);
restart();
for(let i=0;i<1200&&!post.sent;i++)tick(0,0,true);
assert(post.sent);
pilot.pos=[0,0,55];assert.equal(tick(),'crash');assert(!post.sent);
assert.equal(games.score,0);
restart();
for(let i=0;i<90*90;i++)games.step(dt,pilot);
assert(games.done&&!games.won);assert.equal(games.remaining,0);
restart();games.start(null);assert(!games.target);
