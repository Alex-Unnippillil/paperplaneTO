import assert from 'node:assert/strict';
import {readFileSync as file} from 'node:fs';
import {Scene} from 'three';
import {Atlas,Glider,airframeHit,clamp,distance,yawTo} from './src/world.js';
import {Challenges} from './src/challenges.js';

const read=f=>file(new URL('../Content/City/'+f,import.meta.url));
const route=JSON.parse(read('Route.json'));
const map=new Atlas(Buffer.concat([0,1,2].map(i=>read('Toronto.'+i+'.bin'))),read('Terrain.bin'),route);
const pilot=new Glider(route),scene=new Scene(),games=new Challenges(scene);
function start(mode){
 pilot.reset(!!mode);
 games.start(mode,pilot);
}
const dt=1/90;
function step(turn=0,lift=0,boost=false,brake=false){
 const event=pilot.update(dt,turn,lift,boost,map,brake);
 games.step(dt,pilot,event);
 return event;
}

// Integrate real flight through the entire star route. No teleports,
// synthetic collections or assist from the aircraft's boost.
start('dash');
assert(games.mesh.visible);
let count=0;
while(!games.done){
 const target=games.target;
 assert(!map.collision(target));
 const heading=yawTo(pilot.pos,target)-pilot.yaw;
 const turn=clamp(Math.atan2(Math.sin(heading),Math.cos(heading))*2.4,-1,1);
 const climb=Math.asin(clamp((target[2]-pilot.pos[2])/distance(pilot.pos,target),-1,1));
 const lift=clamp((climb+.026+.043*Math.abs(pilot.bank))/.74,-1,1);
 assert.notEqual(step(turn,lift),'crash');
 if(count!==games.score){
  assert.equal(++count,games.score);
  assert.equal(pilot.energy,1);
 }
}
assert.equal(games.score,12);assert(games.won);assert.equal(games.target,null);
assert(games.remaining>10);
console.log('Harbour Dash clear in',pilot.elapsed.toFixed(2),'seconds');
start('dash');
const first=games.target;
pilot.pos=[...first];step();
const next=games.target;
assert.notEqual(first,next);
pilot.pos=[0,0,50];assert.equal(step(),'crash');
assert.deepEqual(pilot.pos,first);assert.equal(games.target,next);
assert(Math.abs(games.remaining-(72-2*dt))<.001);
step();assert.equal(games.score,1,'cannot collect a star twice');
start('dash');
assert.equal(games.target,first);assert.equal(games.score,0);
for(let i=0;i<75*90;i++)games.step(dt,pilot);
assert(games.done&&!games.won);assert(!games.mesh.visible);
assert.equal(games.remaining,0);

start('stunt');
const stunt=name=>{
 assert(pilot.trick(name));
 assert(!pilot.trick('left'),'no re-entry during a manoeuvre');
 let event;
 for(let i=0;!event&&i<260;i++)event=step();
 assert.equal(event,'trick');assert.equal(pilot.move,null);
 assert.equal(pilot.roll,0);assert.equal(pilot.flip,0);
};
stunt('left');assert.equal(games.score,100);
stunt('right');assert.equal(games.score,300);
stunt('loop');assert.equal(games.score,780);
stunt('left');stunt('right');assert.equal(games.combo,5);
stunt('left');assert.equal(games.combo,5);
stunt('left');assert.equal(games.combo,1);
for(let i=0;i<475;i++)step();
stunt('right');assert.equal(games.combo,1);
pilot.pos[2]=45;
const base=games.score;
stunt('left');assert.equal(games.score,base+400);
pilot.pos=[0,0,55];assert.equal(step(),'crash');assert.equal(games.combo,1);
start('stunt');
for(let i=0;i<12;i++)stunt(i%2?'right':'left');
assert(games.score>=games.goal);
while(!games.done)step(0,.04);
assert(games.won&&games.done);assert(!pilot.trick('loop'));
console.log('Skyline Stunts clear with',games.score,'points');
start('stunt');assert.equal(games.score,0);assert.equal(games.combo,1);
while(!games.done)step();
assert(!games.won);assert.equal(games.remaining,0);
start(null);assert(!games.done&&!games.target&&!games.mesh.visible);
assert.equal(scene.children.length,1,'one reusable mesh across restarts');

// Physical displacement and orientation both affect play. A low roll
// can clip a wing even when the centre of the plane is clear.
pilot.setAt([-50,-1250,85],0);
stunt('right');assert(pilot.pos[0]>-38);assert(pilot.pos[1]>-1200);
const mid=pilot.pos[0];stunt('left');assert(pilot.pos[0]<mid-12);
const before=pilot.pos[2];assert(pilot.trick('loop'));
for(let i=0;i<114;i++)step();
assert(pilot.pos[2]>before+28);assert(pilot.flip>3);
for(let i=0;i<116;i++)step();
assert(Math.abs(pilot.pos[2]-before)<1);
const ground={collision:([x,y,z])=>z<=0?'ground':''};
const f={pos:[0,0,2],bank:0,pitch:0,yaw:0,flip:0,roll:0};
assert(!airframeHit(f,ground));
f.roll=Math.PI/2;assert(airframeHit(f,ground));
f.roll=0;f.flip=Math.PI/2;assert(airframeHit(f,ground));
pilot.energy=.15;assert(!pilot.trick('right'));
pilot.energy=.8;pilot.pos[2]=1240;assert(!pilot.trick('loop'));
pilot.pos[2]=85;
for(let i=0;i<180;i++)step(0,0,true,true);
assert(pilot.speed<25&&!pilot.powered&&pilot.braking);
for(let i=0;i<90;i++)step(0,0,true);
assert(pilot.speed>50&&pilot.powered&&!pilot.braking);
console.log('Corkscrews, loop, airbrake, scoring, collision recovery and restarts passed.');
