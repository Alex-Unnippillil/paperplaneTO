import * as T from 'three';
import {lakeZ} from './harbor.js';

// Double-ended island ferries can reverse without swinging their bows
// through a quay. The game covers the open-water portions of the runs.
const deck=6.1;
function crossing(x,y,u,v,phase,speed=5.7){
 const span=Math.hypot(u-x,v-y),dx=(u-x)/span,dy=(v-y)/span;
 const ramp=14,dwell=18,ride=span/speed+ramp,leg=ride+dwell;
 const offset=ramp*.5+phase*span/speed;
 return {x,y,dx,dy,span,speed,ramp,ride,leg,offset};
}
const runs=[
 crossing(530,-680,94,-1490,.35),
 crossing(953,-1935,737,-598,.27),
 crossing(907,-497,1937,-1510,.60)
];
function sample(route,time,out){
 const {x,y,dx,dy,span,speed,ramp,ride,leg,offset}=route;
 const t=((time+offset)%(2*leg)+2*leg)%(2*leg),reverse=t>=leg,s=reverse?t-leg:t;
 const rem=Math.max(0,ride-s),velocity=Math.min(1,s/ramp,rem/ramp);
 const d=s<ramp?speed*s*s/(2*ramp):rem<ramp?span-speed*rem*rem/(2*ramp):speed*(s-ramp*.5);
 const travel=reverse?span-d:d;
 out[0]=x+dx*travel;out[1]=y+dy*travel;out[2]=deck;
 return reverse?-velocity:velocity;
}

// The moving objective and the rendered deck share the exact same clock.
export function ferryPosition(index,seconds){
 const out=[];
 sample(runs[index],seconds,out);
 return out;
}

// Smaller craft stay in their own open-water pockets away from the three
// ferry lanes. Angles are radians and velocities are metres per second.
const moorings=[
 [-325,-928,99,1.76,2.5],[63,-915,107,-.43,2.2],
 [600,-1380,122,-1.52,2.9],[658,-1739,89,.22,1.91],
 [1187,-1211,114,2.82,2.1],[1331,-1690,104,1.31,2.98],
 [1548,-703,165,2.15,3.55],[2092,-1010,111,-.35,2.32],
 [2139,-390,181,1.25,3.6]
];

