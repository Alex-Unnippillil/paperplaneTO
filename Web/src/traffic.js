import * as T from 'three';

// Roads use one material with buildings. Filter street paint analytically
// on the original road surface so markings cannot fight the road for depth.
export const roadShader=`
  float packedRoad=floor(seed+.5), road=mod(packedRoad,32.);
  float roadLength=floor(packedRoad/32.);
  bool freeway=road>22.;
  float halfWidth=freeway?(road>27.?7.5:3.75):road*.5;
  float along=min(kind.z,roadLength-kind.z), lateral=(seed-packedRoad)*4.*halfWidth;
  float across=abs(lateral), curb=halfWidth-across;
  float aa=max(.035,fwidth(lateral)), ab=max(.05,fwidth(kind.z));
  float detail=1.-smoothstep(.27,1.37,max(aa,ab));
  vec3 asphalt=freeway?vec3(.108,.116,.124):vec3(.074,.082,.09);
  diffuseColor.rgb=mix(aerialColor,asphalt,mix(.80,.95,detail));
  // Approximate pools of lamplight on the road. Use the same station
  // spacing as the poles without a per-lamp light or shadow-map pass.
  if(night>.01&&!freeway&&road>10.){
    float k=floor((kind.z+1.5)/37.);
    float side=1.-2.*mod(k,2.);
    float station=17.+37.*k;
    vec2 gap=vec2(lateral-side*(halfWidth-2.4),kind.z-station);
    float spot=exp(-dot(gap,gap)*.024)*(1.-smoothstep(290.,570.,dRange));
    spot*=step(station+13.,roadLength)*smoothstep(.0,1.6,curb);
    diffuseColor.rgb+=vec3(.46,.29,.12)*spot*night;
  }
  if(detail>.001){
    // Local coarse aggregate, resurfaced patches and expansion cuts.
    // Anchor to the city grid so a painted detail cannot slide with the eye.
    vec2 footprint=abs(dxMap)+abs(dyMap);
    float texel=max(footprint.x,footprint.y);
    float approach=streetDetail*(1.-smoothstep(62.,163.,dRange));
    if(approach>.001){
     vec2 patchUV=vec2(lateral,kind.z)/vec2(2.65,6.5);
     float noise=fb(vWorld.xy*4.7);
     patchUV+=.016*(noise-.5);
     vec2 joint=min(fract(patchUV),1.-fract(patchUV))*vec2(2.65,6.5);
     float block=rnd(floor(patchUV));
     float repair=step(.82,block)*smoothstep(7.,10.,along);
     float seam=1.-smoothstep(.015,.031+texel,min(joint.x,joint.y));
     float granules=fb(vWorld.xy*17.)-.5;
     float grain=(noise-.5)*.31+.44*granules*(1.-smoothstep(.021,.098,texel));
     float track=1.-smoothstep(.015,.052+texel,abs(curb-1.39+.035*noise));
     diffuseColor.rgb*=1.+approach*((grain-repair*(.17+.32*seam)-track*.22)*(1.-smoothstep(.12,.54,texel)));
    }
    float pebble=fb(vWorld.xy*2.3);
    float nearRoad=1.-smoothstep(.08,.32,max(aa,ab));
    float roughnessRoad=pebble*.23+fb(vWorld.xy*.16)*.25;
    float wear=mix(1.,.52+.48*smoothstep(.16,.58,pebble),nearRoad);
    float intersection=freeway?1.:smoothstep(6.,8.,along);
    float shoulder=1.-smoothstep(.38-aa,.38+aa,curb);
    float lane=freeway?3.75:(road>=15.?min(3.85,halfWidth*.47):halfWidth*.87);
    float tire=abs(abs(mod(across,lane)-lane*.5)-.74);
    diffuseColor.rgb*=.81+roughnessRoad-.16*intersection*(1.-smoothstep(.04,.42+aa,tire));
    if(!freeway){
      float joints=1.-smoothstep(.015,.04+ab,abs(mod(kind.z,2.)-1.));
      vec3 concrete=vec3(.30,.285,.26)*(.96-.22*joints);
      diffuseColor.rgb=mix(diffuseColor.rgb,concrete,shoulder*intersection*detail);
      if(nearRoad>0.){
       // Drain inlets and utility covers sit in the road surface. Blend
       // narrow slots to their mean colour before they become subpixel.
       float gutter=abs(mod(kind.z+sign(lateral)*6.,31.)-15.5);
       float inlet=(1.-smoothstep(.46-ab,.46+ab,gutter))*(1.-smoothstep(.42-aa,.42+aa,curb));
       float slot=smoothstep(.022,.04,abs(mod(gutter,.096)-.048));
       vec3 iron=vec3(.038,.043,.048)*mix(1.,.28+slot*1.62,1.-smoothstep(.05,.12,ab));
       diffuseColor.rgb=mix(diffuseColor.rgb,iron,inlet*intersection*nearRoad);
       float cap=length(vec2(lateral-.91,mod(kind.z,47.)-26.));
       float edge=max(aa,ab);
       vec3 steel=vec3(.033,.035,.038)*(1.+2.*(1.-smoothstep(.012,.034+edge,abs(cap-.292))));
       diffuseColor.rgb=mix(diffuseColor.rgb,steel,(1.-smoothstep(.36-edge,.36+edge,cap))*intersection*nearRoad);
      }
    }
    float dash=1.-smoothstep(1.5-ab,1.5+ab,abs(mod(kind.z,9.)-4.5));
    float stripe=1.-smoothstep(.065-aa,.065+aa,abs(across-lane));
    float outer=1.-smoothstep(.072-aa,.072+aa,abs(curb-(freeway?.43:.72)));
    float centre=1.-smoothstep(.092-aa,.092+aa,across);
    float paint=(freeway||road>=15.)?stripe*dash:0.;
    if(!freeway&&road>10.&&roadLength>=28.){
      float crossing=1.-smoothstep(1.38-ab,1.38+ab,abs(along-9.8));
      float bars=1.-smoothstep(.24-aa,.24+aa,abs(mod(lateral,1.03)-.515));
      paint+=crossing*bars*smoothstep(.7,1.,curb);
      paint+=step(lateral*sign(roadLength*.5-kind.z),0.)*(1.-smoothstep(.18-ab,.18+ab,abs(along-12.4)));
    }
    if(!freeway&&road>=15.&&roadLength>=58.){
     // Facing oncoming traffic, a centre-lane straight-ahead arrow.
     float axis=abs(across-lane*.5);
     float tip=(lateral>0.?roadLength-kind.z:kind.z)-18.;
     float stem=(1.-smoothstep(.125-aa,.125+aa,axis))*(1.-smoothstep(1.32-ab,1.32+ab,abs(tip-2.21)));
     float head=(1.-smoothstep(1.23-ab,1.23+ab,tip))*smoothstep(-aa,aa,.45*tip-axis);
     paint+=max(stem,head);
    }
    paint+=outer+float(freeway)*centre*dash;
    paint*=wear;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.74,.676),min(1.,paint)*intersection*detail*.85);
    if(!freeway&&road>10.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.58,.065),centre*intersection*detail*wear*.87);
  }
`;

