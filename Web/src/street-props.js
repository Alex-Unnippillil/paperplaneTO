import {Vector3} from 'three';

// Kerbside meshes share the furniture batch format. Build each type once.
// All dimensions are metres. +X points along the street and +Z is up.
export function kerbModel(kind,face,box){
 const iron=0x384049,rubber=0x1d2328,zinc=0xadb5b4;
 function tube(a,b,r,color,N=6,rEnd=r){
  const from=new Vector3(...a),to=new Vector3(...b);
  const axis=to.clone().sub(from).normalize();
  const u=new Vector3(0,0,1);
  if(Math.abs(axis.z)>.85)u.set(0,1,0);
  u.cross(axis).normalize();
  const v=new Vector3().crossVectors(axis,u);
  let prev,top;
  for(let i=0;i<=N;i++){
   const t=i*Math.PI*2/N;
   const d=u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v,Math.sin(t));
   const low=from.clone().addScaledVector(d,r).toArray();
   const high=to.clone().addScaledVector(d,rEnd).toArray();
   if(i)face(color,0,prev,low,high,top);
   prev=low;top=high;
  }
 }
 function ring(x,y,z,r,thick,color){
  // Chamfer both edges of the tyre and retain the opening at its centre.
  const rim=(angle,s)=>[x+(r+thick*Math.cos(s))*Math.cos(angle),y+thick*Math.sin(s),z+(r+thick*Math.cos(s))*Math.sin(angle)];
  for(let i=0;i<16;i++)for(let j=0;j<4;j++){
   const a=i*Math.PI/8,b=a+Math.PI/8,k=j*Math.PI/2,l=k+Math.PI/2;
   face(color,0,rim(a,k),rim(a,l),rim(b,l),rim(b,k));
  }
 }
 if(kind==='hydrants'){
  const yellow=0xfab722;
  const post=(z,h,r,c,e=r)=>tube([0,0,z],[0,0,z+h],r,c,10,e);
  post(-.24,.32,.21,iron);post(.08,.11,.196,yellow,.155);
  post(.19,.61,.155,yellow);post(.77,.06,.202,iron);
  post(.83,.043,.205,yellow);post(.873,.115,.184,yellow,.09);
  post(.988,.064,.067,zinc,.032);
  box(0,0,1.04,.065,.065,.016,iron);
  for(const s of [-1,1]){
   tube([0,0,.64],[s*.247,0,.64],.09,yellow,8);
   tube([s*.214,0,.64],[s*.269,0,.64],.104,0x287fb2,8,.072);
   box(.27*s,0,.605,.036,.074,.074,zinc);
  }
  tube([0,-.11,.427],[0,-.267,.427],.115,0x293b47,10,.088);
  box(0,-.27,.38,.09,.041,.096,zinc);
 }else if(kind==='cycles'){
  // City-style post and ring, locked commuter bicycle and pannier rack.
  tube([0,.15,-.24],[0,.15,.93],.042,iron);
  ring(0,.15,.604,.283,.035,zinc);
  const blue=0x138e9b;
  for(const x of [-.548,.548]){
   ring(x,0,.36,.324,.036,rubber);
   tube([x,-.075,.36],[x,.075,.36],.052,zinc);
   for(let j=0;j<4;j++){
    const a=.785398*j,u=.31*Math.cos(a),v=.31*Math.sin(a);
    tube([x+u,0,.36+v],[x-u,0,.36-v],.007,zinc,3);
   }
  }
  const rear=[-.548,0,.36],seat=[-.205,0,.845],crank=[-.047,0,.336],head=[.401,0,.819];
  for(const [a,b] of [[rear,seat],[rear,crank],[seat,crank],[seat,head],[crank,head],
   [[.548,0,.36],head],[head,[.353,0,1.052]]])tube(a,b,.028,blue);
  box(-.22,0,.846,.23,.175,.058,rubber);
  tube([.35,-.28,1.04],[.35,.28,1.04],.025,iron);
  tube([-.047,-.081,.336],[-.047,.058,.336],.092,iron,10);
  box(-.552,0,.739,.37,.247,.028,iron);
  box(-.722,0,.677,.035,.118,.068,0xd13b2c);
 }else{
  // Concrete tree bed with a timber rim and a pair of flowering shrubs.
  box(0,0,-.2,2.04,.62,.61,0x928980);
  box(0,0,.41,2.09,.67,.082,0xab7652);
  box(0,0,.49,1.95,.55,.024,0x3e3123);
  for(let i=0;i<24;i++){
   const a=i*2.39996,x=(i%8-3.5)*.232,y=.15*Math.sin(a),z=.64+.152*Math.sin(i*12.1);
   const p=[x,y,.5];
   const q=[x+.12*Math.cos(a),y+.13*Math.sin(a),z+.148];
   const c=[0x537b32,0x729843,0x456535,0x69914b][i%4];
   for(let j=0;j<3;j++){
    const u=Math.cos(j*1.047)*.145,v=Math.sin(j*1.047)*.145;
    face(c,0,p,[x+u,y+v,z],q,[x-u,y-v,z]);
   }
   if(i%3===0)box(q[0],q[1],q[2]-.037,.084,.079,.069,i%2?0xff7964:0xffdb70);
  }
 }
}
