import * as T from 'three';
import {kerbModel} from './street-props.js';
import {streetSigns} from './street-signs.js';

// Coordinates in a street section: +x along the kerb, +y away from
// traffic, z above the sidewalk. Lens codes 1..3 denote red/amber/green,
// 4 is a lit timetable and 5 is the leaf canopy.
function model(kind){
 const pos=[],rgb=[],fx=[],indices=[],ink=new T.Color(),leaves=[];
 function face(color,lens,a,b,c,d){
  const n=fx.length;
  ink.setHex(color);
  for(const point of d?[a,b,c,d]:[a,b,c]){
   pos.push(...point);rgb.push(ink.r,ink.g,ink.b);fx.push(lens);
  }
  indices.push(n,n+1,n+2);
  if(d)indices.push(n,n+2,n+3);
 }
 function box(x,y,z,w,d,h,color,lens=0){
  const l=x-w/2,r=x+w/2,b=y-d/2,t=y+d/2;
  const q=[[l,b,z],[r,b,z],[r,t,z],[l,t,z]],s=q.map(([a,b])=>[a,b,z+h]);
  for(let i=0;i<4;i++){const j=(i+1)%4;face(color,lens,q[i],q[j],s[j],s[i])}
  face(color,lens,...s);
  if(z>.05)face(color,lens,...q.reverse());
 }
 // Signal face points towards the intersection.
 function disc(x,y,z,r,color,lens=0){
  const rim=i=>[x,y+Math.cos(i*Math.PI/4)*r,z+Math.sin(i*Math.PI/4)*r];
  for(let i=0;i<8;i++)face(color,lens,[x,y,z],rim(i),rim(i+1));
 }
 const pole=0x6e7980,frame=0x32434a,silver=0xbcc7cd,yellow=0xffab22;
 function bench(x,y){
  for(const s of [-1,1])box(x+s*.76,y,-.25,.082,.39,.69,frame);
  for(let i=0;i<4;i++)box(x,y-.18+i*.12,.43,1.9,.101,.067,i%2?0x946345:0xac7e52);
  for(const s of [-1,1]){
   box(x+s*.76,y+.21,.38,.07,.07,.54,frame);
   box(x+s*.76,y-.18,.48,.06,.06,.22,frame);
   box(x+s*.76,y,.69,.06,.43,.05,frame);
  }
  for(let i=0;i<3;i++)box(x,y+.16,.56+i*.121,1.89,.052,.1,i%2?0xba9269:0xb17c50);
 }
 if(kind==='signals'){
  box(0,0,-.4,.32,.32,.98,frame);
  box(0,0,.58,.17,.17,6.3,pole);
  box(0,-2.31,6.58,.15,4.74,.15,silver);
  box(0,-4.23,5.10,.21,.68,1.52,0x292c30);
  box(.117,-4.23,5.12,.036,.64,1.48,yellow);
  box(.142,-4.23,5.18,.034,.54,1.36,0x222929);
  for(let i=0;i<3;i++){
   const z=6.29-i*.43;
   box(.265,-4.23,z+.159,.22,.39,.052,0x14191d);
   disc(.165,-4.23,z,.155,[0xff3628,0xffab15,0x19ec94][i],i+1);
  }
  // Reflective street blades, with lettering facing both approaches.
  box(0,-1.66,5.87,.075,3.04,.684,0x154b85);
  for(const side of [-1,1]){
   const x=side*.043;
   face(0xffffff,side>0?7:8,[x,-3.18,5.87],[x,-.14,5.87],[x,-.14,6.554],[x,-3.18,6.554]);
  }
  box(0,-.29,2.73,.36,.45,.49,yellow);
  box(.183,-.29,2.775,.021,.37,.4,0x202326);
 }else if(kind==='shelters'){
  // Roof, supports, illuminated line map, boarding flag and bench.
  for(const x of [-1.88,1.88])for(const y of [-.59,.59])box(x,y,-.33,.082,.08,2.74,frame);
  box(0,.59,.26,3.76,.032,1.99,0x82abb8,6);
  box(-1.88,0,.26,.032,1.19,1.99,0x82abb8,6);
  box(0,.588,.89,3.81,.064,.056,silver);
  box(0,0,2.29,4.16,1.61,.17,frame);
  box(0,0,2.455,4.21,1.64,.084,0xc3d2d5);
  box(0,-.82,2.305,4.13,.028,.095,0xc82e2c);
  box(1.88,0,.15,.13,1.27,2.15,frame);
  box(1.88,0,.38,.15,1.09,1.74,0xf2ebcf,4);
  box(1.88,0,1.86,.165,1.09,.26,0xcb2732);
  for(let i=0;i<3;i++){
   box(1.88,i*.23-.23,.58,.165,.048,1.12-i*.13,[0x218255,0xc82e2c,0x225587][i]);
  }
  box(-2.33,-.76,-.3,.072,.072,3.08,0xad2430);
  box(-2.33,-.76,2.27,.092,.48,.63,0xd72229);
  box(-2.33,-.76,2.34,.11,.41,.25,0xfff7e8);
  bench(0,.22);
 }else if(kind==='benches'){
  bench(.45,.09);
  box(-1.13,0,-.23,.62,.58,1.25,frame);
  box(-1.13,0,1.01,.67,.61,.07,silver);
  box(-1.13,-.296,.71,.48,.02,.19,0x131d22);
  box(-1.13,-.296,.52,.49,.021,.104,0x175891);
 }else if(kind==='ledges'){
  // Stepped precast cap and undercut with an inset drip edge.
  box(0,-.061,-.15,1,.149,.115,0x836e5b);
  box(0,-.102,-.061,1,.239,.116,0xc1b5a3);
  box(0,-.099,.048,1,.228,.022,0x6e767b);
 }else if(kind!=='trees'){
  kerbModel(kind,face,box);
 }else{
  // Street trees use a planter and overlapping, asymmetrical crowns. The
  // existing city canopy is independently sourced from wooded-area polygons.
  box(0,0,-.31,1.22,1.22,.61,0x807e77);
  box(0,0,.3,1.02,1.02,.03,0x483c2e);
  box(0,0,.32,.21,.2,3.74,0x634531);
  let seed=513;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const ico=new T.IcosahedronGeometry(1,0),v=ico.attributes.position;
  for(const [x,y,z,r,c] of [[0,.18,5.92,1.73,0x6b9049],[-.93,.16,4.65,1.25,0x526e38],
    [1.02,.24,4.8,1.33,0x486c32],[0,-.72,4.81,1.3,0x638541],[0,1.11,4.3,1.38,0x457036]]){
   const pt=i=>{
    const u=v.getX(i),w=v.getY(i),h=v.getZ(i);
    const k=r*(1+.11*Math.sin(7*u+11*w-14*h+z));
    leaves.push(new T.Vector3(u+x*.4,w+y*.4,h+(z-5)*.44).normalize());
    return [x+k*u,y+k*w,z+1.17*k*h];
   };
   for(let i=0;i<v.count;i+=3)face(random()<.13?0x8ba34e:c,5,pt(i),pt(i+1),pt(i+2));
  }
  ico.dispose();
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.setAttribute('fitting',new T.Float32BufferAttribute(fx,1));
 g.setIndex(indices);g.computeVertexNormals();
 leaves.forEach((n,i)=>g.attributes.normal.setXYZ(fx.length-leaves.length+i,n.x,n.y,n.z));
 return g;
}

function material(u,time,reach,atlas){
 const m=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
 m.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,{streetTime:time,streetReach:reach,streetNight:u.night,streetWet:u.wet,streetWind:u.wind});
  sh.uniforms.streetMap={value:atlas?.map??null};
  const shared='varying vec3 local; varying float partCode,stage,streetSlot;\n';
  sh.vertexShader=shared+'uniform float streetTime,streetReach,streetWind; attribute float phase,fitting,blade;\n'+
   sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    local=position;partCode=fitting;streetSlot=blade;
    float range=distance(cameraPosition,instanceMatrix[3].xyz);
    if(fitting>4.5&&fitting<5.5){
     float gust=sin(streetTime*2.15+dot(instanceMatrix[3].xy,vec2(-.088,.047)));
     transformed.x+=streetWind*.009*position.z*position.z*(.6+.55*gust);
    }
    float reach=phase<0.?streetReach*.50:streetReach;
    float scale=1.-smoothstep(.74*reach,reach,range);
    if(phase< -1.5)transformed.yz*=scale;
    else transformed*=scale;
    float cycle=mod(streetTime+phase,48.);
    stage=cycle<20.?3.:cycle<23.?2.:1.;
   `);
  sh.fragmentShader=shared+'uniform sampler2D streetMap;uniform float streetNight,streetWet;\n'+
   sh.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    if(partCode>6.5){
     vec2 uv=vec2(.5+(local.y+1.66)*(partCode<7.5?1.:-1.)/3.04,(local.z-5.87)/.684);
     uv=clamp(uv,.015,.985);
     float slot=floor(streetSlot+.5);
     uv+=vec2(mod(slot,4.),15.-floor(slot*.25));
     vec3 face=vec3(.009,.071,.235);
     if(streetSlot>=0.)face=mix(texture2D(streetMap,uv/vec2(4.,16.)).rgb,face,smoothstep(45.,116.,length(vViewPosition)));
     diffuseColor.rgb=face;
    }else if(partCode>5.5){
     // Tinted, stippled safety glass keeps the two sides depth-correct
     // in a single opaque, instanced pass.
     float pattern=fract(dot(floor(gl_FragCoord.xy),vec2(.3125,.5625)));
     if(pattern<.68)discard;
    }
    if(partCode>4.5&&partCode<5.5){
     float closeUp=1.-smoothstep(27.,120.,length(vViewPosition));
     vec3 q=fract(floor(local*vec3(10.,10.,14.))*.1031);
     q+=dot(q,q.yzx+33.33);
     float density=fract((q.x+q.y)*q.z);
     float rim=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));
     if(density<.38*rim*rim*closeUp)discard;
     diffuseColor.rgb*=(1.+closeUp*(density-.5))*(1.-.22*streetWet);
    }
   `).replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    if(partCode>.5&&partCode<3.5){
     if(abs(stage-partCode)<.5)totalEmissiveRadiance+=diffuseColor.rgb*(1.6+streetNight);
     else diffuseColor.rgb*=.045;
    }
    if(partCode>6.5)totalEmissiveRadiance+=diffuseColor.rgb*(.27+.6*streetNight);
    if(abs(partCode-4.)<.5)totalEmissiveRadiance+=diffuseColor.rgb*(.08+.56*streetNight);
   `);
 };
 return m;
}

// Index the *installed* triangles by 32 m cell for placement checks. This
// includes the permanent skyline, local roofs, open shoreline and rivers.
// The array entries are triangle offsets into the original geometry.
const cell=(x,y)=>Math.floor(x/32)*4096+Math.floor(y/32);
function* inspect(g){
 const p=g.attributes.position.array,tags=g.attributes.info.array,idx=g.index.array;
 const bins=new Map(),paths=[],walls=[];
 for(let k=0;k<idx.length;k+=3){
  if(k%3072===0)yield;
  const a=idx[k]*3,tag=tags[a];
  // Only extruded low-rise wall quads. Skip multipatches, glass
  // towers, triangulated roof faces and the second triangle of a quad.
  if((tag===1||tag===11)&&tags[a+2]===0&&tags[a+1]%1<.5&&
     idx[k+1]===idx[k]+1&&idx[k+2]===idx[k]+2&&idx[k+5]===idx[k]+3&&
     p[a+2]===p[a+5]&&p[a+8]-p[a+2]>5&&tags[a+5]>4.2&&tags[a+5]<90){
   walls.push(a);
  }
  if(tag===16&&tags[a+1]>Math.round(tags[a+1])&&idx[k+1]===idx[k]+1){
   const x=(p[a]+p[a+9])*.5,y=(p[a+1]+p[a+10])*.5;
   const u=(p[a+3]+p[a+6])*.5,v=(p[a+4]+p[a+7])*.5;
   const length=Math.hypot(u-x,v-y);
   if(tags[a+2]===0)paths.push({x,y,width:Math.round(tags[a+1])%32,segments:[]});
   const path=paths[paths.length-1];
   if(path&&length>.01){
    path.segments.push({x,y,dx:(u-x)/length,dy:(v-y)/length,arc:tags[a+2]});
    path.endX=u;path.endY=v;path.length=tags[a+5];
   }
  }
  if(tag!==2&&tag!==12&&tag!==3&&tag!==5&&tag!==6&&tag!==16)continue;
  const b=idx[k+1]*3,c=idx[k+2]*3;
  const left=Math.floor(Math.min(p[a],p[b],p[c])/32),right=Math.floor(Math.max(p[a],p[b],p[c])/32);
  const low=Math.floor(Math.min(p[a+1],p[b+1],p[c+1])/32),high=Math.floor(Math.max(p[a+1],p[b+1],p[c+1])/32);
  for(let i=left;i<=right;i++)for(let j=low;j<=high;j++){
   const key=i*4096+j;
   let bucket=bins.get(key);
   if(!bucket)bins.set(key,bucket=[]);
   bucket.push(k);
  }
 }
 return {bins,paths,walls,p,idx,tags,checks:new Map()};
}

function clear(parts,x,y){
 // Cache each immutable geometry's answer at millimetre precision. Checks
 // survive a flight across a cell boundary only while the mesh is present.
 const key=cell(x,y),site=Math.round(x*1000)*1e8+Math.round(y*1000);
 let ground=false;
 for(const {bins,p,idx,tags,checks} of parts){
  const cells=bins.get(key);
  if(!cells)continue;
  let answer=checks.get(site);
  if(answer!==undefined){
   if(answer<0)return false;
   if(answer>0)ground=true;
   continue;
  }
  answer=0;
  for(const k of cells){
   const a=3*idx[k],b=3*idx[k+1],c=3*idx[k+2];
   const i=(p[b]-p[a])*(y-p[a+1])-(x-p[a])*(p[b+1]-p[a+1]);
   const j=(p[c]-p[b])*(y-p[b+1])-(x-p[b])*(p[c+1]-p[b+1]);
   if(i*j<0)continue;
   const h=(p[a]-p[c])*(y-p[c+1])-(x-p[c])*(p[a+1]-p[c+1]);
   if(i*h<0||j*h<0)continue;
   if(tags[a]!==3){answer=-1;break}
   answer=1;
  }
  checks.set(site,answer);
  if(answer<0)return false;
  if(answer>0)ground=true;
 }
 return ground;
}

const seed=n=>{const v=Math.sin(n)*3411.9;return v-Math.floor(v)};
const node=(x,y)=>Math.round(x*10)*1e6+Math.round(y*10);
const size={
 signals:[.23,.23,190],shelters:[2.48,.83,44],benches:[1.46,.36,84],trees:[1.68,1.25,390],
 cycles:[.94,.32,68],hydrants:[.29,.31,75],planters:[1.06,.35,84],ledges:[0,0,1450]
};
export function furniture(atlas,scene,u,index){
 const signs=index&&streetSigns(),labels=[];
 const time={value:0},reach={value:0},mat=material(u,time,reach,signs);
 const groups={},pending={},matrix=new T.Matrix4(),streetTiles=new Map();
 for(const [kind,[,,capacity]] of Object.entries(size)){
  const g=model(kind);
  g.setAttribute('blade',new T.InstancedBufferAttribute(new Float32Array(capacity).fill(-1),1));
  g.setAttribute('phase',new T.InstancedBufferAttribute(new Float32Array(capacity),1));
  const batch=groups[kind]=new T.InstancedMesh(g,mat,capacity);
  pending[kind]={count:0,matrices:new Float32Array(16*capacity),phases:new Float32Array(capacity)};
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  batch.frustumCulled=false;batch.receiveShadow=true;batch.visible=false;batch.count=0;
  batch.name='Kerbside '+kind;
  scene.add(batch);
 }
 let x0=Infinity,y0=Infinity,quality,finished=false;
 function* rebuild(x,y,radius){
  const margin=radius+96,near=margin+36;
  const parts=[],paths=[],nodes=new Map();
  for(const key of [...streetTiles.keys()].sort((a,b)=>a.id-b.id)){
   const g=streetTiles.get(key);
   parts.push(g);
   for(const path of g.paths){
    if(!path.length||Math.hypot(path.x-x,path.y-y)>near+path.length)continue;
    paths.push(path);
    const first=path.segments[0],last=path.segments[path.segments.length-1];
    junction(path.x,path.y,first.dx,first.dy,path.width,path.length);
    junction(path.endX,path.endY,-last.dx,-last.dy,path.width,path.length);
   }
  }
  function junction(a,b,dx,dy,width,length){
   const k=node(a,b);
   if(!nodes.has(k))nodes.set(k,[]);
   nodes.get(k).push({a,b,dx,dy,width,length});
  }
  for(const batch of Object.values(pending))batch.count=0;
  function place(kind,a,b,dx,dy,width,phase=0){
   const batch=pending[kind],[w,d,cap]=size[kind];
   if(batch.count>=cap||(a-x)**2+(b-y)**2>margin*margin)return;
   if(!clear(parts,a,b))return;
   const z=atlas.alt(a,b);
   if(!Number.isFinite(z))return;
   // Clear both endpoints and opposite sides against nearby roofs and water.
   if(!clear(parts,a+dx*w-dy*d,b+dy*w+dx*d)||!clear(parts,a+dx*w+dy*d,b+dy*w-dx*d)||
      !clear(parts,a-dx*w-dy*d,b-dy*w+dx*d)||!clear(parts,a-dx*w+dy*d,b-dy*w-dx*d))return;
   const slope=(atlas.alt(a+dx*w,b+dy*w)-atlas.alt(a-dx*w,b-dy*w))/(2*w);
   if(Math.abs(slope)>.095)return;
   const scale=kind==='trees'?.74+seed(a+b*9.4)*.35:1;
   // Embed poles and footings just below the kerb to meet sloped surfaces.
   const h=z+.5+.006*(width-8);
   matrix.set(dx*scale,-dy*scale,0,a,dy*scale,dx*scale,0,b,
    slope*scale,0,scale,h,0,0,0,1);
   batch.phases[batch.count]=phase;
   matrix.toArray(batch.matrices,batch.count++*16);
  }
  // Reconstruct major junctions from coincident centreline endpoints.
  // Opposing approaches share a phase, with an all-red interval before
  // the other street gets green. The decorative signals don't direct AI.
  for(const [k,edges] of nodes){
   if(edges.length<3)continue;
   const major=edges.reduce((a,b)=>a.width>b.width?a:b);
   if(major.width<15)continue;
   const phase=seed(k*.12)*48;
   for(const e of edges){
    if(e.width<11||e.length<28)continue;
    const {a,b,dx,dy,width}=e,side=width*.5+.72;
    const cross=edges.find(r=>Math.abs(r.dx*dx+r.dy*dy)<.51&&r.width>=11);
    if(!cross)continue;
    const station=Math.max(11.8,cross.width*.5+2.2);
    const offset=Math.abs(dx*major.dx+dy*major.dy)<.65?24:0;
    yield;
    // The street seen across this approach is the one on its sign.
    const heading=Math.atan2(cross.dx,cross.dy);
    labels[pending.signals.count]=index?.nearest(a,b,heading,null,true)?.sign;
    place('signals',a+dx*station+dy*side,b+dy*station-dx*side,-dx,-dy,width,phase+offset);
   }
  }
  for(const path of paths){
   const {width,segments,length}=path;
   if(width<11||length<47)continue;
   // Midway between standard lamp stations at 17 + 37n metres.
   for(let arc=35.5;arc<length-15;arc+=37){
    yield;
    let i=0;
    while(i+1<segments.length&&segments[i+1].arc<arc)i++;
    const {x:a,y:b,dx,dy,arc:start}=segments[i];
    for(const sign of [-1,1]){
     const chance=seed((a*.732+b*.583+arc*.13)*sign);
     const kind=width>=15&&chance<.114?'shelters':chance<.285?'benches':'trees';
     const side=sign*(width*.5+1.28);
     place(kind,a+dx*(arc-start)-dy*side,b+dy*(arc-start)+dx*side,dx*sign,dy*sign,width);
    }
   }
  }
  // Anchor a second, shorter-range set between the lamps and main
  // stations. Include local side streets that have narrower footpaths.
  // The 80 m margin covers movement between placement scans.
  const limit=radius*.5+80;
  for(const path of paths){
   const {width,segments,length}=path;
   if(length<44)continue;
   let i=0;
   for(let arc=26;arc<length-16;arc+=37){
    while(i+1<segments.length&&segments[i+1].arc<arc)i++;
    const {x:a,y:b,dx,dy,arc:start}=segments[i];
    const e=a+dx*(arc-start),n=b+dy*(arc-start);
    if((e-x)**2+(n-y)**2>limit*limit)continue;
    yield;
    const roll=seed(e*.47+n*.25);
    const sign=seed(a*.124+b*.21+arc)>.5?1:-1;
    const offset=sign*(width*.5+(width<11?.84:1.02));
    const kind=roll<.32?'cycles':roll<.65?'hydrants':'planters';
    place(kind,e-dy*offset,n+dx*offset,dx*sign,dy*sign,width,-1);
   }
  }
  // Reuse wall coordinates of the installed mesh. Select the nearest
  // masonry buildings first so even dense residential blocks are bounded.
  const bands=pending.ledges,candidates=[];
  let tested=0;
  for(const {p,walls,tags} of parts)for(const a of walls){
   if(++tested%512===0)yield;
   const ex=(p[a]+p[a+3])*.5,ny=(p[a+1]+p[a+4])*.5;
   const d2=(ex-x)**2+(ny-y)**2;
   if(d2>limit*limit)continue;
   candidates.push({d2,p,tags,a,ex,ny});
  }
  candidates.sort((a,b)=>a.d2-b.d2);
  const cap=size.ledges[2];
  for(const {p,tags,a,ex,ny} of candidates){
   if(bands.count>=cap)break;
   if(++tested%64===0)yield;
   const dx=p[a+3]-p[a],dy=p[a+4]-p[a+1],len=tags[a+5];
   const h=p[a+8],ground=Math.floor(tags[a+1])*.25;
   function trim(z,width,depth){
    const scale=width/len;
    matrix.set(dx*scale,-dy/len*depth,0,ex,dy*scale,dx/len*depth,0,ny,0,0,depth,z,0,0,0,1);
    bands.phases[bands.count]=-2;
    matrix.toArray(bands.matrices,bands.count++*16);
   }
   trim(h-.045,len,1.17);
   if(tags[a+1]%1>.29)continue;
   // Match the shader's 3.18 m floor grid and keep clear of shop windows.
   for(let z=Math.ceil((ground+4.67)/3.18)*3.18+.43;z<h-.8&&bands.count<cap;z+=3.18){
    trim(z,len-.04,.76);
   }
  }
  // Publish the new buffers together. Existing instances keep rendering
  // while nearby placement checks are spread over several frames.
  for(const [kind,batch] of Object.entries(groups)){
   const next=pending[kind];
   batch.count=next.count;
   batch.visible=batch.count>0;
   if(batch.visible){
    batch.instanceMatrix.array.set(next.matrices);
    if(kind==='signals'&&signs){
     const blade=batch.geometry.attributes.blade;
     signs.write(labels,batch.count,blade.array);blade.needsUpdate=true;
    }
    batch.geometry.attributes.phase.array.set(next.phases);
    batch.geometry.attributes.phase.needsUpdate=true;
    batch.instanceMatrix.needsUpdate=true;
   }
  }
 }
 function* prepare(x,y,radius,high){
  const near=new Set();
  for(const part of scene.children){
   const g=part.geometry;
   if(!part.visible||!g?.attributes.info||!g.index)continue;
   const {radius:r,center:c}=g.boundingSphere;
   if((c.x-x)**2+(c.y-y)**2<(r+radius+160)**2)near.add(g);
  }
  for(const g of streetTiles.keys())if(!near.has(g))streetTiles.delete(g);
  for(const g of near)if(!streetTiles.has(g))streetTiles.set(g,yield* inspect(g));
  yield* rebuild(x,y,radius);
  x0=x;y0=y;quality=high;finished=true;
 }
 let job,startX,startY,targetQuality;
 return ([x,y,z],seconds,high)=>{
  time.value=seconds;
  const radius=high?454:306;
  const visible=u.transition.value.x-u.transition.value.y;
  reach.value=Math.max(1,Math.min(radius,visible));
  const shift=Math.hypot(x-x0,y-y0);
  const hidden=visible<1||z-atlas.alt(x,y)>radius+46;
  if(hidden||shift>radius){
   for(const batch of Object.values(groups))batch.visible=false;
   finished=false;
   if(hidden){
    job=null;
    if(shift>radius)streetTiles.clear();
    return;
   }
  }
  // Skip the three fine-detail draws above the visible range, including
  // vertical climbs that leave the horizontal placement cells unchanged.
  for(const kind of ['cycles','hydrants','planters','ledges']){
   const part=groups[kind];
   part.visible=finished&&part.count>0&&z-atlas.alt(x,y)<radius*.5+28;
  }
  if(quality===high&&finished&&shift<70&&!job)return;
  // Stream only already-installed meshes. Leave time in the frame for
  // the city's own upload and collision budgets, including after a warp.
  if(!job||targetQuality!==high||Math.hypot(x-startX,y-startY)>radius*.6){
   startX=x;startY=y;targetQuality=high;
   job=prepare(x,y,radius,high);
  }
  const deadline=performance.now()+1.25;
  do{
   if(job.next().done){job=null;break}
  }while(performance.now()<deadline);
 };
}