// Local coordinates are starboard, bow and height above the waterline.
// Batch the entire vessel into one vertex-coloured geometry. Windows,
// navigation lamps and cabin interiors have their own material codes.
function vessel(small){
 const p=[],ink=[],effect=[],index=[],rgb=new T.Color();
 const white=0xedeadd,blue=0x244c61,rail=0xd9dedc,black=0x18242c,
       green=0x17604e,glass=0x294556,red=0xbc3524,wood=0xab7753;
 function face(color,material,...corners){
  const i=effect.length;
  rgb.setHex(color);
  for(const v of corners){
   p.push(...v);ink.push(rgb.r,rgb.g,rgb.b);effect.push(material);
  }
  index.push(i,i+1,i+2);
  if(corners.length===4)index.push(i,i+2,i+3);
 }
 function link(a,b,c,kind){
  for(let i=0;i<a.length;i++){
   const n=(i+1)%a.length;
   face(c,kind,a[i],a[n],b[n],b[i]);
  }
 }
 function box(x,y,z,w,d,h,c,kind=0,flare=0){
  const ring=(z,k)=>[[x-k*w,y-k*d,z],[x+k*w,y-k*d,z],[x+k*w,y+k*d,z],[x-k*w,y+k*d,z]];
  const a=ring(z,.5),b=ring(z+h,.5+flare);
  link(a,b,c,kind);
  face(c,kind,...b);face(c,kind,...a.reverse());
 }
 function tube(x,y,z,r,h,c,kind=0,n=10){
  const a=[],b=[];
  for(let i=0;i<n;i++){
   const angle=i*Math.PI*2/n,u=x+r*Math.cos(angle),v=y+r*Math.sin(angle);
   a.push([u,v,z]);b.push([u,v,z+h]);
  }
  link(a,b,c,kind);
  for(let i=1;i<n-1;i++)face(c,kind,b[0],b[i],b[i+1]);
 }
 function hull(stations,layers){
  let last;
  for(const [z,scale,c] of layers){
   const row=[];
   for(const s of [1,-1]){
    for(let j=0;j<stations.length;j++){
     const [y,x,rise]=stations[s===1?j:stations.length-j-1];
     row.push([s*x*scale,y*scale,z+rise]);
    }
   }
   if(last)link(last,row,c,0);
   last=row;
  }
  for(let i=0;i<stations.length-1;i++){
   const j=last.length-1-i;
   face(wood,0,last[i],last[i+1],last[j-1],last[j]);
  }
 }
 if(small){
  hull([[-5,1.33,.1],[-2,1.78,0],[.5,1.72,.04],[3,1,.24],[5.5,.11,.44]],
   [[-.48,.81,black],[.22,.93,blue],[.39,.96,green],[.98,1,white]]);
  box(0,0,1.05,2.48,4.87,.46,white,0,-.07);
  box(0,0,1.5,2.12,4.21,.4,glass,1,-.08);
  box(0,0,1.9,1.96,3.78,.09,rail);
  tube(0,.93,1.98,.085,12.44,rail);
  tube(0,.93,14.42,.117,.22,white,2);
  box(.61,-1.55,2.37,1.17,5.22,.1,blue);
  // Curved camber and alternating sewn panels pick up the low sun.
  for(const side of [-1,1]){
   const row=(t,u)=>{
    const bulge=Math.sin(Math.PI*u)*(side===1?.46:.76);
    return [(u*(side===1?.55:1.6)+bulge)*(1.-t),.93+side*(.12+u*(side===1?4.25:5.43)*(1.-t)),2.52+11.65*t-(side===1?.97:0)];
   };
   for(let i=0;i<8;i++)for(let j=0;j<4;j++){
    const t=i/8,v=(i+1)/8,l=j/4,r=(j+1)/4;
    const c=i===2&&side===-1?red:i===1&&side===-1?green:i%2?white:0xdadcd6;
    if(i===7)face(c,0,row(t,l),row(t,r),row(v,r));
    else face(c,0,row(t,l),row(t,r),row(v,r),row(v,l));
   }
  }
 }else{
  hull([[-20.7,3.3,.16],[-19,4.85,.07],[-14,6.05,0],[-6,6.25,0],
        [6,6.25,0],[14,6.05,0],[19,4.85,.07],[20.7,3.3,.16]],
   [[-.52,.9,black],[.25,.965,red],[1.36,1,green],[1.64,1.009,black],[2.12,1,white]]);
  const top=deck-lakeZ-.052;
  box(0,0,2.12,10.54,28.8,1.12,white);
  box(0,0,3.24,10.46,28.71,1.96,glass,1);
  box(0,0,5.2,10.54,28.8,.67,white);
  box(0,0,5.87,12.24,31.4,.45,white);
  box(0,0,6.32,12.27,31.4,top-6.32,green);
  for(const s of [-1,1]){
   for(let k=-6;k<=6;k++){
    const y=2.28*k;
    box(s*5.25,y,3.21,.1,.15,2.02,white);
    box(s*5.85,y,2.15,.14,.14,3.72,rail);
    box(s*5.91,y,top,.08,.08,1.04,rail);
   }
   for(let i=0;i<3;i++){
    box(s*5.92,0,top+.31+i*.35,.09,30.5,.076,i===2?wood:rail);
    box(s*5.91,0,2.51+i*.38,.08,28.8,.08,rail);
   }
   for(let k=-2;k<=2;k++){
    const y=4.37*k;
    box(s*4.71,y,top,.66,3.43,.39,wood);
    box(s*5.01,y,top+.39,.09,3.43,.48,wood);
   }
   for(let k=-1;k<=1;k++){
    // White quarter-bands on the safety rings.
    for(let j=0;j<16;j++){
     const q=(i,r)=>[s*6.02,k*9.12+Math.sin(i*Math.PI/8)*r,top+.59+Math.cos(i*Math.PI/8)*r];
     face(j%4?0xf45122:white,0,q(j,.245),q(j,.475),q(j+1,.475),q(j+1,.245));
    }
   }
   // Boarding ramps, guards, mooring posts and the two wheelhouses.
   box(0,s*18.21,2.25,6.6,4.7,.16,0x657272);
   for(let j=-4;j<=4;j++)box(j*.72,s*18.26,2.42,.06,4.49,.041,rail);
   for(const side of [-1,1]){
    tube(side*3.9,s*18.12,2.24,.24,.7,black);
    tube(side*3.9,s*18.12,2.94,.33,.11,black);
    box(side*4.42,s*15.94,2.2,.15,2.65,.89,green);
    box(side*2.93,s*12.62,top+2.04,.27,.48,.3,white,side<0?4:5);
    tube(side*2.41,s*10.35,top,.43,3.68,green);
    tube(side*2.41,s*10.35,top+3.68,.43,.44,white);
    tube(side*2.41,s*10.35,top+4.12,.48,.44,black);
   }
   box(0,s*13.14,top,5.38,4.05,1.22,white);
   box(0,s*13.14,top+1.22,5.34,4.02,1.52,glass,1,.032);
   box(0,s*13.14,top+2.74,6.03,4.68,.23,green);
   box(0,s*13.14,top+2.97,5.92,4.55,.12,white);
   for(let j=-2;j<=2;j++)box(j*1.34,s*15.205,top+1.2,.096,.17,1.55,white);
   for(const side of [-1,1]){
    for(let j=-1;j<=1;j++)box(side*2.754,s*13.14+j*1.69,top+1.2,.2,.11,1.55,white);
    // Slide doors between long saloon windows.
    for(const y of [s*12.54,s*3.42]){
     box(side*5.31,y,2.15,.1,1.64,3.47,green);
     for(const dz of [-.39,.39])box(side*5.38,y+dz,3.51,.05,.64,1.39,glass,1);
    }
   }
   if(s>0){
    // Stitched pennant hanging from the aft cross-tree.
    const corner=(i,d)=>[0,13.1+i*.365,top+5.9+d*(.44-.027*i)];
    for(let j=0;j<7;j++)face(j%3===1?white:red,6,corner(j,-1),corner(j+1,-1),corner(j+1,1),corner(j,1));
   }
   tube(0,s*13.1,top+3.09,.11,3.45,rail);
   box(0,s*13.1,top+5.2,3.24,.11,.11,rail);
   tube(0,s*13.1,top+6.54,.185,.28,white,2);
   for(const side of [-1,1]){
    box(side*1.56,s*13.1,top+5.3,.26,.24,.19,white,2);
    for(let j=0;j<3;j++)box(side*1.27*(j+1),s*14.4,3.22,.14,.12,2.04,white);
   }
  }
  // A central deck hatch outlined in brass.
  box(0,0,top+.003,4.3,6.7,.027,0xc8ab69);
  box(0,0,top+.03,4.01,6.41,.022,0x467c70);
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(ink,3));
 geo.setAttribute('signal',new T.Float32BufferAttribute(effect,1));
 geo.setIndex(index);geo.computeVertexNormals();geo.computeBoundingSphere();
 return geo;
}

