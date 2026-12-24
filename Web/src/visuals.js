import * as T from 'three';
import {key} from './world.js';
const V=T.Vector3;
const noise=`
float rnd(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float fb(vec2 p){
 vec2 a=floor(p),b=fract(p);b=b*b*(3.-2.*b);
 return mix(mix(rnd(a),rnd(a+vec2(1,0)),b.x),mix(rnd(a+vec2(0,1)),rnd(a+1.),b.x),b.y);
}
`;
const pt='varying vec3 vWorld; varying vec3 kind;';
const fx=`
uniform vec3 lightDir;
uniform vec3 skyCol;
uniform vec3 hazeCol;
uniform float night;
uniform sampler2D aerial;
uniform sampler2D regional;
uniform vec4 dtBounds;
uniform vec4 areaBounds;
`+pt+noise+`
vec3 ortho(vec2 xy) {
  vec2 local=(xy-dtBounds.xy)/(dtBounds.zw-dtBounds.xy);
  vec2 region=(xy-areaBounds.xy)/(areaBounds.zw-areaBounds.xy);
  float d=min(min(local.x,local.y),min(1.-local.x,1.-local.y));
  return mix(texture2D(regional,region).rgb,texture2D(aerial,local).rgb,smoothstep(0.,.023,d));
}
`;
const frag=`
vec3 veye=normalize(cameraPosition-vWorld);
float dRange=length(vWorld-cameraPosition);
float K=kind.x;float seed=kind.y;
if(K<1.5){
  // Local easting and height facade grid, with analytic window edge filtering.
  vec2 facade=vec2(kind.z,vWorld.z);
  bool tower=seed>.5;
  vec2 ST=facade/(tower?vec2(2.2,3.45):vec2(3.35,3.12));
  vec2 cell=fract(ST);
  float lit=rnd(floor(ST)+seed*103.);
  vec2 slope=max(vec2(.015),fwidth(ST));
  vec2 edges=smoothstep(vec2(tower?.038:.175)-slope*.48,vec2(tower?.038:.175)+slope*.48,min(cell,1.-cell));
  float pane=edges.x*edges.y;
  float fade=1.-smoothstep(.2,1.05,max(slope.x,slope.y));
  pane=mix(tower?.77:.34,pane,fade);
  vec3 rn=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  vec3 reflected=reflect(-veye,rn);
  float fres=pow(1.-abs(dot(veye,rn)),3.);
  float env=fb(vec2(atan(reflected.y,reflected.x)*8.,seed*9.));
  float silhouette=smoothstep(.1,.22,reflected.z+.29*env);
  float spandrel=smoothstep(.18,.25,cell.y);
  float sunSpec=pow(max(0.,dot(reflected,lightDir)),48.);
  vec3 tint=mix(vec3(.115,.25,.37),vec3(.05,.105,.15),seed);
  vec3 mirror=mix(tint,hazeCol,.08+fres*.33+env*.17)*(.63+lit*.51*fade);
  mirror=mix(mirror*.52,mirror*1.3+skyCol*.085,silhouette);
  if(tower)mirror*=mix(1.,.62+.38*spandrel,fade);
  mirror+=vec3(1.,.67,.35)*sunSpec*.95;
  vec3 frames=mix(vec3(.29,.22,.18),vec3(.65,.58,.48),seed*1.7);
  if(tower) frames=mix(vec3(.084,.123,.155),vec3(.48,.50,.49),smoothstep(.52,.85,seed));
  vec3 lightWindow=vec3(1.,.63,.25)*step(.79,lit)*night*fade;
  diffuseColor.rgb=mix(frames,mirror+lightWindow,pane);
  diffuseColor.rgb*=mix(.47,1.,smoothstep(0.,30.,vWorld.z));
} else if(K<2.5){
  diffuseColor.rgb=mix(vec3(.165,.163,.152),ortho(vWorld.xy),.5)*(.86+seed*.26);
} else if(K<3.5){
  if(kind.y>.5 && distance(cameraPosition.xy,vWorld.xy)<2200.)discard;
  vec3 ground=ortho(vWorld.xy);
  diffuseColor.rgb=ground*vec3(.93,1.00,.97)+vec3(.018,.023,.018);
} else if(K<4.5){
  diffuseColor.rgb=mix(ortho(vWorld.xy),vec3(.075,.177,.056),.4);
} else if(K<5.5){
  diffuseColor.rgb=vec3(.028,.106,.15);
} else if(K<6.5){
  diffuseColor.rgb=mix(ortho(vWorld.xy),vec3(.088,.094,.102),.42);
  if(seed>.5)diffuseColor.rgb*=1.26;
} else {
  diffuseColor.rgb=kind.yzz;
}
`;
export function environment(scene,render,route,tile,city){
 const sun=new T.DirectionalLight(0xffe0bc,2.22),fill=new T.HemisphereLight(0xc7e6ff,0xffd8be,1.31);
 sun.castShadow=true;sun.shadow.mapSize.setScalar(2048);
 Object.assign(sun.shadow.camera,{near:10,far:4800,left:-1350,right:1350,top:1350,bottom:-1350});sun.shadow.camera.updateProjectionMatrix();
 sun.shadow.normalBias=.65;sun.shadow.bias=-.00008;
 fill.position.set(0,0,1);scene.add(sun,sun.target,fill);
 const uniforms={lightDir:{value:new V()},skyCol:{value:new T.Color()},hazeCol:{value:new T.Color()},night:{value:0},clock:{value:0},
  aerial:{value:tile},regional:{value:city},dtBounds:{value:new T.Vector4(...route.ortho)}, areaBounds:{value:new T.Vector4(...route.regional)}};
 const material=new T.MeshLambertMaterial({side:T.DoubleSide});
 material.onBeforeCompile=sh=>{
   Object.assign(sh.uniforms,uniforms);
   sh.vertexShader=('attribute vec3 info; '+pt+'\n'+sh.vertexShader).replace('#include <begin_vertex>','#include <begin_vertex>\n vWorld=position;kind=info;');
   sh.fragmentShader=(fx+sh.fragmentShader).replace('#include <color_fragment>',frag)
    .replace('#include <opaque_fragment>',`if(K<1.5)outgoingLight+=diffuseColor.rgb*.095;
    #include <opaque_fragment>`);
 };
 const sky=new T.Mesh(new T.SphereGeometry(19000,36,20), new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms,vertexShader:`varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 dir;uniform vec3 lightDir;uniform vec3 skyCol;uniform vec3 hazeCol;uniform float clock;uniform float night;`+noise+`
  void main(){vec3 d=normalize(dir);float a=max(d.z,0.);float s=max(dot(lightDir,d),0.);
  vec3 color=mix(hazeCol,skyCol,pow(min(a*1.36,1.),.52));
  vec2 u=d.xy/(a+.065)+vec2(clock*.002,0.);
  float w=.56*fb(u*1.8)+.26*fb(u*4.6)+.13*fb(u*12.4)+.05*fb(u*35.);
  color=mix(color,mix(hazeCol,vec3(1.,.92,.8),.38),smoothstep(.48,.77,w)*smoothstep(.01,.14,a)*.73);
  color+=vec3(1.,.57,.235)*(.54*pow(s,7.)+.96*pow(s,90.)+5.*smoothstep(.99985,.999995,s))*(1.-night);
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`}));
 sky.renderOrder=-50;scene.add(sky);
 const lake=new T.Mesh(new T.PlaneGeometry(90000,90000),new T.ShaderMaterial({uniforms,
  vertexShader:`varying vec3 vPos;void main(){vPos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);}`,
  fragmentShader:`varying vec3 vPos;uniform float clock;uniform vec3 lightDir;uniform vec3 skyCol;uniform vec3 hazeCol;uniform float night;`+noise+`
  void main(){vec3 eye=normalize(cameraPosition-vPos);float dist=length(cameraPosition-vPos);
    vec2 q=vPos.xy*vec2(.055,.145);float t=clock*.21;float a=fb(q+vec2(t,.1*t))+.5*fb(q*2.4-t);
    vec3 norm=normalize(vec3((a-.7)*.085,(fb(q*.77+t)-.49)*.26,1.));
    vec3 r=reflect(-eye,norm);float s=max(dot(lightDir,r),0.);
    float f=pow(1.-max(dot(eye,norm),0.),4.);
    vec3 water=mix(vec3(.014,.088,.133)*(.91+a*.22)*(1.-night*.68),hazeCol,.67*f);
    water+=vec3(1.,.67,.33)*(pow(s,185.)*.8+pow(s,700.)*2.4)*(1.-night);
    water=mix(water,hazeCol,smoothstep(1900.,11500.,dist));
    gl_FragColor=vec4(water,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`}));
 lake.position.z=-.4;scene.add(lake);
 function setTime(i){
  last.set(1e6,1e6,0);
  const [haze,blue,dir,tint,intens,env]=[
   [0xffdfc6,0x216fc6,[-.68,.74,.43],0xffd1a1,2.82,1.61],
   [0xc8e1f3,0x2767ad,[.55,-.48,.86],0xfff1d5,2.51,1.68],
   [0x956780,0x17274b,[-.8,.35,.19],0xfa9564,.76,.65]
  ][i];
  uniforms.skyCol.value.setHex(blue);uniforms.hazeCol.value.setHex(haze);uniforms.lightDir.value.set(...dir).normalize();uniforms.night.value=i===2?1:0;
  // Fog follows tone mapping in Three. Match the ACES horizon at exposure 1.1.
  scene.fog=new T.FogExp2([0xe5dcd2,0xd3dce1,0xaa7492][i],.000226);fill.intensity=env;sun.color.setHex(tint);sun.intensity=intens;
 }
 const last=new V(1e6,1e6,0);
 setTime(0);
 function update(p,t){
  uniforms.clock.value=t;sky.position.copy(p);
  if(p.distanceTo(last)>220){
   render.shadowMap.needsUpdate=true;last.copy(p);sun.target.position.set(p.x,p.y,130);sun.position.copy(sun.target.position).addScaledVector(uniforms.lightDir.value,2350);
  }
 }
 return {material,setTime,update};
}
export function landmarks(bytes,scene){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=v.getUint32(0,true),pos=new Float32Array(n*9),col=new Float32Array(n*9);
 const colors=[0,0xd7d1c4,0x7c8281,0x243747,0xe2442b,0xf4f3ec,0x294e7b,0xb5c0c7,0x7e907d].map(x=>new T.Color(x));
 if(4+37*n!==bytes.length)throw Error('Invalid landmark geometry');
 for(let i=0;i<n;i++){const k=4+i*37,t=colors[bytes[k]];for(let a=0;a<9;a++)pos[i*9+a]=v.getFloat32(k+1+4*a,true);for(let j=0;j<3;j++)t.toArray(col,i*9+3*j)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('color',new T.BufferAttribute(col,3));g.computeVertexNormals();
 const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.64}));
 mesh.receiveShadow=mesh.castShadow=true;scene.add(mesh);return pos;
}
function makeTile(atlas,id,mat,far){
 const positions=[],info=[],indices=[];
 function vert(x,y,z,type,seed=0,u=0){
   positions.push(x,y,z);info.push(type,seed,u);
 }
 for(const f of atlas.read(id)){
  const {type,value,p,n,tri,cx,cy,roof}=f;
  let a=positions.length/3;
  if(type===1){
   if(far&&value<21)continue;
   const hash=Math.abs(Math.sin(cx*.034+cy*.045)*7919)%1;
   const seed=value>46?.53+hash*.47:hash*.5;
   for(let i=0;i<n;i++)vert(p[2*i],p[2*i+1],roof,2,seed);
   for(let i=0;i<tri.length;i++)indices.push(a+tri[i]);
   for(let j=0;j<n;j++){
    const x=p[j*2],y=p[j*2+1],x2=p[(j*2+2)%p.length],y2=p[(j*2+3)%p.length];
    const len=Math.hypot(x2-x,y2-y);if(len<.12)continue;
    const k=positions.length/3,base=roof-value-4;
    vert(x,y,base,1,seed,0);vert(x2,y2,base,1,seed,len);vert(x2,y2,roof,1,seed,len);vert(x,y,roof,1,seed,0);
    indices.push(k,k+1,k+2,k,k+2,k+3);
   }
  }else if(type<=4){
   if(far&&type!==2)continue;
   for(let j=0;j<p.length;j+=2){
    const x=p[j],y=p[j+1],z=atlas.alt(x,y);
    vert(x,y,z+(type===2?.0:type===4?.10:.28),type===2?3:type===4?4:5);
   }
   for(const k of tri)indices.push(a+k);
  }else if(!far&&type!==7){
   // Minor roads and tracks are already visible in the orthophoto.
   if(type===5&&value<8)continue;
   for(let j=2;j<p.length;j+=2){
    const x=p[j-2],y=p[j-1],x1=p[j],y1=p[j+1],dx=x1-x,dy=y1-y,l=Math.hypot(dx,dy);
    if(l<.1)continue;
    const u=dy/l*value*.5,v=-dx/l*value*.5,k=positions.length/3;
    for(const [e,r] of [[x+u,y+v],[x1+u,y1+v],[x1-u,y1-v],[x-u,y-v]])vert(e,r,atlas.alt(e,r)+.32,6,type===6?1:0);
    indices.push(k,k+1,k+2,k,k+2,k+3);
   }
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('info',new T.Float32BufferAttribute(info,3));g.setIndex(indices);g.computeVertexNormals();
 const mesh=new T.Mesh(g,mat);mesh.receiveShadow=true;mesh.castShadow=!far;
 mesh.userData.far=far;return mesh;
}
// The lightweight horizon remains under the streamed tiles. Close geometry
// always wins and the lake fills the zero-elevation cells outside Toronto.
export function horizon(atlas,scene,mat,skyline){
 const g=new T.PlaneGeometry(45056,34816,352,272);
 const a=g.getAttribute('position'),info=new Float32Array(a.count*3);
 for(let i=0;i<a.count;i++){
  const x=a.getX(i),y=a.getY(i)+8192,z=atlas.alt(x,y);
  a.setXYZ(i,x,y,z<.84?-4:Math.max(.03,z-3.8));info[3*i]=3;info[3*i+1]=1;
 }
 g.setAttribute('info',new T.BufferAttribute(info,3));g.computeVertexNormals();
 const ground=new T.Mesh(g,mat);scene.add(ground);
 const geo=new T.BoxGeometry(1,1,1);
 const mesh=new T.InstancedMesh(geo,new T.MeshLambertMaterial({color:0x647887}),skyline.length);
 const dummy=new T.Object3D();
 for(let i=0;i<skyline.length;i++){
  const [x,y,z,w,l,h]=skyline[i];
  dummy.position.set(x,y,z+h*.5-2);dummy.scale.set(w*.83,l*.83,h);dummy.updateMatrix();
  mesh.setMatrixAt(i,dummy.matrix);
 }
 scene.add(mesh);
 const range={value:3200};
 mesh.material.onBeforeCompile=sh=>{
  sh.uniforms.radius=range;
  sh.vertexShader='uniform float radius;\n'+sh.vertexShader.replace('#include <project_vertex>',`
   #include <project_vertex>
   if(distance(cameraPosition.xy,instanceMatrix[3].xy)<radius)gl_Position=vec4(2.,2.,2.,1.);
  `);
 };
 return high=>{range.value=high?4650:3100};
}
export class StreamingCity {
 constructor(atlas,scene,mat){this.atlas=atlas;this.scene=scene;this.mat=mat;this.active=new Map();this.queue=[];this.quality=true}
 refresh(e,n,force=false){
  let x=Math.round(e/300),y=Math.round(n/300);
  if(x===this.x&&y===this.y&&!force)return;
  this.x=x;this.y=y;this.queue=[];
  for(const [id,t] of this.atlas.tiles){
   const dist=Math.hypot(t.x*1000+500-e,t.y*1000+500-n);
   const entry=this.active.get(id),range=this.quality?4750:3200;
   if(dist>range){
    if(dist>range+250&&entry){entry.removeFromParent();entry.geometry.dispose();this.active.delete(id)}
    continue;
   }
   const far=dist>(this.quality?2270:1620);
   if(!entry||entry.userData.far!==far)this.queue.push({id,dist,far});
  }
  this.queue.sort((a,b)=>a.dist-b.dist);
 }
 process(initial=false){
  const start=performance.now();
  while(this.queue.length&&(performance.now()-start<5||initial)){
   const {id,far}=this.queue.shift(),prev=this.active.get(id);
   if(prev){prev.removeFromParent();prev.geometry.dispose()}
   const tile=makeTile(this.atlas,id,this.mat,far);this.scene.add(tile);this.active.set(id,tile);
  }
 }
}
export function airplane(){
 const model=new T.Group();
 function sheet(pts,col){
  const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));
  geo.setIndex(pts.length===4?[0,1,2,0,2,3]:[0,1,2]);geo.computeVertexNormals();
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color:col,side:T.DoubleSide,roughness:.86,emissive:col,emissiveIntensity:.13}));
  m.castShadow=true;model.add(m);
 }
 const nose=[0,2.95,.11],keel=[0,-1.77,-.41];
 for(const sign of [-1,1]){
  const a=[sign*.23,-1.91,.105],b=[sign*2.61,-2.12,.36],c=[sign*2.36,-1.68,.33];
  sheet([nose,keel,a],sign<0?0xc4c4c1:0xd3d3d0);
  sheet([nose,a,[sign*1.8,-1.86,.19]],sign<0?0xfffbeb:0xf1f3ef);
  sheet([nose,[sign*1.8,-1.86,.19],b],sign<0?0xf0eee7:0xe5e7e3);
  sheet([[sign*1.8,-1.86,.19],a,b],0xd8d6ce);
  sheet([nose,c,b],0xe4e6e2);
  sheet([[sign*2.61,-2.12,.36],[sign*2.18,-1.29,.32],[sign*2.50,-2.0,.55]],0xf55723);
  sheet([[sign*.85,-1.78,.16],[sign*1.07,-1.806,.18],[sign*.31,1.02,.17]],0xf65d25);
  sheet([[sign*.19,-1.765,.119],[sign*.18,-1.47,.122],[sign*.83,-1.77,.165]],0x213b52);
 }
 return model;
}
export function course(route,scene){
 return route.gates.map((g,i)=>{
  const ring=new T.Group(),v=new V(...g);
  const from=new V(...(route.gates[i-1]||route.start)),to=new V(...(route.gates[i+1]||g));
  ring.position.copy(v);ring.quaternion.setFromUnitVectors(new V(0,0,1),to.sub(from).normalize());
  const mat=new T.MeshBasicMaterial({color:0xff622c,transparent:true,fog:false});
  const rim=new T.Mesh(new T.TorusGeometry(route.radius,2.15,8,96),mat);
  const tick=new T.MeshBasicMaterial({color:0xfff7d6,transparent:true,fog:false});
  ring.add(rim,new T.Mesh(new T.TorusGeometry(route.radius-3,.57,6,88),tick));
  for(let k=0;k<12;k++){
   const ang=k*Math.PI/6,t=new T.Mesh(new T.BoxGeometry(2,7,3),tick);
   t.position.set(Math.cos(ang)*route.radius,Math.sin(ang)*route.radius,0);t.rotation.z=ang;ring.add(t);
  }
  scene.add(ring);return {ring,mat,tick};
 });
}
