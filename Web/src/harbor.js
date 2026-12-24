import * as T from 'three';

export const lakeZ=-.4;
const forward=new T.Vector3();
export function mirrorCamera(view,mirror,matrix){
 view.updateMatrixWorld();
 mirror.position.copy(view.position);mirror.position.z=2*lakeZ-view.position.z;
 view.getWorldDirection(forward);forward.z*=-1;
 mirror.up.setFromMatrixColumn(view.matrixWorld,1);mirror.up.z*=-1;
 mirror.lookAt(forward.add(mirror.position));
 mirror.projectionMatrix.copy(view.projectionMatrix);
 mirror.projectionMatrixInverse.copy(view.projectionMatrixInverse);
 mirror.updateMatrixWorld();
 matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
}

// Reuse the permanent layer's GPU buffers. Only a compact triangle list is new.
// No sky, ground undersides, particles, transient detail or recursion in this pass.
function silhouette(g){
 const ids=g.index.array,kinds=g.getAttribute('info').array;
 let count=0;
 for(let i=0;i<ids.length;i+=3){
  const type=kinds[ids[i]*3];
  if(type===1||type===2||type===7||type===8)count+=3;
 }
 if(!count)return;
 // Allocate exactly once, without an expandable JS array per batch.
 const indices=new ids.constructor(count);
 for(let i=0,j=0;i<ids.length;i+=3){
  const type=kinds[ids[i]*3];
  if(type===1||type===2||type===7||type===8){
   indices[j++]=ids[i];indices[j++]=ids[i+1];indices[j++]=ids[i+2];
  }
 }
 const proxy=new T.BufferGeometry();
 for(const name of ['position','normal','info'])proxy.setAttribute(name,g.getAttribute(name));
 proxy.setIndex(new T.BufferAttribute(indices,1));
 proxy.boundingSphere=g.boundingSphere.clone();
 return proxy;
}