// The outer silhouette stays in one batch out to the horizon. At street
// level a small second batch adds wheels and sub-metre fittings.
// Local forward is +y. Coordinates are in metres.
function model(kind){
 const p=[],rgb=[],trim=[],index=[],c=new T.Color();
 const paint=1,lamp=2,glass=3,alloy=4,stop=5,cab=6,rack=7,door=8,bus=9,shade=10;
 function face(a,b,d,e,color,flag=0){
  c.setHex(color);
  const i=trim.length;
  for(const v of e?[a,b,d,e]:[a,b,d]){p.push(...v);rgb.push(c.r,c.g,c.b);trim.push(flag)}
  index.push(i,i+1,i+2);if(e)index.push(i,i+2,i+3);
 }
 function join(a,b,color,flag){
  for(let i=0;i<a.length;i++){
   const j=(i+1)%a.length;
   face(a[i],a[j],b[j],b[i],color,flag);
  }
 }
 function cover(a,color,flag){
  for(let i=1;i<a.length-1;i++)face(a[0],a[i],a[i+1],null,color,flag);
 }
 function ring(w,a,b,z,r=0){
  return r?[[-w+r,a,z],[w-r,a,z],[w,a+r,z],[w,b-r,z],[w-r,b,z],[-w+r,b,z],[-w,b-r,z],[-w,a+r,z]]:
   [[-w,a,z],[w,a,z],[w,b,z],[-w,b,z]];
 }
 function loft(a,b,color,flag=0,roof=color,topFlag=flag){
  const upper=ring(...b);join(ring(...a),upper,color,flag);
  cover(upper,roof,topFlag);
 }
 function end(y,l,r,a,b,color,flag){
  face([l,y,a],[r,y,a],[r,y,b],[l,y,b],color,flag);
 }
 function side(x,l,r,a,b,color,flag){
  face([x,l,a],[x,r,a],[x,r,b],[x,l,b],color,flag);
 }
 function box(x,y,z,w,l,h,color,flag){
  const q=ring(w*.5,y-l*.5,y+l*.5,z).map(([a,b,c])=>[a+x,b,c]);
  const s=q.map(([a,b,c])=>[a,b,c+h]);join(q,s,color,flag);cover(s,color,flag);
 }
 function wheel(s,x,y,r){
  const count=12,z=r+.022;
  // A narrow tread, sidewall and recessed alloy hub. The hidden cap
  // faces into the chassis and can be omitted on all four wheels.
  const rim=(a,t)=>Array.from({length:count},(_,i)=>{
   const u=i*2*Math.PI/count;
   return [s*a,y+t*Math.sin(u),z+t*Math.cos(u)];
  });
  const outer=rim(x,r),hub=rim(x+.005,r*.61);
  join(rim(x-.23,r),outer,0x15191c);
  join(outer,hub,0x23262a);cover(hub,0xa5abb4,alloy);
 }
 if(kind==='bus'){
  const floor=ring(1.14,-5.76,5.76,.23,.19),belt=ring(1.25,-5.89,5.89,1.05,.19);
  const bottom=ring(1.25,-5.89,5.89,1.20,.19),top=ring(1.24,-5.89,5.76,2.73,.19);
  const roof=ring(1.21,-5.79,5.7,2.91,.19);
  join(floor,belt,0xc62329,bus);join(belt,bottom,0xf3ede3);
  join(bottom,top,0x183245,glass);
  join(top,roof,0xd73028);cover(roof,0xf1e7de);
  loft([.91,-4.85,-2.02,2.91],[.83,-4.68,-2.2,3.21],0x999da2);
  loft([.91,-1.72,1.32,2.91],[.78,-1.51,1.18,3.25],0xc9c9c6);
  for(let y=-4.52;y< -2.28;y+=.23)face(...ring(.7,y,y+.125,3.23),0x484d51);
  for(const s of [-1,1]){
   const x=s*1.26;
   for(let y=-5.68;y<5.56;y+=1.4)side(x,y,y+.09,1.2,2.73,0x10151c);
   for(const y of [-3.4,3.4])wheel(s,1.284,y,.47);
   end(5.91,s*.78,s*1.07,.68,.86,0xffefcd,lamp);
   end(-5.91,s*.88,s*1.05,.52,.99,0xff2d21,stop);
   end(5.79,s*.84,s*1.04,2.75,2.8,0xffb683,lamp);
   box(s*1.39,5.47,2.38,.42,.07,.07,0x19212a);
   box(s*1.55,5.47,1.94,.16,.15,.48,0x1a2026);
  }
  for(const y of [-.83,4.33]){
   side(1.271,y,y+1.27,.29,2.65,0x15232d,glass);
   side(1.28,y+.58,y+.68,.29,2.65,0x9b9e9c);
   side(1.28,y,y+1.27,.95,1.02,0xdab576);
  }
  end(5.86,-.94,.94,2.29,2.69,0x101417);
  for(let j=0;j<12;j++)end(5.87,-.81+j*.138,-.71+j*.138,2.43,2.53+j%3*.02,0xffae46,lamp);
  end(-5.92,-.78,.78,1.12,2.1,0x282b2e);
  for(let z=1.19;z<2.04;z+=.14)end(-5.94,-.77,.77,z,z+.055,0x85878a);
  end(-5.92,-.26,.26,.44,.68,0xf1f5fb);
  face(...ring(1.29,-5.89,5.89,.05),0x16191e,shade);
 }else if(kind==='car'){
  const floor=ring(.85,-2.12,2.2,.18,.23),belt=ring(.93,-2.22,2.31,.53,.21);
  const shoulder=ring(.89,-2.15,2.21,.85,.22),glassBase=ring(.865,-1.83,1.49,.88,.19);
  const roof=ring(.698,-1.04,.55,1.485,.16);
  join(floor,belt,0xc2cad3,door);join(belt,shoulder,0xf4f4f6,door);
  join(shoulder,glassBase,0xe9e9ef,paint);
  join(glassBase,roof,0x19314a,glass);cover(roof,0xffffff,paint);
  for(const s of [-1,1]){
   // Wraparound lights follow both bonnet creases.
   face([s*.42,2.309,.6],[s*.716,2.309,.6],[s*.678,2.237,.79],[s*.46,2.237,.79],0xfff3ce,lamp);
   face([s*.716,2.309,.6],[s*.924,2.087,.61],[s*.905,2.02,.78],[s*.678,2.237,.79],0xffebc8,lamp);
   face([s*.42,-2.221,.61],[s*.72,-2.221,.61],[s*.68,-2.18,.81],[s*.36,-2.18,.81],0xfb2317,stop);
   face([s*.72,-2.221,.61],[s*.94,-1.99,.6],[s*.91,-1.96,.8],[s*.68,-2.18,.81],0xdd2416,stop);
   face([s*.878,-.37,.886],[s*.878,-.262,.886],[s*.71,-.262,1.49],[s*.71,-.37,1.49],0x11161b);
  }
  end(2.325,-.426,.426,.34,.64,0x191e23);
  end(-2.236,-.194,.194,.41,.55,0xdce1e6);
  face(...ring(.94,-2.13,2.22,.046),0x171a20,shade);
 }else if(kind==='fittings'){
  for(const s of [-1,1]){
   for(const y of [-1.38,1.38])wheel(s,.965,y,.322);
   box(s*.974,.94,.892,.256,.158,.126,0x222c34);
   box(s*.983,.946,.982,.25,.14,.058,0xffffff,paint);
   side(s*.926,-1.02,1.02,.205,.262,0x191e25);
   for(const y of [-.975,-.16])side(s*.925,y,y+.185,.728,.77,0xb8b8ba);
   for(const [y,v] of [[-1.648,-.893],[1.29,.4]]){
    face([s*.876,y-.04,.882],[s*.876,y+.04,.882],[s*.714,v+.045,1.492],[s*.714,v-.045,1.492],0xfaf8f8,paint);
   }
   side(s*.88,-1.62,1.28,.874,.91,0xd1d3d6);
   box(s*.54,-.26,1.474,.054,1.26,.082,0x32373a,rack);
  }
  end(2.33,-.172,.172,.39,.548,0xe9ecf0);
  end(-2.232,-.58,.58,.58,.604,0xb4b8bc);
  box(0,-.248,1.487,.58,.218,.18,0xfbd069,cab);
 }else{
  loft([.14,-.14,.14,-.62],[.07,-.07,.07,7.9],0x667484);
  loft([.07,-.07,.07,7.72],[.07,1.8,1.95,8.36],0x87969d);
  loft([.24,1.53,2.6,8.19],[.21,1.65,2.49,8.38],0xffdb9b,lamp,0x7a8085,0);
  face(...ring(.24,1.53,2.6,8.19),0xffdb9b,lamp);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.setAttribute('trim',new T.Float32BufferAttribute(trim,1));
 g.setIndex(index);g.computeVertexNormals();return g;
}
function streetMaterial(u){
 const m=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 m.onBeforeCompile=shader=>{
  shader.uniforms.streetNight=u.night;shader.uniforms.streetRain=u.rain;
  shader.uniforms.streetSun=u.lightDir??{value:new T.Vector3(.2,.3,.93)};
  const vary='varying vec3 vehicleLocal; varying vec4 vehicleKit; varying float fitting;\n';
  shader.vertexShader=vary+'attribute float trim; attribute vec4 kit;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    fitting=trim;vehicleLocal=position;vehicleKit=kit;
    // The estate profile has a longer roof and a steeper tailgate.
    if(kit.x==1.){
     float roof=smoothstep(.87,1.48,position.z);
     transformed.z+=roof*.234;
     transformed.y+=roof*min(position.y,0.)*.59;
    }
    if((trim==6.&&kit.x!=2.)||(trim==7.&&kit.x!=1.))transformed=vec3(0.);
  `).replace('#include <color_vertex>',`
    #include <color_vertex>
    if(trim!=1.&&trim!=8.)vColor=color;
  `);
  shader.fragmentShader=vary+'uniform float streetNight,streetRain; uniform vec3 streetSun;\n'+shader.fragmentShader
   .replace('#include <color_fragment>',`
    #include <color_fragment>
    if(vehicleKit.w>0.&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))<vehicleKit.w)discard;
    float part=floor(fitting+.5);
    vec3 localCar=vehicleLocal;
    if(part==8.||part==9.||part==4.){
      bool bus=vehicleKit.x<-.5;
      float radius=bus?.47:.322;
      vec2 hub=vec2(abs(localCar.y)-(bus?3.4:1.38),localCar.z-radius-.022)/radius;
      float r=length(hub);
      if(part==4.){
       float spokes=cos(6.*(atan(hub.y,hub.x+.00001)+sign(localCar.y)*vehicleKit.y));
       float edge=max(.022,fwidth(r));
       float grooves=smoothstep(.08,.17,r)*(1.-smoothstep(.51,.58,r));
       diffuseColor.rgb*=1.-.83*grooves*mix(.53,smoothstep(-.23,.02,spokes),1.-smoothstep(.05,.28,edge));
      }else if(abs(localCar.x)>.71){
       float well=1.-smoothstep(1.,1.17,r);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.009,.011,.013),well);
      }
    }
    if(part==10.){
     vec2 inset=abs(localCar.xy)/(vehicleKit.x<-.5?vec2(1.29,5.89):vec2(.94,2.22));
     if(inset.x+inset.y>1.82)discard;
    }
   `).replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    if(part==2.||part==5.||part==6.)
     totalEmissiveRadiance+=vColor*(.22+2.4*streetNight+streetRain+(part==5.?vehicleKit.z*2.6:0.));
   `).replace('#include <opaque_fragment>',`
    if(part==3.||part==1.||part==8.){
     vec3 eye=normalize(vViewPosition);
     vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
     float horizon=smoothstep(-.17,.17,ray.z+.1*sin(ray.x*19.+ray.y*5.));
     float sheen=pow(1.-clamp(abs(dot(eye,normal)),0.,1.),3.);
     float glint=pow(max(0.,dot(ray,streetSun)),84.);
     vec3 reflection=mix(vec3(.012,.02,.03),vec3(.32,.51,.76),horizon)*(1.-streetNight*.88);
     reflection+=vec3(.88,.78,.51)*glint*(1.-streetRain)*(1.-streetNight);
     float polished=part==3.?.37+.4*sheen:.046+.135*sheen+.08*streetRain;
     outgoingLight=mix(outgoingLight,reflection,polished);
    }
    #include <opaque_fragment>
   `);
 };
 return m;
}

