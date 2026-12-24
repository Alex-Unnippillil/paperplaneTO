import * as T from 'three';
import {key} from './world.js';

// Share indexed vertices within each limb and lobe. The cluster normals lean
// towards the crown envelope so adjacent lobes read as parts of one tree.
function crown(){
 const positions=[],normals=[],colors=[],leaves=[],indices=[];
 function vertex(p,n,color,leaf){
  positions.push(...p);normals.push(...n);colors.push(...color);leaves.push(leaf);
 }
 function limb(base,tip,width,sides){
  const first=leaves.length;
  for(let j=0;j<2;j++){
   for(let i=0;i<sides;i++){
    const a=i*Math.PI*2/sides,x=Math.cos(a),y=Math.sin(a),r=width*(j ? .47 : 1);
    const [u,v,z]=j?tip:base;
    vertex([u+x*r,v+y*r,z],[x,y,0],[.115,.068,.042],0);
    if(!j){
     const b=first+i,c=first+(i+1)%sides;
     indices.push(b,c,b+sides,c,c+sides,b+sides);
    }
   }
  }
 }
 limb([0,0,-.08],[.03,-.05,.68],.069,5);
 const ico=new T.IcosahedronGeometry(1,0),a=ico.getAttribute('position');
 for(let j=0;j<5;j++){
  const angle=2.91+j*1.6,top=j===4,reach=top ? .09 : .49;
  const cx=Math.cos(angle)*reach,cy=Math.sin(angle)*reach,cz=top ? .772 : .485+.048*j;
  if(!top)limb([0,0,.215+.036*j],[cx,cy,cz],.038,3);
  const seen=new Map();
  for(let i=0;i<a.count;i++){
   const x=a.getX(i),y=a.getY(i),z=a.getZ(i),id=[x,y,z].join('/');
   if(!seen.has(id)){
    seen.set(id,leaves.length);
    const s=Math.sin(x*13+y*7+z*4+j*37),r=(top ? .72 : .61)*(1+.16*s);
    const u=cx+r*x,v=cy+r*y,h=cz+.265*z*(1+.21*s);
    const normal=new T.Vector3(x+u*.67,y+v*.67,z+(h-.6)*1.7).normalize();
    const c=(.46+h*.9+z*.16)*(.97+.25*s);
    vertex([u,v,h],normal,[.076*c,.163*c,.038*c],1);
   }
   indices.push(seen.get(id));
  }
 }
 ico.dispose();
 const geometry=new T.BufferGeometry();
 geometry.setIndex(indices);
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geometry.setAttribute('leaf',new T.Float32BufferAttribute(leaves,1));
 return geometry;
}

// A tile of small overlapping leaf sprays. Mip filtering carries the average
// density into the distance instead of shimmering as individual leaves shrink.
function sprays(){
 const n=128,bytes=new Uint8Array(n*n*2);
 let state=371;
 const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
 for(let i=0;i<1330;i++){
  const coarse=i>=1150,radius=coarse?15:5;
  const x=rand()*n,y=rand()*n,a=rand()*Math.PI,u=Math.cos(a),v=Math.sin(a);
  const size=(1.8+rand()*2.7)*(coarse?3:1),shade=85+170*rand();
  for(let j=-radius;j<=radius;j++)for(let k=-radius;k<=radius;k++){
   const d=Math.hypot((j*u+k*v)/size,(j*v-k*u)*2/size);
   if(d<1){
    const index=((Math.floor(x)+j+n)%n)+((Math.floor(y)+k+n)%n)*n;
    bytes[index*2+(coarse?1:0)]=shade*(1-.35*d*d);
   }
  }
 }
 const tex=new T.DataTexture(bytes,n,n,T.RGFormat);
 tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
 return tex;
}