function boatPaint(u,time,reach){
 const m=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{seaReach:reach,boatNight:u.night,seaSky:u.skyCol,seaClock:time});
  const varying='varying float vesselPart,cruise,elevation; varying vec3 onBoard;\n';
  shader.vertexShader=varying+'attribute float signal,surge; uniform float seaClock;\n'+shader.vertexShader
   .replace('#include <begin_vertex>',`
    #include <begin_vertex>
    onBoard=position;vesselPart=signal;cruise=surge;
    elevation=(instanceMatrix*vec4(position,1.)).z;
    if(signal>5.5)transformed.x+=.29*sin(position.y*3.6+seaClock*6.)*abs(position.y-13.1);
   `);
  shader.fragmentShader=varying+'uniform float seaReach,boatNight; uniform vec3 seaSky;\n'+shader.fragmentShader
   .replace('#include <opaque_fragment>',`
    if(elevation<${lakeZ})discard;
    float separation=length(vViewPosition);
    float cover=1.-smoothstep(.73*seaReach,seaReach-40.,separation);
    if(cover<1.&&cover<=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))))discard;
    float deckShade=1.-smoothstep(.4,2.5,abs(onBoard.z-4.9));
    float shield=1.-smoothstep(4.92,5.87,abs(onBoard.x));
    outgoingLight*=1.-deckShade*shield*.37;
    float plankWidth=fwidth(onBoard.x);
    float seam=abs(fract(onBoard.x*3.2)-.5);
    if(onBoard.z>2.&&onBoard.z<6.49&&vesselPart<.5){
     float joint=1.-smoothstep(.01,.027+plankWidth*2.,seam);
     outgoingLight*=1.-.31*joint*(1.-smoothstep(.04,.18,plankWidth));
    }
    if(vesselPart>.5&&vesselPart<1.5){
     float glare=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
     float strip=.5+.5*cos(onBoard.y*2.756);
     float louvre=1.-smoothstep(.04,.08,abs(onBoard.z-4.78));
     outgoingLight+=seaSky*(.033+glare*.45+.084*smoothstep(3.3,5.,onBoard.z));
     outgoingLight*=1.-.45*louvre;
     outgoingLight+=vec3(1.,.66,.29)*boatNight*(.18+.44*strip);
    }else if(vesselPart>1.5&&vesselPart<5.5){
     bool port=(vesselPart<4.5)==(cruise>=0.);
     vec3 lightColor=vesselPart<2.5?vec3(1.,.92,.68):port?vec3(1.,.025,.006):vec3(.014,1.,.29);
     outgoingLight=lightColor*(.95+2.4*boatNight);
    }
    #include <opaque_fragment>
   `);
 };
 return m;
}

