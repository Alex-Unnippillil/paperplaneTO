import {walkShader} from './sidewalks.js';
import * as T from 'three';

import {surveyShader,surveyUniforms} from './survey.js';
import {facade,terminalFacade} from './architecture.js';
import {roadShader} from './traffic.js';
import {lakeZ} from './harbor.js';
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
const pt='varying vec3 vWorld; varying vec3 kind; varying float streetHeight; flat varying float wallFamily;';
const fx=`
uniform vec3 lightDir;
uniform vec3 skyCol;
uniform vec3 hazeCol;
uniform float night;
uniform float wet;
uniform float rain;
uniform float cloud;
uniform sampler2D aerial;
uniform sampler2D regional;
uniform sampler2D detailed;
uniform sampler2D nextPhoto;
uniform int photoSlot;
uniform float photoMix;
uniform vec4 photoBounds;
uniform vec2 transition;
uniform vec4 dtBounds;
uniform vec4 areaBounds;
`+pt+noise+`
vec3 photo(sampler2D source,int slot,vec2 uv,vec2 dx,vec2 dy) {
  vec3 color=textureGrad(source,uv,dx,dy).rgb;
  if(photoSlot==slot)color=mix(color,textureGrad(nextPhoto,uv,dx,dy).rgb,photoMix);
  return color;
}
vec3 baseOrtho(vec2 xy,vec2 dx,vec2 dy) {
  // Take explicit gradients before branching so the seam bands retain
  // anisotropic filtering. Most pixels require just one photograph.
  vec2 ds=dtBounds.zw-dtBounds.xy,rs=areaBounds.zw-areaBounds.xy,fs=photoBounds.zw-photoBounds.xy;
  vec2 local=(xy-dtBounds.xy)/ds;
  float d=min(min(local.x,local.y),min(1.-local.x,1.-local.y));
  vec2 fine=(xy-photoBounds.xy)/fs;
  float margin=min(min(fine.x,fine.y),min(1.-fine.x,1.-fine.y));
  vec3 island=vec3(0.);
  if(margin>.002)island=photo(detailed,3,fine,dx/fs,dy/fs);
  if(margin>=.049)return island;
  vec3 base=vec3(0.);
  if(d<.052)base=photo(regional,2,(xy-areaBounds.xy)/rs,dx/rs,dy/rs);
  if(d>0.)base=mix(base,photo(aerial,1,local,dx/ds,dy/ds),smoothstep(0.,.052,d));
  return mix(base,island,smoothstep(.002,.049,margin));
}
`+surveyShader;
const frag=`
vec3 veye=normalize(cameraPosition-vWorld);
float dRange=length(vWorld-cameraPosition);
float K=kind.x;float seed=kind.y;
vec3 luminous=vec3(0.);
if(K>10.){
  K-=10.;
  // Interleaved noise in pixel coordinates avoids sorting transparent
  // windows and retains full depth precision through the transition band.
  float weight=smoothstep(transition.x-transition.y,transition.x,distance(vWorld.xy,cameraPosition.xy));
  float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(noise<weight)discard;
}
// Sample once for all receiving surfaces. Compute gradients outside the
// material branch, including on pixels bordering a roof or a road.
vec2 dxMap=dFdx(vWorld.xy),dyMap=dFdy(vWorld.xy);
vec3 aerialColor=vec3(0.);
if(K>1.5&&K<6.5&&abs(K-5.)>.5)aerialColor=ortho(vWorld.xy,dxMap,dyMap);
// Each wall has one material. Perspective interpolation can flip a
// half-step rounding tie and change a whole window's blind pattern.
if(K<1.5)seed=wallFamily;
if(K<1.5&&seed>.505&&seed<.535){
  ${terminalFacade}
} else if(K<1.5){
  seed=floor(seed*16384.+.5)/16384.;
  ${facade}
} else if(K<2.5){
  vec3 membrane=mix(vec3(.105,.119,.135),vec3(.37,.355,.33),seed);
  diffuseColor.rgb=mix(membrane,aerialColor,.54);
  if(seed>.505&&seed<.535)diffuseColor.rgb=mix(vec3(.277,.30,.319),aerialColor,.27);
  // Rain-darkened seams in membrane roofs, antialiased in world metres.
  vec2 panel=vWorld.xy/vec2(3.6,6.)+seed*27.;
  vec2 width=max(fwidth(panel),vec2(.006));
  vec2 seams=1.-smoothstep(vec2(0.),width+.009,abs(fract(panel)-.5));
  float detail=1.-smoothstep(.09,.38,max(width.x,width.y));
  diffuseColor.rgb*=1.-(.18+.11*wet)*max(seams.x,seams.y)*detail;
  // Small rooftop mechanical bays follow the downtown grid. Relief is
  // baked into the colour so it does not change the collision surface.
  vec2 roofUV=mat2(.951,-.309,.309,.951)*vWorld.xy+seed*437.;
  vec2 px=fwidth(roofUV);
  float clarity=1.-smoothstep(.28,1.31,max(px.x,px.y));
  if(clarity>0.&&seed>.5){
   vec2 unit=mod(roofUV,vec2(13.,11.))-vec2(6.5,5.5);
   float chance=rnd(floor(roofUV/vec2(13.,11.)));
   float aa=max(.035,max(px.x,px.y)*.65);
   vec2 box=abs(unit)-vec2(2.18,1.13);
   float rim=max(box.x,box.y);
   float fan=length(vec2(abs(unit.x)-1.02,unit.y));
   float cap=1.-smoothstep(.72-aa,.75+aa,fan);
   float rimLight=1.-smoothstep(.03,.08+aa,abs(fan-.8));
   vec3 metal=mix(vec3(.39,.42,.44),vec3(.053,.065,.071),cap)+rimLight*.13;
   float mask=step(.67,chance)*clarity;
   diffuseColor.rgb*=1.-mask*.52*(1.-smoothstep(-.1,.86+aa,rim));
   diffuseColor.rgb=mix(diffuseColor.rgb,metal,mask*(1.-smoothstep(-aa,aa,rim)));
  }
} else if(K<3.5){
  vec3 ground=aerialColor;
  vec2 footprint=fwidth(vWorld.xy);
  float px=max(footprint.x,footprint.y);
  float luma=dot(ground,vec3(.2126,.7152,.0722));
  ground=max(vec3(.007),mix(vec3(luma),ground,1.12)*1.07-.009);
  float detail=1.-smoothstep(.25,1.25,px);
  if(detail>0.){
   float grain=(fb(vWorld.xy*1.2)-.5)*.17;
   grain+=(fb(vWorld.xy*9.3)-.5)*.23*(1.-smoothstep(.025,.16,px));
   ground*=1.+detail*grain;
   // Oblique roofs in the ortho spill onto the courtyards between office
   // blocks. Resolve exposed ground into paving on the Financial District
   // grid near street level. Retain grass, shade variation and tree beds.
   vec2 block=mat2(.954,-.3,.3,.954)*(vWorld.xy-vec2(480.,659.));
   float plaza=1.-smoothstep(0.,46.,max(abs(block.x)-184.,abs(block.y)-222.));
   plaza*=(1.-smoothstep(58.,168.,dRange))*(1.-smoothstep(.012,.06,ground.g-max(ground.r,ground.b)));
   if(plaza>.001){
    vec2 slab=block/vec2(1.48,.74);
    vec2 gap=min(fract(slab),1.-fract(slab));
    vec2 aa=max(vec2(.008),(abs(dxMap)+abs(dyMap))/vec2(1.48,.74));
    vec2 joint=(1.-smoothstep(vec2(0.),aa+.008,gap))*min(vec2(1.),.046/aa);
    float bevel=1.-max(joint.x,joint.y)*.37;
    float band=mod(floor(slab.x),6.)==0.?.74:1.;
    vec3 stone=mix(vec3(.202,.183,.164),vec3(.297,.288,.273),rnd(floor(slab)));
    ground=mix(ground,stone*band*bevel*(1.+grain),.87*plaza);
   }
  }
  diffuseColor.rgb=ground*vec3(.99,1.035,1.01)+vec3(.004,.005,.004);
} else if(K<4.5){
  diffuseColor.rgb=mix(aerialColor,vec3(.075,.177,.056),.4);
  // Grass and small patches of dry soil disappear into the aerial layer
  // at distance. Mottle in metres, never in screen coordinates.
  float nearby=streetDetail*(1.-smoothstep(45.,146.,dRange));
  if(nearby>.001){
   vec2 pixel=abs(dxMap)+abs(dyMap);
   float px=max(pixel.x,pixel.y);
   float meadow=fb(vWorld.xy*.387);
   float tuft=fb(vWorld.xy*vec2(8.,5.2));
   float grass=rnd(floor(vWorld.xy*21.))-.5;
   float lawn=smoothstep(-.009,.064,aerialColor.g-aerialColor.r);
   float lines=sin(dot(vWorld.xy,vec2(1.87,-.48)));
   float density=.31*(meadow-.5)+.39*(tuft-.47)*(1.-smoothstep(.06,.23,px));
   density+=.52*grass*(1.-smoothstep(.019,.064,px));
   diffuseColor.rgb*=1.+nearby*(density+.061*lawn*lines);
   diffuseColor.rgb+=vec3(.041,.025,.008)*nearby*(1.-smoothstep(.19,.54,meadow))*lawn;
  }
} else if(K<5.5){
  diffuseColor.rgb=vec3(.028,.106,.15);
} else if(K<6.5){
  ${roadShader}
} else if(K>8.5){
  ${walkShader}
} else {
  diffuseColor.rgb=K<7.5?vec3(.37,.287,.19):vec3(.133,.113,.087);
}
`;
export function environment(scene,render,route,tile,city,islands){
 const sun=new T.DirectionalLight(0xffe0bc,2.22),fill=new T.HemisphereLight(0xc7e6ff,0xffd8be,1.31);
 sun.castShadow=true;sun.shadow.mapSize.setScalar(2048);
 Object.assign(sun.shadow.camera,{near:10,far:4800,left:-1350,right:1350,top:1350,bottom:-1350});sun.shadow.camera.updateProjectionMatrix();
 sun.shadow.normalBias=.79;sun.shadow.bias=-.00014;
 fill.position.set(0,0,1);scene.add(sun,sun.target,fill);
 const uniforms={...surveyUniforms(),lightDir:{value:new V()},skyCol:{value:new T.Color()},hazeCol:{value:new T.Color()},night:{value:0},clock:{value:0},
  rain:{value:0},wind:{value:0},wet:{value:0},cloud:{value:0},visibility:{value:.000226},
  reflectionMap:{value:null},reflectionMatrix:{value:new T.Matrix4()},reflecting:{value:0},
  nextPhoto:{value:null},photoSlot:{value:0},photoMix:{value:0},
  transition:{value:new T.Vector2(3350,850)},detailed:{value:islands},photoBounds:{value:new T.Vector4(...route.detail)},aerial:{value:tile},regional:{value:city},dtBounds:{value:new T.Vector4(...route.ortho)}, areaBounds:{value:new T.Vector4(...route.regional)}};
 const material=new T.MeshLambertMaterial({side:T.DoubleSide});
 material.onBeforeCompile=sh=>{
   Object.assign(sh.uniforms,uniforms);
   sh.vertexShader=('attribute vec3 info; '+pt+'\n'+sh.vertexShader).replace('#include <begin_vertex>','#include <begin_vertex>\n vWorld=position;kind=info; streetHeight=position.z-floor(info.y)*.25; wallFamily=fract(info.y);');
   // Use radial haze so that changing the view direction cannot expose
   // tiles that were culled at the edge of the forecast visibility.
   sh.vertexShader=sh.vertexShader.replace('#include <fog_vertex>',`
    #ifdef USE_FOG
      vFogDepth=length(mvPosition.xyz);
    #endif`);
   sh.fragmentShader=(fx+sh.fragmentShader).replace('#include <color_fragment>',frag)
    .replace('#include <opaque_fragment>',`if(K<1.5)outgoingLight+=diffuseColor.rgb*.095+luminous;
    if(wet>.002&&dRange<2200.&&K>1.5&&(K<7.5||K>8.5)&&abs(K-4.)>.5&&abs(K-5.)>.5){
     float patchiness=.37+.63*smoothstep(.19,.74,fb(vWorld.xy*.081));
     float film=wet*patchiness*(1.-smoothstep(370.,2200.,dRange));
     float grazing=pow(1.-abs(veye.z),3.);
     float highlight=pow(max(0.,dot(reflect(-veye,vec3(0.,0.,1.)),lightDir)),44.);
     outgoingLight=mix(outgoingLight,outgoingLight*.65+hazeCol*(.043+.25*grazing)+
         vec3(1.,.81,.59)*highlight*.32*(1.-cloud),film);
    }
    #include <opaque_fragment>`);
 };
 // A clipped, kilometre-wide lake quad used to intermittently disappear:
 // rounding on its near-plane intersections could send the far-depth
 // corners outside the clip volume. One clip-space triangle now covers
 // every unoccupied sample, including banked views and the horizon.
 const background=new T.BufferGeometry();
 background.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0],3));
 const sky=new T.Mesh(background,new T.ShaderMaterial({
  depthFunc:T.LessEqualDepth,depthWrite:false,uniforms,
  vertexShader:`
   varying vec3 sight;
   void main(){
    sight=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);
    gl_Position=vec4(position.xy,1.,1.);
   }`,
  fragmentShader:`
  varying vec3 sight;
  uniform vec3 lightDir,skyCol,hazeCol;
  uniform float clock,night,visibility,rain,wind,cloud,reflecting;
  uniform sampler2D reflectionMap;
  uniform mat4 reflectionMatrix;
  const float lakeZ=${lakeZ};
  `+noise+`
  vec3 skyColor(vec3 d){
   float a=max(d.z,0.);float s=max(dot(lightDir,d),0.);
  vec3 color=mix(hazeCol,skyCol,pow(min(a*1.36,1.),.52));
  float cover=0.;
  if(a>.005){
   vec2 u=d.xy/(a+.065)-vec2(.88,-.47)*clock*.005;
   float w=.56*fb(u*1.8)+.26*fb(u*4.6)+.13*fb(u*12.4)+.05*fb(u*35.);
   cover=smoothstep(.5,.79,w)*smoothstep(.01,.18,a);
   vec3 edge=vec3(1.,.82,.57)*pow(s,8.)*(1.-night);
   vec3 lit=mix(hazeCol,vec3(1.,.92,.8),.32)+edge*(1.-cover);
   color=mix(color,lit*(1.-.17*cover),cover*.73);
   if(cloud>.001){
    float lower=fb(3.*u-vec2(clock*.012,0.))*.61+fb(9.*u)*.27+fb(23.*u)*.12;
    vec3 grey=mix(skyCol*.56,hazeCol*1.12,smoothstep(.23,.78,w*.65+lower*.35));
    color=mix(color,grey,cloud*smoothstep(.005,.17,a));
   }
  }
  color+=vec3(1.,.57,.235)*(1.-cloud)*(1.-.76*cover)*(.54*pow(s,7.)+.96*pow(s,90.)+5.*smoothstep(.99985,.999995,s))*(1.-night);
   return color;
  }
  vec2 impacts(vec2 p){
    vec2 cell=floor(p),uv=fract(p);
    float seed=rnd(cell);
    float age=fract(clock*2.2+seed*18.);
    vec2 off=uv-(.34+.32*vec2(seed,rnd(cell+.47)));
    float len=length(off);
    float wave=(len-age*.31)*64.;
    return off/max(.001,len)*sin(wave)*exp(-wave*wave*.035)*age*(1.-age)*4.;
  }

  vec3 lakeColor(vec3 ray){
    vec3 eye=-ray;
    float dist=max(.001,cameraPosition.z-lakeZ)/max(1.e-7,-ray.z);
    // Clamp the ray before reconstructing XY. Even at a grazing angle the
    // noise and derivative functions only see coordinates within the map.
    vec3 vPos=cameraPosition+ray*min(dist,18000.);
    vec2 q=vPos.xy*vec2(.055,.145);
    float footprint=length(fwidth(q));

    float t=clock*.21;
    // Attenuate each band separately when it no longer spans a pixel.
    float broad=1.-smoothstep(.32,1.2,footprint);
    float mid=1.-smoothstep(.28,1.1,footprint*2.4);
    float a=.75+(fb(q+vec2(t,.1*t))-.5)*broad+.5*(fb(q*2.4-t)-.5)*mid;
    float fine=1.-smoothstep(280.,1830.,dist);
    float filterWeight=fine*(1.-smoothstep(.18,1.,footprint*5.2));
    float ripple=filterWeight>.001?(fb(q*5.2+vec2(-t,1.14*t))-.5)*filterWeight:0.;
    float swell=.5+(fb(q*.31+t*.2)-.5)*(1.-smoothstep(1.,4.,footprint));
    float swellSlope=sin(q.x*.77+q.y*.36+t+5.*swell)*.022*(1.-smoothstep(.9,3.,footprint));
    float atten=1.-smoothstep(990.,6900.,dist);
    vec2 longWaves=vec2((a-.75)*.065+ripple*.105+swellSlope,(fb(q*.77+t)-.5)*.13*broad+ripple*.19);
    vec2 fan=mat2(.8,-.6,.6,.8)*vPos.xy;
    vec2 flow=fan*vec2(.39,.89)+vec2(a*1.8-t,swell*2.+t*2.1);
    float chopWeight=fine*(1.-smoothstep(.18,1.1,length(fwidth(flow))));
    if(dist*visibility>3.6)return hazeCol;
    vec2 chop=chopWeight>.001?vec2(fb(flow),fb(flow.yx*.72+vec2(t,0.)))-.5:vec2(0.);
    vec2 slope=(longWaves+chop*.072*chopWeight)*(.66+.76*wind);
    if(rain>.01&&dist<135.)slope+=.13*rain*impacts(vPos.xy*1.58)*(1.-smoothstep(28.,135.,dist))*filterWeight;
    vec3 norm=normalize(vec3(slope*(.13+.87*atten),1.));
    vec3 r=reflect(-eye,norm);float s=max(dot(lightDir,r),0.);
    // Fresnel is bounded at grazing angles. Broaden the sun glint as
    // unresolved capillary waves contribute to surface roughness.
    float f=pow(1.-clamp(dot(eye,norm),0.,1.),4.);
    float gloss=.55+.45*broad-.27*wind;
    vec3 depth=vec3(.006,.066,.083)*(.79+swell*.26+a*.12)*(1.-night*.68)*(1.-rain*.39);
    vec3 horizon=mix(hazeCol,skyCol,smoothstep(.0,.72,r.z)*.8);
    if(r.z>.02){
     vec2 direction=r.xy/(r.z+.065)-vec2(.88,-.47)*clock*.005;
     float cover=fb(direction*1.8)*.68+fb(direction*4.6)*.32;
     vec3 cloudColor=mix(mix(hazeCol,vec3(1.,.92,.8),.3),skyCol*.65,cloud);
     horizon=mix(horizon,cloudColor,smoothstep(.46,.79,cover)*smoothstep(.02,.24,r.z)*.42);
    }
    if(reflecting>.5&&dist<5200.){
     vec4 clip=reflectionMatrix*vec4(vPos,1.);
     vec2 uv=clip.xy/max(.001,clip.w)*.5+.5;
     vec2 border=min(uv,1.-uv);
     float edge=smoothstep(0.,.038,min(border.x,border.y))*step(.01,clip.w);
     // Distortion follows camera axes when banking around the harbour.
     vec2 delta=(mat3(viewMatrix)*vec3(norm.xy,0.)).xy*(.068+.091*f);
     delta.y+=norm.y*.068;
     vec4 mirror=texture2D(reflectionMap,uv+delta);
     mirror=.5*mirror+.25*(texture2D(reflectionMap,uv+delta*.67)+texture2D(reflectionMap,uv+delta*1.28));
     horizon=horizon*(1.-edge*mirror.a)+mirror.rgb*edge;
    }
    vec3 water=mix(depth,horizon,.057+.81*f);
    if(s>.85)water+=vec3(1.,.67,.33)*(gloss*(pow(s,185.*gloss)*.8+pow(s,700.*gloss)*2.4))*(1.-night)*(1.-cloud);
    water=mix(water,hazeCol,1.-exp(-pow(dist*visibility*.81,2.)));
    return water;
  }
  void main(){
   vec3 ray=normalize(sight);
   vec3 color=ray.z<0.?lakeColor(ray):skyColor(ray);
   gl_FragColor=vec4(color,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`}));
 sky.frustumCulled=false;sky.renderOrder=50;scene.add(sky);
 const baseSky=new T.Color(),baseHaze=new T.Color(),baseFog=new T.Color(),storm=new T.Color();
 let sunPower,fillPower;
 scene.fog=new T.FogExp2(0xe5dcd2,.000226);
 function setTime(i){
  last.set(1e6,1e6,0);
  const [haze,blue,dir,tint,intens,env]=[
   [0xffd9b4,0x145db2,[-.68,.74,.43],0xffd1a1,3.02,1.54],
   [0xc8e1f3,0x2767ad,[.55,-.48,.86],0xfff1d5,2.51,1.68],
   [0x956780,0x17274b,[-.8,.35,.19],0xfa9564,.76,.65]
  ][i];
  baseSky.setHex(blue);baseHaze.setHex(haze);uniforms.lightDir.value.set(...dir).normalize();uniforms.night.value=i===2?1:0;
  // Fog follows tone mapping in Three. Match the ACES horizon at exposure 1.1.
  baseFog.setHex([0xe5d9cb,0xd3dce1,0xaa7492][i]);fillPower=env;sun.color.setHex(tint);sunPower=intens;
 }
 const last=new V(1e6,1e6,0);
 setTime(0);
 function update(p,t,weather){
  const {rain,mist,wet,gust}=weather;
  const night=uniforms.night.value,cloud=Math.min(1,mist*.71+rain*.77);
  uniforms.rain.value=rain;uniforms.wind.value=gust;uniforms.wet.value=wet;uniforms.cloud.value=cloud;
  sun.intensity=sunPower*(1.-.91*cloud);
  fill.intensity=fillPower*(1.+mist*.26-rain*.24);
  uniforms.skyCol.value.copy(baseSky).lerp(storm.setHex(night?0x202c44:0x58697a),cloud);
  uniforms.hazeCol.value.copy(baseHaze).lerp(storm.setHex(night?0x6b6283:0xcbd9df),cloud)
   .lerp(storm.setHex(night?0x434b63:0x8598a9),rain);
  scene.fog.color.copy(baseFog).lerp(storm.setHex(night?0x736683:0xd4dbdf),cloud)
   .lerp(storm.setHex(night?0x454f65:0xa3b3be),rain);
  scene.fog.density=uniforms.visibility.value=.000226+mist*.00074+rain*.00028;

  uniforms.clock.value=t;
  if(p.distanceTo(last)>220){
   // Snap the light-space origin to whole texels so the cached shadow
   // does not shimmer as the orthographic frustum follows the plane.
   render.shadowMap.needsUpdate=true;last.copy(p);
   const dir=uniforms.lightDir.value,axis=new V(0,0,1).cross(dir).normalize(),up=dir.clone().cross(axis);
   const size=2700/sun.shadow.mapSize.x,centre=new V(p.x,p.y,130);
   for(const basis of [axis,up]){
    const d=centre.dot(basis);centre.addScaledVector(basis,Math.round(d/size)*size-d);
   }
   sun.shadow.camera.up.set(0,0,1);
   sun.target.position.copy(centre);sun.position.copy(centre).addScaledVector(dir,2350);
  }
 }
 return {material,setTime,update,uniforms,transition:uniforms.transition.value};
}
export function landmarks(bytes,scene){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=v.getUint32(0,true),pos=new Float32Array(n*9),col=new Float32Array(n*9);
 const colors=[0,0xd7d1c4,0x7c8281,0x243747,0xe2442b,0xf4f3ec,0x294e7b,0xb5c0c7,0x7e907d].map(x=>new T.Color(x));
 if(4+37*n!==bytes.length)throw Error('Invalid landmark geometry');
 for(let i=0;i<n;i++){const k=4+i*37,t=colors[bytes[k]];for(let a=0;a<9;a++)pos[i*9+a]=v.getFloat32(k+1+4*a,true);for(let j=0;j<3;j++)t.toArray(col,i*9+3*j)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('color',new T.BufferAttribute(col,3));g.computeVertexNormals();
 const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.64}));
 mesh.userData.reflect=true;mesh.receiveShadow=mesh.castShadow=true;scene.add(mesh);return pos;
}
export function airplane(){
 // Separate vertices preserve each fold normal while all paper and ink
 // colours share one draw call and one shader variant.
 const points=[],colors=[],indices=[],ink=new T.Color();
 function sheet(pts,col){
  const start=points.length/3;
  ink.setHex(col);
  for(const point of pts){points.push(...point);colors.push(ink.r,ink.g,ink.b)}
  indices.push(start,start+1,start+2);
  if(pts.length===4)indices.push(start,start+2,start+3);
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
 // A small printed maple leaf on the starboard wing. Lay its triangles
 // directly along the slope of the paper, in the same batch as the folds.
 const stamp=(x,y)=>{
  const u=1.29+x*.214,v=-1.19+y*.235;
  return [u,v,.11+.0545*u+.0036*(v-2.95)+.009];
 };
 const leaf=[[0,1],[.18,.58],[.39,.68],[.29,.03],[.67,.43],[.69,.24],[1,.29],[.89,-.07],[1,-.13],[.44,-.54],[.5,-.7],[.045,-.63],[.06,-1]];
 for(const side of [-1,1]){
  for(let i=1;i<leaf.length;i++){
   const a=leaf[i-1],b=leaf[i];
   sheet([stamp(0,-.24),stamp(side*a[0],a[1]),stamp(side*b[0],b[1])],0xdd4827);
  }
 }
 sheet([stamp(-.06,-1),stamp(.06,-1),stamp(0,-.24)],0xdd4827);
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geo.setIndex(indices);geo.computeVertexNormals();
 const paper=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.86});
 paper.onBeforeCompile=sh=>{
  sh.vertexShader='varying vec3 paper;\n'+sh.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\n paper=position;');
  sh.fragmentShader=('varying vec3 paper;\n'+noise+sh.fragmentShader)
   .replace('#include <color_fragment>',`
    #include <color_fragment>
    float seam=abs(paper.x)-.374*(2.95-paper.y);
    float crease=exp(-abs(seam)*24.);
    float keel=exp(-abs(paper.x)*5.);
    float grain=fb(paper.xy*vec2(92.,54.))-.5;
    diffuseColor.rgb*=1.-.12*crease-.13*keel+.035*grain;
   `).replace('#include <emissivemap_fragment>',
    '#include <emissivemap_fragment>\n totalEmissiveRadiance+=diffuseColor.rgb*.13;');
 };
 const model=new T.Mesh(geo,paper);
 model.receiveShadow=true;
 return model;
}
export function course(route,scene){
 const outside=new T.TorusGeometry(route.radius,2.15,8,96);
 const inside=new T.TorusGeometry(route.radius-3,.57,6,88);
 const mark=new T.BoxGeometry(2,7,3),transform=new T.Matrix4();
 return route.gates.map((g,i)=>{
  const ring=new T.Group(),v=new V(...g);
  const from=new V(...(route.gates[i-1]||route.start)),to=new V(...(route.gates[i+1]||g));
  ring.position.copy(v);ring.quaternion.setFromUnitVectors(new V(0,0,1),to.sub(from).normalize());
  const mat=new T.MeshBasicMaterial({color:0xff622c,transparent:true,fog:false});
  const rim=new T.Mesh(outside,mat);
  const tick=new T.MeshBasicMaterial({color:0xfff7d6,transparent:true,fog:false});
  const markings=new T.InstancedMesh(mark,tick,12);
  for(let k=0;k<12;k++){
   const ang=k*Math.PI/6;
   transform.makeRotationZ(ang).setPosition(Math.cos(ang)*route.radius,Math.sin(ang)*route.radius,0);
   markings.setMatrixAt(k,transform);
  }
  ring.add(rim,new T.Mesh(inside,tick),markings);
  scene.add(ring);return {ring,mat,tick};
 });
}
