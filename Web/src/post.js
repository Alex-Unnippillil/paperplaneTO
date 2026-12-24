import {clamp,yawTo} from './world.js';
import {ferryPosition} from './ferries.js';

export const destinations=['Hanlan’s Point','Centre Island','Ward’s Island'];
export const catchRadius=32;
const takeoff=[-110,-1190,57];

// Predict where the outgoing paper glider will cross deck height. The
// steering cue leads a moving ferry over the entire approach, including
// the last seconds when the letter is on its own.
export class MailRun {
 start(pilot){
  this.score=0;this.time=0;this.sent=null;this.impact=null;
  this.held=false;this.queued=0;
  this.launch(pilot);
 }
 launch(pilot){
  const here=ferryPosition(this.score,this.time);
  const origin=this.score?[here[0]-290,here[1]-60,63]:takeoff;
  const t=Math.hypot(here[0]-origin[0],here[1]-origin[1])/42;
  pilot.setAt(origin,yawTo(origin,ferryPosition(this.score,this.time+t)));
  this.sent=null;this.queued=0;
  this.aim(pilot,0);
 }
 aim(pilot,gust){
  const [x,y,z]=pilot.pos,ship=this.score;
  const deck=this.deck=ferryPosition(ship,this.time);
  const speed=pilot.groundSpeed,dx=deck[0]-x,dy=deck[1]-y;
  this.distance=Math.hypot(dx,dy);
  const glide=clamp(.65+(z-deck[2])/32,.8,3.2);
  const lead=clamp(this.distance/Math.max(18,speed),glide,22);
  const [tx,ty]=ferryPosition(ship,this.time+lead);
  this.target=[tx,ty,48];
  // A short initial push takes the envelope clear of the wing. Air
  // resistance reduces its inherited speed. Wind follows the rain field.
  const carry=(speed+23)*(1-Math.exp(-.17*glide))/.17;
  const wind=gust*7*glide;
  this.landing=[x+Math.sin(pilot.yaw)*carry+.88*wind,y+Math.cos(pilot.yaw)*carry-.47*wind,deck[2]];
  const end=ferryPosition(ship,this.time+glide);
  this.offset=Math.hypot(end[0]-this.landing[0],end[1]-this.landing[1]);
  this.inRange=z>=18&&z<=110;
  this.ready=!pilot.move&&this.inRange&&this.offset<=catchRadius;
  this.glide=glide;this.end=end;
 }
 hint(pilot){
  if(this.sent)return 'Letter in flight';
  if(pilot.move)return 'Finish the stunt';
  if(!this.inRange)return pilot.pos[2]<18?'Climb above 18 m':'Descend below 110 m';
  if(this.ready)return 'Send now';
  const angle=yawTo(pilot.pos,this.target)-pilot.yaw;
  const turn=Math.atan2(Math.sin(angle),Math.cos(angle));
  if(Math.abs(turn)>.14)return turn>0?'Bank right':'Bank left';
  if(this.distance+catchRadius<Math.hypot(this.landing[0]-pilot.pos[0],this.landing[1]-pilot.pos[1]))return 'Circle back';
  return this.held?'Ready to send':'Hold to send';
 }
 step(dt,pilot,crash,pressed,gust){
  this.time+=dt;
  if(crash){this.launch(pilot);return ''}
  this.held=pressed;
  this.queued=pressed?.4:Math.max(0,this.queued-dt);
  if(this.sent){
   const {start,duration,end}=this.sent;
   this.deck=ferryPosition(this.score,this.time);
   this.distance=Math.hypot(this.deck[0]-pilot.pos[0],this.deck[1]-pilot.pos[1]);
   if(this.time+1e-7<start+duration)return '';
   this.impact={at:this.time,point:end};
   this.sent=null;
   const name=destinations[this.score++];
   pilot.energy=1;
   if(this.score===destinations.length)this.target=null;
   else this.aim(pilot,gust);
   return 'Delivered to '+name+'  ·  Boost restored';
  }
  this.aim(pilot,gust);
  if(this.ready&&this.queued>0){
   this.sent={start:this.time,duration:this.glide,from:[...pilot.pos],landing:this.landing,end:this.end};
   this.queued=0;this.ready=false;
  }
  return '';
 }
}

// A gentle steering correction guides the glider to the middle of the
// receiving deck once the player gets inside the capture circle.
export function letterPoint(letter,phase,out){
 const {from,landing,end}=letter;
 const t=clamp(phase,0,1),s=t*t*(3-2*t);
 for(let i=0;i<2;i++)out[i]=from[i]+t*(landing[i]-from[i])+s*(end[i]-landing[i]);
 out[2]=from[2]+t*(end[2]-from[2])+4*t*(1-t)*7;
 return out;
}
