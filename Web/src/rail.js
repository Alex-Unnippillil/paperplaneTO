import * as T from 'three';
import {unzlibSync} from 'fflate';
import packed from './rail-data.js';

// A pixel-stable coverage ramp hides the end of the detail radius before
// CPU culling. Leave room for the camera and a half train at either end.
function rangeFade(shader,limit){
 shader.uniforms.railRange=limit;
 shader.fragmentShader='uniform float railRange;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
  #include <clipping_planes_fragment>
  float coverage=1.-smoothstep(.67*railRange,railRange-125.,length(vViewPosition));
  if(coverage<1.&&coverage<=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))))discard;
 `);
}

// The compact map omits railway features. Decode a small subset of the
// original survey once, without a map request or a per-tile rebuild.
function survey(){
 const bytes=unzlibSync(Uint8Array.from(atob(packed),c=>c.charCodeAt(0)));
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let i=0;
 const word=()=>{i+=2;return view.getInt16(i-2,true)};
 const lines=[],routes=[],running=new Map();
 for(let count=word();count;count=word()){
  const p=[];
  for(let j=0;j<count;j++){
   const x=word()*.1,y=word()*.1;
   if(!j||x!==p.at(-1)[0]||y!==p.at(-1)[1])p.push([x,y]);
  }
  lines.push(p);
 }
 while(i<bytes.length){
  const path=[],n=word();
  for(let j=0;j<n;j++){
   const id=word();
   running.set(id,routes.length+1);
   path.push(...lines[id].slice(j?1:0));
  }
  routes.push(path);
 }
 return {lines,routes,running};
}

// A single terrain-following bed. Shared cross sections at curves avoid
// cracks. Offset each turnout slightly to resolve overlapping ribbons.
// The road layer (+.36 m or higher) retains priority over the ballast.
function bed(lines,running,spans,alt,u,limit){
 const pos=[],uv=[],index=[],service=[];
 // The terrain lattice is triangulated along x-y = 32k. Cut at all
 // three families of edges, interpolating both track coordinates before
 // sampling height. Even a short chord can otherwise cut a steep crest.
 function strip(poly,lift,route,axis=0){
  for(;axis<3;axis++){
   const value=p=>axis===2?p[0]-p[1]:p[axis];
   let lo=Infinity,hi=-Infinity;
   for(const p of poly){const v=value(p);lo=Math.min(lo,v);hi=Math.max(hi,v)}
   const line=Math.ceil((lo+.000001)/32)*32;
   if(line>=hi-.000001)continue;
   const left=[],right=[];
   let a=poly.at(-1),da=value(a)-line;
   for(const b of poly){
    const db=value(b)-line;
    if(da*db<0){
     const t=da/(da-db),q=a.map((v,i)=>v+t*(b[i]-v));
     left.push(q);right.push(q);
    }
    if(db<=0)left.push(b);
    if(db>=0)right.push(b);
    a=b;da=db;
   }
   strip(left,lift,route,axis+1);
   strip(right,lift,route,axis);
   return;
  }
  const m=pos.length/3;
  for(const [x,y,w,d] of poly){
   pos.push(x,y,alt(x,y)+lift);uv.push(w,d);service.push(route);
  }
  for(let j=2;j<poly.length;j++)index.push(m,m+j-1,m+j);
 }
 lines.forEach((p,id)=>{
  const lift=.164+.058*((id*.618034)%1);
  let arc=0,last;
  for(let j=1;j<p.length;j++){
   const [x,y]=p[j-1],dx=p[j][0]-x,dy=p[j][1]-y;
   const length=Math.hypot(dx,dy);
   let tx=dx/length,ty=dy/length;
   const section=(a,b)=>[-1.83,1.83].map(w=>[a+w*ty,b-w*tx,w,arc]);
   if(!last)last=section(x,y);
   if(p[j+1]){
    const nx=p[j+1][0]-p[j][0],ny=p[j+1][1]-p[j][1],d=Math.hypot(nx,ny);
    const den=1+(tx*nx+ty*ny)/d;
    if(den>1){tx=(tx+nx/d)/den;ty=(ty+ny/d)/den}
   }
   arc+=length;
   const next=section(p[j][0],p[j][1]);
   strip([last[0],last[1],next[1],next[0]],lift,running.get(id)||0);
   last=next;
  }
 });
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setAttribute('service',new T.Uint8BufferAttribute(service,1));
 g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
 const material=new T.MeshLambertMaterial();
 material.onBeforeCompile=shader=>{
  rangeFade(shader,limit);
  shader.uniforms.railWet=u.wet;
  // All three open alignments are monotonic west to east. Track occupancy
  // supplies a soft contact shadow even with dynamic shadows disabled.
  shader.uniforms.occupied={value:spans};
  shader.vertexShader='attribute float service; uniform vec2 occupied[4]; varying vec2 track,gap;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   track=uv;
   gap=(occupied[int(service)]-position.xx)*vec2(1.,-1.);
  `);
  shader.fragmentShader='varying vec2 track,gap; uniform float railWet;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   // Filter sleeper spacing and the polished running surfaces separately.
   // Ballast aggregate gently disappears before it becomes subpixel.
   vec2 px=max(fwidth(track),vec2(.003));
   float t=abs(track.x);
   float steel=abs(t-.755);
   float ties=abs(fract(track.y/.605)-.5)*.605;
   float bedDetail=1.-smoothstep(.093,.48,px.y);
   float sleeper=(1.-smoothstep(.108-px.y*.48,.108+px.y*.48,ties))*(1.-smoothstep(1.18,1.32,t));
   vec2 gravel=floor(track*14.);
   vec3 seed=fract(gravel.xyx*vec3(.1031,.1030,.0973));
   seed+=dot(seed,seed.yzx+33.33);
   float grain=fract((seed.x+seed.y)*seed.z)-.5;
   vec3 stone=vec3(.182,.165,.151)*(1.+grain*(1.-smoothstep(.024,.095,max(px.x,px.y))));
   vec3 timber=vec3(.071,.055,.044);
   vec3 bed=mix(stone,timber,mix(.24,sleeper,bedDetail));
   float flange=1.-smoothstep(.085,.161+px.x*.52,steel);
   float shine=(1.-smoothstep(.039-px.x*.55,.039+px.x*.55,steel))*min(1.,.089/px.x);
   bed*=1.-.56*flange-.17*railWet;
   diffuseColor.rgb=mix(bed,vec3(.54,.552,.553)+.23*railWet,shine);
   diffuseColor.rgb*=.23+.77*smoothstep(1.,1.87,max(t,1.3+max(gap.x,gap.y)));
  `);
 };
 const mesh=new T.Mesh(g,material);
 mesh.name='Union Station railway approaches';mesh.receiveShadow=true;
 return mesh;
}

// Original double-deck commuter coach. One shared, untextured mesh with
// recessed dark glazing bands, vestibules, bogies and rooftop equipment.
function coach(u,limit){
 const pos=[],rgb=[],lights=[],index=[],ink=new T.Color();
 function face(c,a,b,d,e,light=0){
  const count=lights.length;
  ink.setHex(c);
  for(const p of [a,b,d,e]){pos.push(...p);rgb.push(ink.r,ink.g,ink.b);lights.push(light)}
  index.push(count,count+1,count+2,count,count+2,count+3);
 }
 const silver=0xb7c1c7,green=0x16814a,white=0xebeee4,dark=0x202b30,glass=0x153643;
 function section(w,y,z,hi,v,c,roof=0){
  const a=[[-w,-y,z],[w,-y,z],[w,y,z],[-w,y,z]],b=[[-v,-y,hi],[v,-y,hi],[v,y,hi],[-v,y,hi]];
  for(let i=0;i<4;i++)face(c,a[i],a[(i+1)%4],b[(i+1)%4],b[i]);
  if(roof)face(roof,...b);
 }
 section(1.27,12.2,.48,.92,1.5,dark);
 section(1.5,12.2,.92,1.18,1.5,green);
 section(1.5,12.2,1.18,2.41,1.5,white);
 section(1.5,12.2,2.41,2.82,1.5,0x83be46);
 section(1.5,12.2,2.82,4.28,1.5,green);
 section(1.5,12.2,4.28,4.67,1.18,white,silver);
 section(1.,6.2,4.67,4.89,.88,0x808d91,0xaeb7b7);
 section(.49,12.56,1.22,3.06,.49,0x25333a,dark);
 for(const s of [-1,1]){
  const panel=(y,z,w,h,c,x,light=0)=>face(c,[s*x,y,z],[s*x,y+w,z],[s*x,y+w,z+h],[s*x,y,z+h],light);
  for(let i=-6;i<6;i++){
   panel(1.82*i+.13,3.07,1.56,.89,glass,1.518,.82);
   if(i>=-3&&i<3)panel(1.82*i+.13,1.4,1.56,.78,glass,1.518,.93);
   if(i>=-5&&i<5){
    const y=i*1.2;
    face(0x4a575e,[-.68,y,4.905],[.68,y,4.905],[.68,y+.58,4.905],[-.68,y+.58,4.905]);
   }
  }
  for(const end of [-1,1]){
   const y=end*6.52;
   panel(y-.874,.63,1.748,2.25,dark,1.521);
   for(const shift of [-.8,.04]){
    panel(y+shift,.68,.76,2.11,silver,1.543);
    panel(y+shift+.11,1.37,.54,1.,glass,1.563,.47);
   }
   panel(9.61*end-1.89,1.89,3.78,.77,glass,1.52,.64);
   panel(9.28*end-1.87,.23,3.74,.52,dark,1.32);
   for(const d of [-1,1]){
    const centre=9.28*end+1.12*d;
    const rim=(i,r,x)=>[s*x,centre+Math.cos(i*Math.PI/4)*r,.422+Math.sin(i*Math.PI/4)*r];
    for(let i=0;i<8;i++)face(0x171f24,rim(i,.42,1.34),rim(i+1,.42,1.34),rim(i+1,.225,1.34),rim(i,.225,1.34));
    panel(centre-.226,.196,.452,.452,0x687175,1.355);
    panel(centre-.126,.296,.252,.252,dark,1.368);
   }
   const front=end*12.235;
   face(glass,[s*.21,front,3.08],[s*1.21,front,3.08],[s*1.21,front,3.96],[s*.21,front,3.96],.27);
   face(0xffedcb,[s*.81,front,1.38],[s*1.16,front,1.38],[s*1.16,front,1.62],[s*.81,front,1.62],1.65);
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.setAttribute('glow',new T.Float32BufferAttribute(lights,1));
 g.setIndex(index);g.computeVertexNormals();
 const mat=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
 mat.onBeforeCompile=shader=>{
  rangeFade(shader,limit);
  shader.uniforms.trainNight=u.night;
  shader.vertexShader='attribute float glow; varying float windowLight; varying vec3 car;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   windowLight=glow;car=position;
  `);
  shader.fragmentShader='uniform float trainNight; varying float windowLight; varying vec3 car;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   vec2 fp=max(fwidth(car.yz),vec2(.001));
   float detail=1.-smoothstep(.05,.27,max(fp.x,fp.y));
   if(windowLight>0.&&windowLight<1.){
    float sky=smoothstep(.25,.9,fract(car.z-.1));
    float reflection=.16+.84*sky;
    diffuseColor.rgb+=vec3(.038,.095,.139)*reflection;
    float pillar=abs(fract(car.y/.91)-.5);
    diffuseColor.rgb*=1.-.59*detail*(1.-smoothstep(.023,.023+fp.x,pillar));
   }else{
    float seams=abs(fract(car.y/1.82)-.5);
    float occlusion=.64+.36*smoothstep(.25,2.1,car.z);
    diffuseColor.rgb*=occlusion*(1.-.28*detail*(1.-smoothstep(.005,.005+fp.x*.5,seams)));
   }
   totalEmissiveRadiance+=vec3(1.,.74,.43)*windowLight*(.022+.72*trainNight+.75*step(1.5,windowLight));
  `);
 };
 return {geometry:g,material:mat};
}

// Piecewise linear arc length preserves surveyed curves through switches.
// Sample at the bogies instead of rotating a coach abruptly at a vertex.
function service(path,count,period,offset,clearance,alt,occupied){
 let total=0;
 const points=path.map(([x,y],i)=>{
  if(i)total+=Math.hypot(x-path[i-1][0],y-path[i-1][1]);
  return {x,y,d:total};
 });
 function sample(d,out){
  let i=1;
  while(i<points.length-1&&points[i].d<d)i++;
  const a=points[i-1],b=points[i],t=(d-a.d)/(b.d-a.d);
  const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
  return out.set(x,y,alt(x,y)+.212);
 }
 const a=new T.Vector3(),b=new T.Vector3(),side=new T.Vector3(),up=new T.Vector3(),mat=new T.Matrix4();
 const span=25.1,travel=total-2*clearance-count*span;
 return (batch,pos,time,range)=>{
  // Dwell, accelerate and brake before reversing. These are ambient
  // services confined to open sections, not a live train timetable.
  const t=(time/period+offset)%1;
  const start=clearance+travel*(.5-.5*Math.cos(2*Math.PI*Math.min(1,t*1.13)));
  sample(start+count*span*.5,a);
  if((a.x-pos[0])**2+(a.y-pos[1])**2+pos[2]**2>range*range){
   occupied.set(5000,-5000);return;
  }
  occupied.set(sample(start,a).x,sample(start+span*count,b).x);
  for(let i=0;i<count;i++){
   const d=start+span*(i+.5);
   sample(d-9.28,a);sample(d+9.28,b);
   a.lerp(b,.5);b.sub(a).normalize();
   side.set(b.y,-b.x,0).normalize();up.crossVectors(side,b);
   mat.makeBasis(side,b,up);mat.setPosition(a);
   batch.setMatrixAt(batch.count++,mat);
  }
 };
}

export function rail(atlas,scene,u){
 const {lines,routes,running}=survey();
 const spans=Array.from({length:4},()=>new T.Vector2(5000,-5000));
 const limit={value:1450};
 const ground=bed(lines,running,spans,atlas.alt,u,limit);
 const {geometry,material}=coach(u,limit);
 const trains=new T.InstancedMesh(geometry,material,15);
 trains.name='Toronto commuter trains';trains.receiveShadow=true;
 trains.frustumCulled=false;trains.instanceMatrix.setUsage(T.DynamicDrawUsage);
 const services=[
  service(routes[0],6,83,.19,16,atlas.alt,spans[1]),
  service(routes[1],3,64,.28,31,atlas.alt,spans[2]),
  service(routes[2],6,75,.61,23,atlas.alt,spans[3])
 ];
 ground.geometry.computeBoundingBox();
 const bounds=ground.geometry.boundingBox,viewer=new T.Vector3();
 scene.add(ground,trains);
 return (pos,time,high)=>{
  const range=high?2150:1450;
  limit.value=range;
  ground.visible=bounds.distanceToPoint(viewer.fromArray(pos))<range;
  trains.count=0;
  if(ground.visible)for(const update of services)update(trains,pos,time,range);
  trains.visible=trains.count!==0;
  if(trains.visible)trains.instanceMatrix.needsUpdate=true;
 };
}