// Positions come directly from installed ribbons, including expressways in
// the permanent mesh, so no second decompression, terrain scan or map fetch.
// A centimetre-scale error in a long edge should not split a junction.
const joint=(x,y)=>Math.round(x*10)*1e6+Math.round(y*10);
const hash=v=>{const k=Math.sin(v)*17327.313;return k-Math.floor(k)};
function polylines(g){
 const f=g.attributes.info.array,p=g.attributes.position.array;
 const paths=[];
 let path;
 for(let i=0;i<f.length;i+=3){
  if(f[i]!==6&&f[i]!==16)continue;
  const x=(p[i]+p[i+9])*.5,y=(p[i+1]+p[i+10])*.5;
  const x1=(p[i+3]+p[i+6])*.5,y1=(p[i+4]+p[i+7])*.5;
  const len=Math.hypot(x1-x,y1-y),from=joint(x,y),to=joint(x1,y1);
  if(!path||f[i+2]===0||path.to!==from){
   const code=Math.round(f[i+1])%32,highway=code>22;
   const width=highway?(code>27?15:7.5):code;
   path={length:0,from,to,highway,width,segments:[],seed:hash(from+to*.137),x0:x,x1:x,y0:y,y1:y};
   paths.push(path);
  }
  // Keep heights of the actual two road triangles. Cars follow the same
  // interpolant as the GPU, including on a cambered road or hillside.
  path.segments.push({x,y,dx:(x1-x)/len,dy:(y1-y)/len,len,start:path.length,
   rx:(p[i]-p[i+9])/path.width,ry:(p[i+1]-p[i+10])/path.width,
   ux:(p[i+3]-p[i+6])/path.width,uy:(p[i+4]-p[i+7])/path.width,
   a:p[i+2],b:p[i+5],c:p[i+8],d:p[i+11]});
  path.to=to;path.length+=len;
  path.x0=Math.min(path.x0,x1);path.x1=Math.max(path.x1,x1);
  path.y0=Math.min(path.y0,y1);path.y1=Math.max(path.y1,y1);
  i+=9;
 }
 return paths;
}
function sample(path,arc){
 let i=0,j=path.segments.length;
 while(i+1<j){
  const k=(i+j)>>1;
  if(path.segments[k].start<=arc)i=k;else j=k;
 }
 return path.segments[i];
}
function elevation(s,t,q){
 // t is the fraction along a segment, q the fraction from right to left.
 return t>=q?s.a*(1-t)+s.b*(t-q)+s.c*q:s.a*(1-q)+s.d*(q-t)+s.c*t;
}
function endpoint(path,dir){
 const s=dir>0?path.segments[0]:path.segments[path.segments.length-1];
 return {path,dir,x:s.dx*dir,y:s.dy*dir};
}
function next(path,dir,junctions){
 const end=endpoint(path,-dir);
 let best=.56,choice;
 for(const e of junctions.get(dir>0?path.to:path.from)??[]){
  if(e.path===path||e.path.highway!==path.highway||e.path.width!==path.width)continue;
  const score=-e.x*end.x-e.y*end.y;
  if(score>best){best=score;choice=e}
 }
 return choice;
}