function reflected(uniforms,kind){
 return new T.ShaderMaterial({
  uniforms,side:T.DoubleSide,vertexColors:kind===1||kind===3,defines:kind===3?{VESSEL:1}:kind===1?{LANDMARK:1}:kind===2?{CANOPY:1}:{},
  vertexShader:`
   #if !defined(LANDMARK) && !defined(CANOPY) && !defined(VESSEL)
   attribute vec3 info;
   #endif
   uniform vec3 lightDir;
   uniform float night,rain;
   varying vec3 tint,point;
   void main(){
    point=position;
    vec3 n=normal;
    #ifdef VESSEL
     point=(instanceMatrix*vec4(position,1.)).xyz;
     n=normalize(mat3(instanceMatrix)*normal);
     vec3 base=color;
    #elif defined(CANOPY)
     vec3 root=instanceMatrix[3].xyz;
     float size=1.-smoothstep(850.,1280.,distance(root,cameraPosition));
     point=(instanceMatrix*vec4(position*size,1.)).xyz;
     vec3 base=vec3(.08,.174,.055)*instanceColor;
    #elif defined(LANDMARK)
     vec3 base=color;
    #else
     vec3 base=mix(vec3(.045,.082,.12),vec3(.26,.32,.35),fract(info.y));
     if(info.x>6.)base=vec3(.12,.09,.07);
    #endif
    float sun=max(dot(lightDir,n),0.)*(1.-rain);
    tint=base*(.47+.63*sun)*(1.-.63*night);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
   }`,
  fragmentShader:`
   uniform float night,visibility;
   varying vec3 tint,point;
   void main(){
    if(point.z<-.4)discard;
    float d=length(point-cameraPosition);
    float opacity=(1.-smoothstep(3500.,5200.,d))*exp(-pow(d*visibility,2.));
    vec3 c=tint;
    #ifndef VESSEL
    float band=fract(point.z/3.4);
    c*=.78+.22*smoothstep(.18,.34,band);
    #ifndef CANOPY
    if(night>.5){
     vec3 cell=floor(point/vec3(5.,5.,3.4));
     float lit=fract(sin(dot(cell,vec3(12.13,4.37,6.21)))*1428.);
     c+=vec3(.76,.43,.13)*smoothstep(.77,.95,lit)*smoothstep(.25,.5,band);
    }
    #endif
    #endif
    // Premultiply for bilinear filtering over a transparent clear.
    gl_FragColor=vec4(c*opacity,opacity);
   }`
 });
}
export function harbor(scene,renderer,u){
 const proxy=new T.Scene(),mirror=new T.PerspectiveCamera();
 const common={lightDir:u.lightDir,night:u.night,rain:u.rain,visibility:u.visibility};
 const blocks=reflected(common,0),monuments=reflected(common,1),leaves=reflected(common,2);
 const ships=reflected(common,3);
 const crown=new T.IcosahedronGeometry(1,0);
 crown.scale(1.,1.,.395);crown.translate(0.,0.,.6);
 scene.traverse(o=>{
  if(!o.isMesh)return;
  if(o.userData.ferryReflection){
   // The harbour pass samples the very same instance buffer as the main
   // view. Empty slots from a previous frame must stay out of the mirror.
   const part=new T.InstancedMesh(o.geometry,ships,0);
   part.instanceMatrix=o.instanceMatrix;part.frustumCulled=false;
   part.userData.vessels=o;proxy.add(part);
  }else if(o.userData.reflect)proxy.add(new T.Mesh(o.geometry,monuments));
  else if(o.isInstancedMesh&&o.geometry.getAttribute('leaf')){
   // One cheap crown per nearby tree. Reuse placement, rotation and tint.
   const part=new T.InstancedMesh(crown,leaves,0);
   part.count=o.count;part.instanceMatrix=o.instanceMatrix;part.instanceColor=o.instanceColor;
   part.boundingSphere=o.boundingSphere;proxy.add(part);
  }
  else if(o.geometry.getAttribute('info')){
   const g=silhouette(o.geometry);
   if(g)proxy.add(new T.Mesh(g,blocks));
  }
 });
 const target=new T.WebGLRenderTarget(1,1,{depthBuffer:true,generateMipmaps:false});
 u.reflectionMap.value=target.texture;
 const oldColor=new T.Color(),size=new T.Vector2();
 const footprint=new T.Box3(),view=new T.Frustum(),vp=new T.Matrix4();
 let stamp=-Infinity,quality,lighting,passes=0;
 function invalidate(){stamp=-Infinity}
 function draw(camera,high,t){
  const p=camera.position;
  // Reflected geometry fades out before this inland cutoff, including the Bluffs.
  if(p.y>6500+Math.max(0,p.x*.62)||p.z<=lakeZ){
   u.reflecting.value=0;invalidate();return;
  }
  if(high===quality&&lighting===u.night.value&&t-stamp<(high?1/30:1/12))return;
  // Reflected geometry can only reach a water pixel between the object
  // and the mirrored eye. Cull when the entire footprint is off-screen.
  // In bad weather stop once its contrast is below one 8-bit colour step.
  const reach=Math.min(5200,2.5/Math.max(.00001,u.visibility.value));
  footprint.min.set(p.x-reach,p.y-reach,lakeZ);
  footprint.max.set(p.x+reach,p.y+reach,lakeZ);
  camera.updateMatrixWorld();
  view.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  if(!view.intersectsBox(footprint)){u.reflecting.value=0;invalidate();return}
  quality=high;lighting=u.night.value;stamp=t;
  renderer.getDrawingBufferSize(size);
  const scale=Math.min(1,(high?896:416)/Math.max(size.x,size.y));
  target.setSize(Math.max(1,Math.round(size.x*scale)),Math.max(1,Math.round(size.y*scale)));
  // Keep this matrix paired with the last image between updates.
  mirrorCamera(camera,mirror,u.reflectionMatrix.value);
  for(const part of proxy.children){
   const source=part.userData.vessels;
   if(source){
    part.count=source.count;part.visible=source.visible&&source.count>0;
    continue;
   }
   const sphere=part.boundingSphere??part.geometry.boundingSphere;
   const range=part.isInstancedMesh?Math.min(1280,reach):reach;
   part.visible=!sphere||sphere.center.distanceToSquared(mirror.position)<(range+sphere.radius)**2;
  }
  const previous=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
  renderer.getClearColor(oldColor);
  const shadowUpdate=renderer.shadowMap.needsUpdate;
  try{
   renderer.shadowMap.needsUpdate=false;
   renderer.setRenderTarget(target);renderer.setClearColor(0,0);renderer.render(proxy,mirror);
   u.reflecting.value=1;passes++;
  }finally{
   renderer.setRenderTarget(previous);renderer.setClearColor(oldColor,alpha);
   renderer.shadowMap.needsUpdate=shadowUpdate;
  }
 }
 return {draw,invalidate,target,get passes(){return passes}};
}