function canopyMaterials(weather,extent,eye){
 const uniforms={
  treeTime:weather.clock,treeWet:weather.wet??weather.rain,treeWind:weather.wind,
  treeSun:weather.lightDir,treeNight:weather.night,treeExtent:extent,treeEye:eye,
  treeMap:{value:sprays()}
 };
 const foliage=new T.MeshLambertMaterial({vertexColors:true});
 const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
 // Both passes use the flight camera, including when the active camera is a
 // shadow or lake reflection camera. Keep wind, fading and cutouts identical.
 const shared=`
  varying vec4 vTwig;
  varying vec3 vBlend;
  varying vec2 vFacing;
  uniform float treeWet;
 `;
 for(const mat of [foliage,depth])mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=shared+`
   attribute float leaf;
   uniform float treeTime,treeWind,treeExtent;
   uniform vec3 treeEye;
  `+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vec3 root=instanceMatrix[3].xyz;
   float range=distance(treeEye.xy,root.xy);
   float phase=dot(root.xy,vec2(.088,-.047))-treeTime*2.15;
   float gust=sin(phase)+.37*sin(phase*1.71+root.y*.18);
   float height=max(position.z,0.);
   float flutter=leaf*(1.-smoothstep(50.,260.,range))*sin(treeTime*6.7+root.x+position.x*5.+height*9.);
   vec2 drift=vec2(.88,-.47)*(.025+.29*treeWind)*height*height*(.74+.72*gust+.21*flutter);
   vec2 ax=instanceMatrix[0].xy,ay=instanceMatrix[1].xy;
   transformed.xy+=vec2(dot(drift,ax)/dot(ax,ax),dot(drift,ay)/dot(ay,ay));
   transformed.z+=.004*flutter*treeWind;
   transformed*=1.-smoothstep(treeExtent*.72,treeExtent,range);
   vTwig=vec4(position*vec3(1.,1.,3.)+fract(root*.113),leaf);
   vBlend=normal*normal;
   vec3 canopyNormal=vec3(normalize(ax)*normal.x+normalize(ay)*normal.y,normal.z);
   vec3 toEye=treeEye-(instanceMatrix*vec4(transformed,1.)).xyz;
   vFacing=vec2(dot(canopyNormal,normalize(toEye)),1.-smoothstep(38.,200.,range));
  `);
  shader.fragmentShader=shared+`
   uniform sampler2D treeMap;
   uniform vec3 treeSun;
   uniform float treeNight;
  `+shader.fragmentShader.replace('#include <alphatest_fragment>',`
   #include <alphatest_fragment>
   vec2 spray=texture2D(treeMap,vTwig.yz).rg*vBlend.x
             +texture2D(treeMap,vTwig.xz).rg*vBlend.y
             +texture2D(treeMap,vTwig.xy).rg*vBlend.z;
   float density=dot(spray,vec2(.64,.36));
   float fringe=(1.-smoothstep(.10,.79,abs(vFacing.x)))*vFacing.y;
   if(vTwig.w>.5 && density<.21+.28*fringe)discard;
  `);
  if(mat===foliage)shader.fragmentShader=shader.fragmentShader
   .replace('#include <normal_fragment_begin>',`
    diffuseColor.rgb*=mix(1.,.33+1.37*density,vTwig.w)*(1.-treeWet*.23);
    #include <normal_fragment_begin>
   `).replace('#include <opaque_fragment>',`
    vec3 toLight=mat3(viewMatrix)*treeSun;
    vec3 eyeDir=normalize(vViewPosition);
    float rim=1.-clamp(dot(normal,eyeDir),0.,1.);
    float glow=smoothstep(-.18,.92,-dot(eyeDir,toLight))*rim;
    float sheen=pow(max(dot(reflect(-toLight,normal),eyeDir),0.),18.);
    outgoingLight+=vTwig.w*(1.-treeNight)*(
      diffuseColor.rgb*vec3(1.35,1.07,.49)*glow*(1.-.74*treeWet)
      +vec3(.082,.105,.13)*treeWet*(sheen+.25*rim*rim));
    #include <opaque_fragment>
   `);
 };
 return {foliage,depth};
}

export function trees(bytes,atlas,scene,weather){
 if(!bytes.length || bytes.length%8)throw Error('Invalid canopy layer');
 const sites=new Int32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
 const cells=new Map(),geometry=crown(),limit={value:2450},pilot=new T.Vector3(),eye={value:pilot};
 const {foliage,depth}=canopyMaterials(weather,limit,eye);
 const dummy=new T.Object3D(),tone=new T.Color(),parts=[];
 for(let i=0;i<sites.length;i+=2){
  const x=sites[i]/10,y=sites[i+1]/10,id=key(Math.floor(x/1000),Math.floor(y/1000));
  if(!cells.has(id))cells.set(id,[]);
  cells.get(id).push([x,y]);
 }
 for(const points of cells.values()){
  const part=new T.InstancedMesh(geometry,foliage,points.length);
  for(let i=0;i<points.length;i++){
   const [x,y]=points[i];
   const r=Math.abs(Math.sin(x*2.6+y*.72)*17)%1,s=Math.abs(Math.sin(y*2.1-x*.53)*531)%1;
   const tint=Math.abs(Math.sin(x*.73+y*.13)*111)%1,rad=2.3+s*2.55;
   dummy.scale.set(rad,rad*(.69+r*.48),6+s*6+r*4.5);
   dummy.rotation.z=r*6.28;dummy.position.set(x,y,atlas.alt(x,y)-.45);dummy.updateMatrix();
   part.setMatrixAt(i,dummy.matrix);
   part.setColorAt(i,tone.setRGB(.51+tint*.6,.53+s*.32+tint*.15,.83-tint*.29));
  }
  part.computeBoundingSphere();part.boundingSphere.radius+=2;
  part.customDepthMaterial=depth;part.receiveShadow=true;part.visible=false;
  scene.add(part);parts.push(part);
 }
 return (x,y,high,cameraPosition)=>{
  eye.value=cameraPosition??pilot.set(x,y,0);
  limit.value=high?2900:1790;
  for(const part of parts){
   const {center:c,radius:r}=part.boundingSphere,d=Math.hypot(c.x-x,c.y-y)-r;
   // Allow one coarse streaming tick plus the full chase camera arm beyond fade-out.
   part.visible=d<limit.value+180;
   part.castShadow=high; // Let the shadow frustum cull cells as the sun turns.
  }
 };
}