// The municipal archive has no one-way flag. Infer the travel direction
// of a divided expressway from its companion carriageway on the left.
function highwayDirection(p,highways){
 const s=sample(p,p.length*.5);
 const x=s.x+s.dx*s.len*.5,y=s.y+s.dy*s.len*.5;
 let best=52,dir=1;
 for(const other of highways){
  if(other===p||other.width!==p.width||x<other.x0-best||x>other.x1+best||y<other.y0-best||y>other.y1+best)continue;
  for(const e of other.segments){
   if(Math.abs(s.dx*e.dx+s.dy*e.dy)<.94)continue;
   const dx=e.x-x,dy=e.y-y,along=-(dx*e.dx+dy*e.dy);
   if(along<0||along>e.len)continue;
   const side=dx*s.dy-dy*s.dx;
   if(Math.abs(side)<p.width*.68||Math.abs(side)>best)continue;
   best=Math.abs(side);dir=side<0?1:-1;
  }
 }
 return dir;
}
// Join reciprocal straight-through roads. Give each chain a continuous
// longitudinal coordinate. A car keeps its colour and lane at junctions,
// even if the original centreline direction flips or a cell gets replaced.
function major(edges){
 return edges.length>=3&&edges.some(e=>!e.path.highway&&e.path.width>=15);
}
function connect(paths,junctions){
 const highways=[];
 for(const p of paths){
  p.a=next(p,-1,junctions);p.b=next(p,1,junctions);p.visited=false;
  p.slowStart=!p.highway&&p.length>56&&major(junctions.get(p.from));
  p.slowEnd=!p.highway&&p.length>56&&major(junctions.get(p.to));
  if(p.highway)highways.push(p);
 }
 function chain(root){
  if(root.visited)return;
  root.axis??=root.highway?highwayDirection(root,highways):1;
  root.origin??=root.seed*1491;root.family??=root.seed*513.;
  root.visited=true;
  for(const dir of [-1,1]){
   let p=root,sign=dir;
   while(true){
    const end=sign>0?'b':'a',e=p[end];
    if(!e)break;
    const q=e.path;
    if(q.visited||q[e.dir>0?'a':'b']?.path!==p){p[end]=null;break}
    const joint=p.origin+(sign>0?p.length*p.axis:0);
    q.axis=p.axis*sign*e.dir;q.family=p.family;
    q.origin=joint-(e.dir<0?q.length*q.axis:0);
    q.visited=true;p=q;sign=e.dir;
   }
  }
 }
 for(const p of paths)if(p.axis)chain(p);
 for(const p of paths)chain(p);
 // Do not hold references to distant cells after a stream eviction.
 for(const p of paths){p.a=!!p.a;p.b=!!p.b}
}
const palette=[0xe9eef1,0x919ea8,0x1f2e44,0x414345,0xe9ece4,0x1b1d26,
 0xad2327,0x29629d,0x919799,0x34545a,0xf3f3ee,0xdb9415].map(hex=>new T.Color(hex));
