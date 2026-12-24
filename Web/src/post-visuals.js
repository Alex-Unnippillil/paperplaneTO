import * as T from 'three';
import {letterPoint,catchRadius} from './post.js';

// Actual folded faces with a front flap, two gussets, a red seal and an
// alternating airmail border. Local +Y is forward, +Z is the visible side.
function envelope(){
 const pos=[],rgb=[],indices=[],color=new T.Color();
 function tri(c,a,b,d){
  const k=pos.length/3;color.setHex(c);
  for(const v of [a,b,d]){
   pos.push(...v);rgb.push(color.r,color.g,color.b);
  }
  indices.push(k,k+1,k+2);
 }
 const a=[-1,-.6,0],b=[1,-.6,0],c=[1,.6,0],d=[-1,.6,0],m=[0,.05,.072];
 tri(0xc1d4e3,a,m,d);tri(0xb0c7dc,b,c,m);tri(0xfff8de,a,b,m);
 tri(0xf4f4f1,d,[0,-.21,.142],c);
 tri(0xcaced5,d,b,a);tri(0xf2e9dc,d,c,b);
 for(let j=0;j<16;j++){
  const p=j*Math.PI/8,q=p+Math.PI/8;
  tri(0xf04925,[0,-.13,.15],[.118*Math.cos(p),.118*Math.sin(p)-.13,.15],[.118*Math.cos(q),.118*Math.sin(q)-.13,.15]);
 }
 for(const side of [-1,1])for(let i=0;i<10;i++){
  const x=i*.19-.955,y=.6*side,paint=i%2?0x1338a4:0xf44a2d;
  const p=[x,y,.026],q=[x+.11,y,.026],s=[x+.17,y-side*.092,.036],t=[x+.06,y-side*.092,.036];
  tri(paint,p,q,s);tri(paint,p,s,t);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geometry.setIndex(indices);
 return new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}));
}

function buoy(){
 // A distance-scaled throw marker with a paper envelope cutout. Depth-test
 // it against the world so it never shines through a tower or the glider.
 const mat=new T.ShaderMaterial({uniforms:{ready:{value:0}},transparent:true,depthWrite:false,
  vertexShader:`
   varying vec2 p;
   void main(){
    p=uv*2.-1.;
    vec4 eye=modelViewMatrix*vec4(0.,0.,0.,1.);
    eye.xy+=p*clamp(length(eye.xyz)*.053,4.,49.);
    gl_Position=projectionMatrix*eye;
   }`,
  fragmentShader:`
   varying vec2 p;uniform float ready;
   void main(){
    vec2 v=p-vec2(0.,.14);
    float aa=clamp(fwidth(p.x),.008,.09);
    float ring=length(v);
    float edge=min(ring-.793,max(abs(p.x)+.71*abs(p.y+.55)-.287,p.y+.43));
    float shape=1.-smoothstep(-aa,aa,edge);
    vec3 tint=mix(vec3(1.,.435,.062),vec3(.1,1.,.715),ready);
    vec3 col=mix(tint,vec3(.004,.023,.064),1.-smoothstep(.653-aa,.653+aa,ring));
    float rectangle=max(abs(v.x)-.46,abs(v.y)-.305);
    float crease=abs(v.y-abs(v.x)*.7+.099);
    float glyph=smoothstep(.04-aa,.04+aa,crease)*(1.-smoothstep(-aa,aa,rectangle));
    gl_FragColor=vec4(mix(col,vec3(1.),glyph),shape);
    #include <colorspace_fragment>
   }`
 });
 return new T.Mesh(new T.PlaneGeometry(2,2),mat);
}

function ringGeometry(){
 const pos=[],index=[];
 for(let j=0;j<24;j++){
  const a=j*Math.PI/12;
  for(let k=0;k<=4;k++){
   const t=a+k*.052,n=pos.length/3;
   for(const r of [.938,1])pos.push(Math.sin(t)*r,Math.cos(t)*r,0);
   if(k>0)index.push(n-2,n-1,n,n,n-1,n+1);
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(index);
 return g;
}

export function mailVisuals(scene){
 const layer=new T.Group();layer.name='Island Mail';layer.visible=false;scene.add(layer);
 const marker=buoy(),letter=envelope();
 const ring=new T.Mesh(ringGeometry(),new T.MeshBasicMaterial({
  transparent:true,opacity:.9,depthWrite:false,toneMapped:false,side:T.DoubleSide
 }));
 const aim=new T.Mesh(new T.RingGeometry(4.5,5.7,40),ring.material.clone());
 const burst=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
  side:T.DoubleSide,toneMapped:false
 }),48);
 const tint=[0x58ffce,0xffffff,0xff692d,0xffd85a].map(n=>new T.Color(n));
 for(let i=0;i<burst.count;i++)burst.setColorAt(i,tint[i%4]);
 burst.frustumCulled=marker.frustumCulled=false;
 const transform=new T.Object3D(),point=[];
 layer.add(marker,ring,aim,letter,burst);
 return (games,reduced,photo=false)=>{
  const run=games.post;
  layer.visible=games.mode==='mail'&&!games.done;
  if(!layer.visible)return;
  const t=run.time,glide=run.sent;
  const [x,y,z]=run.deck;
  const color=run.ready||glide?0x40ffbb:0xffb044;
  ring.visible=!photo&&run.distance<1050;
  ring.scale.setScalar(catchRadius);ring.position.set(x,y,z+.5);
  ring.material.color.setHex(color);
  ring.rotation.z=reduced?0:t*.24;
  marker.visible=!photo&&!glide&&run.distance>25;
  marker.position.set(x,y,z+8+Math.min(55,run.distance*.054)+(reduced?0:Math.sin(t*3)*1.5));
  marker.material.uniforms.ready.value=run.ready?1:0;
  aim.visible=!photo&&!glide&&run.distance<260&&run.inRange;
  aim.position.set(...run.landing);
  aim.material.color.setHex(run.ready?0x40ffbb:0xffffff);
  letter.visible=!!glide;
  if(glide){
   const phase=Math.min(1,(t-glide.start)/glide.duration);
   letterPoint(glide,phase,point);
   letter.position.set(...point);
   const yaw=Math.atan2(glide.end[0]-glide.from[0],glide.end[1]-glide.from[1]);
   letter.rotation.set(.28+phase*.39,reduced?0:Math.sin(phase*8)*.42,-yaw,'ZXY');
   letter.scale.setScalar(1.55+.9*phase);
  }
  const age=run.impact?t-run.impact.at:9;
  burst.visible=!reduced&&age<1.25;
  if(burst.visible){
   const [a,b,c]=run.impact.point;
   for(let i=0;i<burst.count;i++){
    const spin=i*2.39996,d=age*(6+(i*17)%15);
    transform.position.set(a+Math.cos(spin)*d,b+Math.sin(spin)*d,c+age*(24+i%13-15*age));
    transform.rotation.set(spin+age*7,age*5,spin);
    const scale=(1-age*.8)*1.85;
    transform.scale.set(scale*.59,scale,1);
    transform.updateMatrix();burst.setMatrixAt(i,transform.matrix);
   }
   burst.instanceMatrix.needsUpdate=true;
  }
 };
}