// One transparent plane for each vessel spans the bow wave and the wake.
// Coordinates are normalized to half-beams. The prop wash dissipates as
// speed falls at either end of a run. All foam stays on the lake plane.
function wash(u,time,reach){
 const m=new T.ShaderMaterial({
  uniforms:{seaClock:time,night:u.night,visibility:u.visibility,seaReach:reach},
  transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`
   attribute float surge;
   varying vec2 local;
   varying float motion,rangeToEye;
   void main(){
    local=position.xy;motion=surge;
    vec4 eye=modelViewMatrix*instanceMatrix*vec4(position,1.);
    rangeToEye=length(eye.xyz);
    gl_Position=projectionMatrix*eye;
   }`,
  fragmentShader:`
   uniform float seaClock,night,visibility,seaReach;
   varying vec2 local;
   varying float motion,rangeToEye;
   float hash(vec2 p){
    vec3 h=fract(vec3(p.xyx)*.1031);h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
   }
   float foam(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
               mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
   }
   void main(){
    float fade=(1.-smoothstep(.47*seaReach,.72*seaReach,rangeToEye))*exp(-pow(rangeToEye*visibility,2.));
    vec2 q=vec2(abs(local.x),3.4-local.y);
    float shade=1.-smoothstep(.92,1.35,length(vec2(q.x,local.y*.30)));
    float trail=1.-smoothstep(7.,18.,q.y);
    float px=max(.02,.6*fwidth(q.x));
    vec2 st=vec2(local.x*5.,q.y*3.-seaClock*2.9);
    float noise=mix(foam(st),.5,smoothstep(.08,.47,px));
    float line=q.x-.58-.302*q.y+.27*(noise-.5);
    float bow=(1.-smoothstep(.035,.31+px,abs(line)))*smoothstep(0.,.66,q.y);
    float swirl=1.-smoothstep(.08,.92+max(.0,q.y-7.)*.17,q.x);
    float wash=swirl*smoothstep(6.42,6.89,q.y);
    float wave=sin(line*11.+.34*q.y+.7*seaClock+noise*2.8)*.5+.5;
    float ripple=wave*(1.-smoothstep(-.28,.08,line))*smoothstep(6.,8.,q.y);
    float light=motion*trail*(bow+.86*wash+.18*ripple)*(.28+.72*noise);
    vec3 color=mix(vec3(.007,.024,.036),vec3(.82,.98,1.),smoothstep(.02,.38,light));
    color*=1.-.77*night;
    gl_FragColor=vec4(color,fade*max(.43*shade,light));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const g=new T.PlaneGeometry(14,19);
 g.translate(0,-5.5,0);
 return [g,m];
}

function batch(scene,name,g,m,n){
 const mesh=new T.InstancedMesh(g,m,n);
 mesh.name=name;mesh.frustumCulled=false;
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
 g.setAttribute('surge',new T.InstancedBufferAttribute(new Float32Array(n),1).setUsage(T.DynamicDrawUsage));
 mesh.visible=false;mesh.count=0;scene.add(mesh);return mesh;
}

export function ferries(atlas,scene,u){
 const time={value:0},reach={value:3300};
 const paint=boatPaint(u,time,reach);
 const ships=batch(scene,'Island ferries',vessel(false),paint,runs.length);
 const yachts=batch(scene,'Harbour sailboats',vessel(true),paint,moorings.length);
 ships.userData.ferryReflection=yachts.userData.ferryReflection=true;
 const wakes=batch(scene,'Boat wakes',...wash(u,time,reach),runs.length+moorings.length);
 const groups=[ships,yachts,wakes],position=[],m=new T.Matrix4(),lean=new T.Matrix4();
 function place(batch,surge){
  const i=batch.count++;
  batch.setMatrixAt(i,m);
  batch.geometry.attributes.surge.setX(i,surge);
 }
 return ([e,n,h],seconds,high)=>{
  time.value=seconds;reach.value=high?3150:2350;
  for(const group of groups)group.count=0;
  const squared=(reach.value+60)**2;
  for(let i=0;i<runs.length;i++){
   const route=runs[i],speed=sample(route,seconds,position);
   const {dx,dy}=route,[x,y]=position;
   if((x-e)**2+(y-n)**2+h*h>squared)continue;
   m.set(dy,dx,0,x,-dx,dy,0,y,0,0,1,lakeZ,0,0,0,1);
   // Gentle roll about the centre keeps the deck target in register.
   const roll=.009*Math.sin(seconds*1.6+i*2.53);
   m.multiply(lean.makeRotationY(roll));
   m.setPosition(x-dy*Math.sin(roll)*(deck-lakeZ),y+dx*Math.sin(roll)*(deck-lakeZ),deck-Math.cos(roll)*(deck-lakeZ));
   place(ships,speed);
   const k=speed<0?-6.14:6.14;
   m.set(k*dy,k*dx,0,x,-k*dx,k*dy,0,y,0,0,1,lakeZ+.015,0,0,0,1);
   place(wakes,Math.abs(speed));
  }
  for(let i=0;i<moorings.length;i++){
   const [cx,cy,r,angle,v]=moorings[i],a=angle+seconds*v/r;
   const dy=Math.cos(a),dx=-Math.sin(a),x=cx+dy*r,y=cy-dx*r;
   if((x-e)**2+(y-n)**2+h*h>squared)continue;
   const scale=.83+.075*(i%5),s=scale*1.57;
   m.set(dy*scale,dx*scale,0,x,-dx*scale,dy*scale,0,y,0,0,scale,lakeZ+.11*Math.sin(1.5*seconds+a),0,0,0,1);
   m.multiply(lean.makeRotationY(.105+.049*Math.cos(2.03*seconds+i)));
   place(yachts,1);
   m.set(dy*s,dx*s,0,x,-dx*s,dy*s,0,y,0,0,1,lakeZ+.015,0,0,0,1);
   place(wakes,.42);
  }
  for(const group of groups){
   group.visible=group.count>0;
   if(group.visible){
    group.instanceMatrix.needsUpdate=true;
    group.geometry.attributes.surge.needsUpdate=true;
   }
  }
 };
}
