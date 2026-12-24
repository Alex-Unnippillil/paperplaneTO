import * as T from 'three';
import {key} from './world.js';

// One instanced mesh per occupied cell. Trunks and deformed leaf clusters
// share geometry. Positions come from Toronto's treed-area polygons.
function crown(){
 const positions=[],colors=[],colour=new T.Color();
 const trunk=new T.CylinderGeometry(.036,.064,.57,5).rotateX(Math.PI/2).translate(0,0,.28).toNonIndexed();
 const leaves=new T.IcosahedronGeometry(1,1);
 const seed=(x,y,z)=>Math.sin(13*x+7*y+4*z)*Math.cos(5*z-3*y);
 for(const shape of [trunk,leaves]){
  const a=shape.getAttribute('position');
  for(let i=0;i<a.count;i++){
   const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
   if(shape===trunk){positions.push(x,y,z);colour.setRGB(.14,.066,.037)}
   else{
    const s=seed(x,y,z),r=.96+.235*s;
    positions.push(x*r,y*r,.643+.39*z*r);
    colour.setRGB(.067,.15,.039).multiplyScalar((.71+.46*z)*(.91+.41*s));
   }
   colors.push(colour.r,colour.g,colour.b);
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
 return geometry;
}

export function trees(bytes,atlas,scene){
 if(!bytes.length || bytes.length%8)throw Error('Invalid canopy layer');
 const sites=new Int32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
 const cells=new Map(),geometry=crown();
 const foliage=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const limit={value:2450};
 foliage.onBeforeCompile=shader=>{
  shader.uniforms.extent=limit;
  shader.fragmentShader='varying vec3 twig;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   float leafScale=1.-smoothstep(35.,460.,1./gl_FragCoord.w);
   vec3 f=twig*14.;
   float leafNoise=sin(f.x+sin(f.z))*cos(f.y+sin(f.x*.61));
   float clusters=sin(f.x*.42+f.z*.33+leafNoise);
   diffuseColor.rgb*=.97+.14*clusters+leafNoise*.27*leafScale;
  `);
  shader.vertexShader='varying vec3 twig;uniform float extent;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   twig=position;
   float d=distance(cameraPosition,instanceMatrix[3].xyz);
   transformed*=1.-smoothstep(extent-750.,extent,d);
  `);
 };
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
   const rad=2.35+s*2.2;
   dummy.scale.set(rad,rad*(.67+r*.51),6+s*5+r*4);
   dummy.rotation.z=r*6.28;dummy.position.set(x,y,atlas.alt(x,y)-.45);dummy.updateMatrix();
   part.setMatrixAt(i,dummy.matrix);
   part.setColorAt(i,tone.setRGB(.52+r*.52,.52+s*.38,.63+r*.32));
  }
  part.computeBoundingSphere();part.receiveShadow=true;part.visible=false;
  scene.add(part);parts.push(part);
 }
 return (x,y,high)=>{
  limit.value=high?2900:1790;
  for(const part of parts){
   const {center:c,radius:r}=part.boundingSphere,d=Math.hypot(c.x-x,c.y-y)-r;
   part.visible=d<limit.value+150;
   part.castShadow=high&&d<1750;
  }
 };
}