const taxiYellow=new T.Color(0xffb117);
export function traffic(atlas,scene,u){
 const material=streetMaterial(u);
 function batch(kind,name,limit){
  const group=new T.InstancedMesh(model(kind),material,limit);
  // Shared per-instance channels: body shape, wheel angle, braking,
  // and fade-out coverage. The street-light instances leave them zero.
  const kit=new T.InstancedBufferAttribute(new Float32Array(4*limit),4);
  if(kind!=='light')kit.setUsage(T.DynamicDrawUsage);
  group.geometry.setAttribute('kit',kit);
  group.name=name;
  group.count=0;group.frustumCulled=false;group.receiveShadow=true;
  group.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(group);return group;
 }
 const cars=batch('car','Toronto traffic',480),lights=batch('light','Streetlights',420);
 const buses=batch('bus','City buses',32);
 const fittings=batch('fittings','Near vehicle details',56);
 const cached=new WeakMap(),junctions=new Map(),transform=new T.Matrix4();
 const paths=[];
 let x0=Infinity,y0=Infinity,quality,loaded=false;
 // Rebuild connections only when entering a new area or the near layer
 // finishes loading. Existing cars keep progress across a tile change.
 function refresh(x,y,radius){
  paths.length=0;junctions.clear();
  function add(id,entry){
   if(!junctions.has(id))junctions.set(id,[]);
   junctions.get(id).push(entry);
  }
  const reach=radius+175;
  for(const part of scene.children){
   const g=part.geometry;
   if(!part.visible||!g?.attributes.info)continue;
   const b=g.boundingSphere;
   if((b.center.x-x)**2+(b.center.y-y)**2>(b.radius+reach)**2)continue;
   if(!cached.has(g))cached.set(g,polylines(g));
   for(const p of cached.get(g)){
    const dx=Math.max(0,p.x0-x,x-p.x1),dy=Math.max(0,p.y0-y,y-p.y1);
    if(dx*dx+dy*dy>reach**2)continue;
    paths.push(p);add(p.from,endpoint(p,1));add(p.to,endpoint(p,-1));
   }
  }
  connect(paths,junctions);
 }
 function lamps(x,y,z,radius){
  lights.count=0;
  const far=radius*.63;
  for(const p of paths){
   if(p.highway||p.width<11)continue;
   for(let arc=17;arc<=Math.round(p.length)-13;arc+=37){
    const side=arc%74===17?1:-1;
    const s=sample(p,arc),h=arc-s.start,t=h/s.len,offset=side*(p.width*.5-.18);
    const a=s.x+s.dx*h+(s.rx+(s.ux-s.rx)*t)*offset,b=s.y+s.dy*h+(s.ry+(s.uy-s.ry)*t)*offset;
    const c=elevation(s,t,.5-offset/p.width);
    const r=(a-x)**2+(b-y)**2+(c-z)**2;
    if(r>=far*far)continue;
    const size=Math.min(1,(1-r/(far*far))*2.8);
    const dx=s.dx*side*size,dy=s.dy*side*size;
    transform.set(dx,-dy,0,a,dy,dx,0,b,0,0,size,c,0,0,0,1);
    lights.setMatrixAt(lights.count++,transform);
    if(lights.count===lights.instanceMatrix.count)return;
   }
  }
 }
 return ([x,y,z],seconds,high)=>{
  const radius=high?1070:714,available=u.transition.value.x>u.transition.value.y*.78;
  if(quality!==high||available!==loaded||(x-x0)**2+(y-y0)**2>76**2){
   quality=high;loaded=available;x0=x;y0=y;refresh(x,y,radius);
  }
  const extent=Math.min(radius,Math.max(0,u.transition.value.x-u.transition.value.y*.78));
  cars.count=buses.count=fittings.count=0;
  const close=high?234:143;
  // Derive positions analytically. No per-car allocation or accumulated
  // drift while the game is paused, the tab is suspended or a cell streams.
  for(const p of paths){
   const far=p.highway?radius:extent;
   const rx=Math.max(0,p.x0-x,x-p.x1),ry=Math.max(0,p.y0-y,y-p.y1);
   if(rx*rx+ry*ry>=far*far)continue;
   const spacing=p.highway?(p.width>10?58:115):p.width>=15?154:p.width>=10?211:340;
   const speed=p.highway?23:p.width>=15?12.2:9.4;
   const start=p.axis>0?p.origin:p.origin-p.length,end=start+p.length;
   for(let flow=p.highway?1:-1;flow<=1;flow+=2){
    const advance=flow*(seconds*speed+14.54),dir=flow*p.axis;
    const first=Math.floor((start-advance)/spacing);
    for(let i=first;i*spacing+advance<end;i++){
     const id=hash(7.13*i+flow*53.7+p.family);
     const station=advance+(i+.15+.7*hash(801.4*id))*spacing;
     if(station<start||station>=end)continue;
     // Slow smoothly near the stop line at major crossings. The offset
     // and its derivative vanish at both ends of the 28 m approach.
     // Apply it in road metres so pauses and reversals preserve the lane.
     let arc=(station-p.origin)*p.axis,brake=0;
     if((p.slowStart&&arc<28)||(p.slowEnd&&arc>p.length-28)){
      const sign=arc<28?1:-1,approach=sign>0?arc:p.length-arc;
      const phase=approach*Math.PI/28;
      arc+=sign*2.4*Math.sin(phase)**2*Math.sin(2*phase);
      if(sign*dir<0)brake=Math.max(0,1-Math.abs(approach-17)*.16);
     }
     const s=sample(p,arc),h=arc-s.start,t=h/s.len;
     const lane=p.width>=15?1.8:Math.min(2.15,p.width*.24);
     const offset=p.highway?dir*3.75*(Math.floor(id*(p.width/3.75))+.5-p.width/7.5):
       dir*lane*(p.width>=15&&id>.54?3:1);
     const a=s.x+s.dx*h+(s.rx+(s.ux-s.rx)*t)*offset,b=s.y+s.dy*h+(s.ry+(s.uy-s.ry)*t)*offset;
     const q=.5-offset/p.width,c=elevation(s,t,q);
     const r=(a-x)**2+(b-y)**2+(c-z)**2;
     // Substitute a bus in an existing curb-lane slot. Its id follows
     // the chain, so a vehicle never changes type as it passes a junction.
     const bus=!p.highway&&p.width>=15&&id>.943;
     const vehicles=bus?buses:cars;
     if(r>=far*far||vehicles.count===vehicles.instanceMatrix.count)continue;
     const size=Math.min(1,(1-r/(far*far))*2.7,p.a?1:arc/9,p.b?1:(p.length-arc)/9);
     if(size<.025)continue;
     const width=bus?size:size*(.94+id*.13),length=bus?size:size*(.94+id*.18);
     // Use a short wheelbase tangent across bends instead of snapping
     // the vehicle heading when its centre reaches a surveyed node.
     let dx=s.dx*dir,dy=s.dy*dir;
     const support=bus?3.4:1.38;
     if((arc>h&&h<support)||(s.start+s.len<p.length-.0001&&s.len-h<support)){
      const pivot=h<s.len*.5?s.start:s.start+s.len;
      const prev=sample(p,pivot-.001),next=sample(p,pivot+.001);
      const a=Math.max(0,Math.min(1,.5+.5*(arc-pivot)/support));
      const east=prev.dx+(next.dx-prev.dx)*a,north=prev.dy+(next.dy-prev.dy)*a;
      const norm=Math.hypot(east,north);
      if(norm>.1){dx=dir*east/norm;dy=dir*north/norm}
     }
     const slope=(t>=q?s.b-s.a:s.c-s.d)/s.len*dir;
     const tilt=(t>=q?s.b-s.c:s.a-s.d)/p.width*dir;
     transform.set(dy*width,dx*length,0,a,-dx*width,dy*length,0,b,
      tilt*width,slope*length,size,c,0,0,0,1);
     const style=bus?-1:id<.33?1:id>.854&&id<.919?2:0;
     const spin=((p.origin+p.axis*arc)*flow/(bus?.47:.322))%(2*Math.PI);
     vehicles.geometry.attributes.kit.setXYZW(vehicles.count,style,spin,brake,0);
     if(!bus){
      const color=style===2?taxiYellow:palette[Math.floor(id*palette.length)];
      cars.setColorAt(cars.count,color);
      if(r<close*close&&fittings.count<fittings.instanceMatrix.count){
       const fade=Math.max(0,(r/(close*close)-.64)/.36);
       fittings.geometry.attributes.kit.setXYZW(fittings.count,style,spin,brake,fade);
       fittings.setColorAt(fittings.count,color);
       fittings.setMatrixAt(fittings.count++,transform);
      }
     }
     vehicles.setMatrixAt(vehicles.count++,transform);
    }
   }
  }
  if(extent>0)lamps(x,y,z,extent);else lights.count=0;
  for(const batch of [cars,buses,lights,fittings]){
   batch.visible=batch.count>0;
   if(!batch.visible)continue;
   for(const attr of [batch.instanceMatrix,batch.instanceColor,batch!==lights&&batch.geometry.attributes.kit]){
    if(!attr)continue;
    attr.clearUpdateRanges();attr.addUpdateRange(0,batch.count*attr.itemSize);attr.needsUpdate=true;
   }
  }
 };
}
