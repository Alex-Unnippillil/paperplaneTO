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
    float roughnessRoad=fb(vWorld.xy*2.3)*.19+fb(vWorld.xy*.16)*.24;
    float intersection=freeway?1.:smoothstep(6.,8.,along);
    float shoulder=1.-smoothstep(.38-aa,.38+aa,curb);
    float lane=freeway?3.75:(road>=15.?min(3.85,halfWidth*.47):halfWidth*.87);
    float tire=abs(abs(mod(across,lane)-lane*.5)-.74);
    diffuseColor.rgb*=.84+roughnessRoad-.16*intersection*(1.-smoothstep(.04,.42+aa,tire));
    if(!freeway){
      float joints=1.-smoothstep(.015,.04+ab,abs(mod(kind.z,2.)-1.));
      vec3 concrete=vec3(.30,.285,.26)*(.96-.22*joints);
      diffuseColor.rgb=mix(diffuseColor.rgb,concrete,shoulder*intersection*detail);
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
    paint+=outer+float(freeway)*centre*dash;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75,.74,.676),min(1.,paint)*intersection*detail*.85);
    if(!freeway&&road>10.)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.58,.065),centre*intersection*detail*.87);
  }
`;

// One low polygon model per vehicle or light type. The body is tintable,
// glass keeps its own colour, and only the lamp lenses are emissive at dusk.
function model(kind){
 const p=[],rgb=[],trim=[],index=[],c=new T.Color();
 function face(a,b,d,e,color,flag=0){
  c.setHex(color);
  const i=trim.length;
  for(const v of [a,b,d,e]){p.push(...v);rgb.push(c.r,c.g,c.b);trim.push(flag)}
  index.push(i,i+1,i+2,i,i+2,i+3);
 }
 // Rectangular cross section loft, front towards +y.
 function loft([w,a,b,z],[u,d,e,h],color,flag=0,roof=color,topFlag=flag){
  const x=[[-w,a,z],[w,a,z],[w,b,z],[-w,b,z]];
  const y=[[-u,d,h],[u,d,h],[u,e,h],[-u,e,h]];
  for(let i=0;i<4;i++)face(x[i],x[(i+1)%4],y[(i+1)%4],y[i],color,flag);
  face(...y,roof,topFlag);
 }
 if(kind==='bus'){
  // A local red-and-white low-floor transit bus. No operator logos or
  // route numbers. The same street material shades all three batches.
  const floor=[1.14,-5.76,5.76,.24],belt=[1.25,-5.89,5.89,1.05];
  const bottom=[1.25,-5.89,5.89,1.20],top=[1.24,-5.89,5.76,2.73];
  loft(floor,belt,0xc62329);loft(belt,bottom,0xf3ede3);
  loft(bottom,top,0x183245);
  loft(top,[1.21,-5.79,5.7,2.91],0xd73028,0,0xf1e7de);
  loft([.91,-4,1.2,2.92],[.83,-3.8,1.,3.2],0xafaead);
  for(const side of [-1,1]){
   const x=side*1.26;
   for(let y=-5.81;y<5.85;y+=1.44){
    const width=y< -5.8?.52:.075;
    face([x,y,1.18],[x,y+width,1.18],[x,y+width,2.76],[x,y,2.76],0x161c25);
   }
   for(const y of [-3.4,3.41]){
    face([x,y-.48,.02],[x,y+.48,.02],[x,y+.48,.79],[x,y-.48,.79],0x18202b);
    const rim=side*1.275;
    face([rim,y-.25,.15],[rim,y+.25,.15],[rim,y+.25,.64],[rim,y-.25,.64],0x9fabb2);
   }
   for(const dir of [-1,1]){
    const y=5.91*dir;
    face([side*.83,y,.61],[side*1.15,y,.61],[side*1.15,y,.85],[side*.83,y,.85],dir>0?0xffefcd:0xff2d21,2);
   }
  }
  for(const y of [-.83,4.33]){
   face([1.271,y,.29],[1.271,y+1.27,.29],[1.271,y+1.27,2.65],[1.271,y,2.65],0x15232d);
   face([1.28,y+.58,.29],[1.28,y+.68,.29],[1.28,y+.68,2.65],[1.28,y+.58,2.65],0x9b9e9c);
  }
  face([-.79,5.85,2.38],[.79,5.85,2.38],[.79,5.85,2.58],[-.79,5.85,2.58],0xffae46,2);
 }else if(kind==='car'){
  const belt=[.93,-2.23,2.27,.84],top=[.69,-1.04,.54,1.5];
  loft([.87,-2.1,2.14,.21],belt,0xe3e5eb,1);
  loft([.88,-1.84,1.48,.85],top,0x263848,0,0xffffff,1);
  for(const s of [-1,1]){
   for(const y of [-1.38,1.42]){
    const x=s*.946;
    face([x,y-.32,.025],[x,y+.32,.025],[x,y+.32,.49],[x,y-.32,.49],0x1b1c20);
    face([x+s*.01,y-.163,.105],[x+s*.01,y+.163,.105],[x+s*.01,y+.163,.423],[x+s*.01,y-.163,.423],0x8a9199);
   }
   face([s*.44,2.28,.58],[s*.91,2.28,.58],[s*.91,2.28,.85],[s*.44,2.28,.85],0xfff5d6,2);
   face([s*.39,-2.24,.49],[s*.91,-2.24,.49],[s*.91,-2.24,.83],[s*.39,-2.24,.83],0xff2e10,2);
   face([s*.89,-.41,.85],[s*.89,-.29,.85],[s*.70,-.29,1.5],[s*.70,-.41,1.5],0x1d2529);
  }
  face([-.39,2.28,.34],[.39,2.28,.34],[.39,2.28,.72],[-.39,2.28,.72],0x1b1e23);
 }else{
  loft([.14,-.14,.14,-.62],[.07,-.07,.07,7.9],0x667484);
  loft([.07,-.07,.07,7.72],[.07,1.8,1.95,8.36],0x87969d);
  loft([.24,1.53,2.6,8.19],[.21,1.65,2.49,8.38],0xffdb9b,2,0x7a8085,0);
  face([-.24,1.53,8.19],[-.24,2.6,8.19],[.24,2.6,8.19],[.24,1.53,8.19],0xffdb9b,2);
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
  shader.vertexShader='attribute float trim; varying float lens;\n'+shader.vertexShader.replace('#include <color_vertex>',`
    #include <color_vertex>
    lens=step(1.5,trim);
    if(trim<.5||trim>1.5)vColor=color;
  `);
  shader.fragmentShader='varying float lens; uniform float streetNight,streetRain;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    totalEmissiveRadiance+=vColor*lens*(.24+streetNight*3.+streetRain);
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
function connect(paths,junctions){
 const highways=[];
 for(const p of paths){
  p.a=next(p,-1,junctions);p.b=next(p,1,junctions);p.visited=false;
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
export function traffic(atlas,scene,u){
 const material=streetMaterial(u);
 function batch(kind,name,limit){
  const group=new T.InstancedMesh(model(kind),material,limit);
  group.name=name;
  group.count=0;group.frustumCulled=false;group.receiveShadow=true;
  group.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(group);return group;
 }
 const cars=batch('car','Toronto traffic',480),lights=batch('light','Streetlights',420);
 const buses=batch('bus','City buses',32);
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
  cars.count=buses.count=0;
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
     const arc=(station-p.origin)*p.axis;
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
     const dx=s.dx*dir,dy=s.dy*dir;
     const slope=(t>=q?s.b-s.a:s.c-s.d)/s.len*dir;
     const tilt=(t>=q?s.b-s.c:s.a-s.d)/p.width*dir;
     transform.set(dy*width,dx*length,0,a,-dx*width,dy*length,0,b,
      tilt*width,slope*length,size*(id<.26?1.22:1),c,0,0,0,1);
     if(!bus)cars.setColorAt(cars.count,palette[Math.floor(id*palette.length)]);
     vehicles.setMatrixAt(vehicles.count++,transform);
    }
   }
  }
  if(extent>0)lamps(x,y,z,extent);else lights.count=0;
  for(const batch of [cars,buses,lights]){
   batch.visible=batch.count>0;
   if(!batch.visible)continue;
   for(const attr of [batch.instanceMatrix,batch.instanceColor]){
    if(!attr)continue;
    attr.clearUpdateRanges();attr.addUpdateRange(0,batch.count*attr.itemSize);attr.needsUpdate=true;
   }
  }
 };
}
