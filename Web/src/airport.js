import * as T from 'three';

// OurAirports endpoints, in the same local UTM grid as the two type-8
// records. The compact Pages archive deliberately omits runway polylines.
// Match the painted threshold widths in the Toronto orthophotos.
const fields=[
 [-1280.7,-1702.2,-137.3,-1290.6,45.7],
 [-810.7,-1872,-246.4,-1378.8,30]
].map(([x,y,u,v,width])=>{
 const length=Math.hypot(u-x,v-y),a=(u-x)/length,b=(v-y)/length;
 return {x,y,length,width,yaw:Math.atan2(a,b),a,b,
  point:(s,d)=>[x+a*s-b*d,y+b*s+a*d]};
});

// One layer for both strips. Split at the three families of terrain
// triangle boundaries so no edge dives into the ground between samples.
function surface(alt,u,range,shadow){
 const pos=[],uv=[],indices=[],lights=[],codes=[];
 for(const [number,f] of fields.entries()){
  const half=f.width*.5,span=f.length;
  function cut(poly,axis){
   for(;axis<3;axis++){
    const value=axis===2?p=>p[0]-p[1]:p=>p[axis];
    let lo=Infinity,hi=-Infinity;
    for(const p of poly){lo=Math.min(lo,value(p));hi=Math.max(hi,value(p))}
    const k=Math.ceil((lo+.000001)/32)*32;
    if(k>=hi-.000001)continue;
    const left=[],right=[];
    let a=poly.at(-1),da=value(a)-k;
    for(const b of poly){
     const db=value(b)-k;
     if(db*da<0){
      const t=da/(da-db),hit=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
      left.push(hit);right.push(hit);
     }
     if(db<=0)left.push(b);
     if(db>=0)right.push(b);
     a=b;da=db;
    }
    cut(left,axis+1);cut(right,axis);return;
   }
   const start=pos.length/3;
   for(const [x,y] of poly){
    pos.push(x,y,alt(x,y)+.071);
    uv.push((x-f.x)*f.a+(y-f.y)*f.b, (y-f.y)*f.a-(x-f.x)*f.b+number*100);
   }
   for(let i=1;i+1<poly.length;i++)indices.push(start,start+i,start+i+1);
  }
  cut([f.point(0,-half),f.point(span,-half),f.point(span,half),f.point(0,half)],0);
  function lamp(s,d,id){
   const [x,y]=f.point(s,d);
   lights.push(x,y,alt(x,y)+.33);codes.push(id);
  }
  const n=Math.ceil(span/55);
  for(let i=1;i<n;i++)for(const sign of [-1,1])lamp(span*i/n,sign*(half+1),0);
  for(const sign of [-1,1]){
   for(let i=-4;i<=4;i++)lamp(sign<0?0:span,i*(half-.7)/4,sign);
  }
  if(!number){
   // Blue edge lights along the parallel taxiway, clear of the turnouts.
   for(let i=210;i<1000;i+=39)for(const d of [68,91])lamp(i,d,2);
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
 const mat=new T.MeshLambertMaterial({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 mat.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,{apWet:u.wet,apRange:range,apShade:shadow});
  sh.vertexShader='varying vec2 metre;\n'+sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n metre=uv;');
  sh.fragmentShader=`
   varying vec2 metre;
   uniform float apWet,apRange;
   uniform vec2 apShade;
   float apNoise(vec2 p){
    vec3 q=fract(vec3(p.xyx)*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
   }
   float bar(float x,float w,float aa){
    return (1.-smoothstep(max(0.,w-aa),w+aa,abs(x)))*min(1.,w/aa);
   }
   // Stencilled 08/26 and 06/24. Each digit is 3.4 m wide.
   float digit(vec2 p,int value,float aa){
    float x=p.x,y=p.y;
    float rail=bar(abs(x)-1.35,.34,aa)*bar(y,3.95,aa);
    float base=bar(abs(y)-3.60,.35,aa)*bar(x,1.65,aa);
    float waist=bar(y,.36,aa)*bar(x,1.65,aa);
    if(value==0)return max(rail,base);
    if(value==4)return max(waist,rail*float(x>0.||y>0.));
    if(value==2)rail*=float(x*y>0.);
    if(value==6)rail*=float(x<0.||y<0.);
    return max(max(rail,base),waist);
   }
  `+sh.fragmentShader.replace('#include <color_fragment>',`
   float viewDist=length(vViewPosition);
   float fade=1.-smoothstep(apRange*.61,apRange,viewDist);
   bool mainStrip=metre.y<50.;
   float side=metre.y-(mainStrip?0.:100.);
   float L=mainStrip?${fields[0].length.toFixed(3)}:${fields[1].length.toFixed(3)};
   float w=mainStrip?22.85:15.;
   bool east=metre.x>L*.5;
   float station=min(metre.x,L-metre.x);
   float x=east?side:-side,y=station,ax=abs(x);
   float aa=max(.03,max(fwidth(metre.x),fwidth(metre.y))*.55);
   float coverage=fade*smoothstep(0.,1.4,w-ax);
   if(coverage<=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))))discard;
   float grit=apNoise(floor(metre*vec2(2.,6.)))-.5;
   float rubber=exp(-.24*pow(abs(ax-3.6),2.))*smoothstep(58.,138.,y)*(1.-smoothstep(248.,412.,y));
   float tire=.22+.33*apNoise(floor(metre*vec2(.04,4.)));
   vec3 pavement=mainStrip?vec3(.247,.231,.207):vec3(.315,.298,.268);
   pavement*=1.-rubber*tire+.09*grit*(1.-smoothstep(.09,.62,aa));
   float paint=bar(y-1.2,.95,aa);
   float stripes=bar(mod(ax-.86,3.45)-.91,.91,aa)*step(.86,ax)*step(ax,mainStrip?21.:14.);
   paint=max(paint,stripes*bar(y-21.,15.,aa));
   if(y>43.&&y<56.){
    int n=x<0.?(east?2:0):(mainStrip?(east?6:8):(east?4:6));
    paint=max(paint,digit(vec2(x-2.34*sign(x),y-49.),n,aa));
   }
   float dash=bar(mod(metre.x-L*.5+30.,60.)-30.,15.,aa);
   paint=max(paint,bar(x,.42,aa)*dash*step(60.,y));
   if(mainStrip){
    paint=max(paint,bar(ax-11.7,1.55,aa)*max(bar(y-165.,11.3,aa),bar(y-455.,11.3,aa)));
    paint=max(paint,bar(ax-10.5,3.,aa)*bar(y-315.,22.5,aa));
    vec2 offset=vec2(metre.x-apShade.x,side);
    pavement*=1.-apShade.y*.48*exp(-min(dot(offset*vec2(.11,.5),offset*vec2(.11,.5)),dot(offset*vec2(.55,.1),offset*vec2(.55,.1))));
   }
   diffuseColor.rgb=mix(pavement,vec3(.81,.786,.72),paint*(.87-.26*rubber))*(1.-apWet*.38);
  `);
 };
 const deck=new T.Mesh(g,mat);deck.receiveShadow=true;deck.name='Toronto Island runways';
 const lamps=new T.BufferGeometry();
 lamps.setAttribute('position',new T.Float32BufferAttribute(lights,3));
 lamps.setAttribute('code',new T.Float32BufferAttribute(codes,1));
 const lens=new T.ShaderMaterial({
  uniforms:{apNight:u.night,apRange:range,apRain:u.rain},
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`
   attribute float code;
   uniform float apNight,apRange,apRain;
   varying vec3 light;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    float d=length(p.xyz);
    float dark=max(apNight,apRain*.66);
    bool approach=dot(cameraPosition.xy-position.xy,vec2(.94,.34))*code>0.;
    light=code==0.?vec3(1.,.97,.78):code>1.5?vec3(.04,.34,1.):approach?vec3(.03,1.,.23):vec3(1.,.045,.016);
    light*=(.6+dark*2.)*(1.-smoothstep(apRange*.63,apRange,d));
    gl_Position=projectionMatrix*p;
    gl_PointSize=clamp(960./max(1.,d),2.9+dark*3.8,16.);
   }`,
  fragmentShader:`
   varying vec3 light;
   void main(){
    vec2 q=gl_PointCoord-.5;
    float d=dot(q,q);
    gl_FragColor=vec4(light,exp(-d*76.)+.23*exp(-d*18.));
    #include <colorspace_fragment>
   }`
 });
 const approach=new T.Points(lamps,lens);approach.name='Island airfield lights';
 return [deck,approach];
}

// Original high-wing twin turboprop. Local axes are starboard, nose, up.
// Share the fuselage rings for smooth aluminium, split the control surfaces
// to retain the trailing edges and the folds of the T-tail.
function turboprop(){
 const pos=[],rgb=[],code=[],index=[],ink=new T.Color();
 const ivory=0xf5f5ef,blue=0x14385c,dark=0x212630,tip=0xff712e,metal=0x9aa6b3;
 const vertex=(p,paint,kind=0)=>{
  ink.setHex(paint);rgb.push(ink.r,ink.g,ink.b);code.push(kind);pos.push(...p);
 };
 function face(points,paint,kind=0){
  const k=code.length;
  for(const p of points)vertex(p,paint,kind);
  for(let i=2;i<points.length;i++)index.push(k,k+i-1,k+i);
 }
 function box(x,y,z,w,l,h,paint){
  const base=[[x-w/2,y-l/2,z-h/2],[x+w/2,y-l/2,z-h/2],[x+w/2,y+l/2,z-h/2],[x-w/2,y+l/2,z-h/2]];
  const top=base.map(([a,b,c])=>[a,b,c+h]);
  for(let i=0;i<4;i++){const j=(i+1)%4;face([base[i],base[j],top[j],top[i]],paint)}
  face(base.reverse(),paint);face(top,paint);
 }
 function loft(x,sections,n,paint,kind=0){
  const first=code.length;
  for(const [j,[y,z,r,h]] of sections.entries())for(let i=0;i<n;i++){
   const angle=i*2*Math.PI/n;
   vertex([x+r*Math.cos(angle),y,z+h*Math.sin(angle)],paint,kind);
   if(j){
    const a=first+(j-1)*n+i,b=first+(j-1)*n+(i+1)%n;
    index.push(a,a+n,b,b,a+n,b+n);
   }
  }
 }
 function gear(x,y,r,up){
  box(x,y,(up+r)/2,.15,.24,up-r,metal);
  for(const d of [-1,1]){
   const a=x+.04*d,b=x+(r*.68)*d;
   const ring=[];
   for(let i=0;i<=10;i++){
    const theta=i*Math.PI/5,p=y+r*Math.cos(theta),q=r+r*Math.sin(theta);
    if(i)face([[a,...ring[i-1].slice(1)],ring[i-1],[b,p,q],[a,p,q]],dark);
    ring.push([b,p,q]);
   }
   face(ring.slice(1),dark);
  }
 }
 loft(0,[[-16.5,4.1,.01,.01],[-15.7,4,.34,.43],[-12,3.38,.96,1.07],[-8.2,3,1.37,1.43],
  [10.5,3,1.37,1.43],[12.2,2.98,1.31,1.37],[13.9,2.83,1.04,1.11],
  [15,2.68,.7,.73],[15.55,2.69,.34,.3],[15.71,2.69,.01,.01]],18,ivory,1);
 gear(0,10.9,.32,1.96);
 for(const side of [-1,1]){
  // Airfoil sections. Each tuple gives span, front, back, height and depth.
  function foil(sections,paint){
   let prev;
   for(const [span,yf,yb,z,h] of sections){
    const x=span*side;
    const p=[[x,yb,z],[x,yf*.66+yb*.34,z+h*.56],[x,yf,z+h*.15],[x,yf,z-h*.1],[x,yf*.66+yb*.34,z-h*.4]];
    if(prev)for(let i=0;i<5;i++){const j=(i+1)%5;face([prev[i],p[i],p[j],prev[j]],i===2?dark:paint)}
    prev=p;
   }
   face(prev,tip);
  }
  foil([[0,2.17,-2.1,4.21,.67],[5.3,2,-1.94,4.27,.56],[13.96,.51,-.82,4.85,.21]],0xe6e7e5);
  foil([[13.96,.51,-.82,4.85,.21],[14.31,.32,-.67,4.91,.14]],tip);
  foil([[0,-12.82,-16.4,8.24,.39],[5.14,-14.95,-16.11,8.36,.14]],ivory);
  const cheek=[[side*.23,-10,3.62],[side*.15,-13.63,8.32],[side*.1,-16.29,8.32],[side*.16,-15.6,3.91]];
  face(cheek,blue);
  const x=side*4.93;
  loft(x,[[-4.4,3.52,.01,.01],[-2.1,3.42,.62,.81],[1.44,3.37,.71,.87],[3.51,3.31,.66,.72],[3.8,3.3,.47,.56],[3.86,3.3,.36,.39]],12,ivory);
  loft(x,[[3.85,3.3,.4,.42],[4.2,3.3,.32,.32],[4.71,3.3,.01,.01]],10,dark);
  box(x,3.77,2.86,.72,.1,.26,dark);
  for(let i=0;i<6;i++){
   const theta=i*Math.PI/3,cs=Math.cos(theta),sn=Math.sin(theta);
   const blade=(r,b)=>[x+r*cs-b*sn,4,3.3+r*sn+b*cs];
   face([blade(.24,-.05),blade(1.65,-.182),blade(1.65,.105),blade(.24,.065)],dark,2*side);
   face([blade(1.65,-.182),blade(1.91,-.14),blade(1.91,.07),blade(1.65,.105)],tip,2*side);
  }
  gear(x,-1.4,.5,2.95);
  face([[side*14.2,.4,4.81],[side*14.47,.42,4.9],[side*14.2,.4,5.05]],side<0?0xff2813:0x26ed7a,3);
 }
 face([[.23,-10,3.62],[.15,-13.63,8.32],[-.15,-13.63,8.32],[-.23,-10,3.62]],blue);
 face([[.16,-15.6,3.91],[-.16,-15.6,3.91],[-.1,-16.29,8.32],[.1,-16.29,8.32]],metal);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.setAttribute('part',new T.Float32BufferAttribute(code,1));
 g.setIndex(index);g.computeVertexNormals();
 return g;
}

function aircraft(u,phase,range){
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 mat.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,{apTime:phase,apNight:u.night,apRange:range});
  const decl='varying vec3 hull; varying float component; uniform float apRange;\n';
  sh.vertexShader=decl+'attribute float part; uniform float apTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    hull=position;component=part;
    if(abs(part)==2.&&gl_InstanceID==4){
     vec2 hub=vec2(4.93*sign(part),3.3);
     float c=cos(apTime*19.),s=sin(apTime*19.);
     transformed.xz=hub+mat2(c,s,-s,c)*(position.xz-hub);
    }
    float dist=distance(cameraPosition,instanceMatrix[3].xyz);
    transformed*=1.-smoothstep(apRange*.77,apRange,dist);
   `);
  sh.fragmentShader=decl+'uniform float apNight;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec3 litCabin=vec3(0.);
   if(component>.5&&component<1.5){
    float along=hull.y,z=hull.z;
    float edge=max(.013,fwidth(along)*.6);
    float gap=max(.01,fwidth(z)*.55);
    vec3 navy=vec3(.009,.041,.094);
    float line=z+.014*max(0.,-along-4.)*max(0.,-along-4.);
    diffuseColor.rgb=mix(navy,diffuseColor.rgb,smoothstep(2.57-gap,2.57+gap,line));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.135,.027),1.-smoothstep(.06,.095+gap,abs(line-2.64)));
    float windows=length(vec2((mod(along+.376,.752)-.376)*1.44,z-3.23));
    float glass=(1.-smoothstep(.157,.2+gap,windows))*(1.-smoothstep(.09,.34,edge))*step(abs(along-.76),9.45);
    float cockpit=step(11.28,along)*(1.-smoothstep(13.71,13.77+edge,along));
    cockpit*=smoothstep(3.16-gap,3.16+gap,z)*(1.-smoothstep(3.76-gap,3.76+gap,z));
    cockpit*=step(.06,abs(hull.x))*step(.06,abs(along-12.62));
    float door=max(abs(abs(along-.28)-10.45)-.44,abs(z-3.)-.85);
    diffuseColor.rgb*=1.-.68*(1.-smoothstep(.014,.026+edge,abs(door)))*(1.-smoothstep(.06,.19,edge));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.016,.04,.063),max(glass,cockpit));
    litCabin=vec3(1.,.71,.39)*glass*.77*apNight;
   }
   if(component>2.5)litCabin=diffuseColor.rgb*4.;
  `).replace('#include <opaque_fragment>', 'outgoingLight+=litCabin;\n#include <opaque_fragment>');
 };
 return new T.InstancedMesh(turboprop(),mat,5);
}

// Four apron stands traced from the local survey image. The fifth aircraft
// flies an illustrative touch-and-go on 08. No connection to live flights.
const stands=[[-682.5,-1309.5,-.34],[-620.5,-1288,-.34],[-539.25,-1268,-.34],[-528.5,-1240,-1.13]];
export function airport(atlas,scene,u){
 const alt=atlas.alt,range={value:2060},phase={value:0},shade={value:new T.Vector2()};
 const [deck,lights]=surface(alt,u,range,shade);
 const fleet=aircraft(u,phase,range);
 fleet.name='Island turboprops';fleet.frustumCulled=false;
 fleet.instanceMatrix.setUsage(T.DynamicDrawUsage);
 const matrix=new T.Matrix4(),pitch=new T.Matrix4();
 for(const [i,[x,y,yaw]] of stands.entries()){
  matrix.makeRotationZ(-yaw).setPosition(x,y,alt(x,y)+.04);
  fleet.setMatrixAt(i,matrix);
 }
 const contact=apron(alt),tug=baggage(alt);
 scene.add(deck,lights,fleet,contact,tug.cars);
 const run=fields[0],altitude=s=>alt(run.x+s*run.a,run.y+s*run.b);
 return ([x,y,z],seconds,high)=>{
  const r=range.value=high?2300:1620;
  const d=(x+709)**2+(y+1496)**2+z*z;
  contact.visible=tug.cars.visible=(x+610)**2+(y+1320)**2+z*z<(high?910:610)**2;
  if(tug.cars.visible)tug.update(seconds);
  fleet.visible=d<(r+2580)**2;
  deck.visible=lights.visible=d<(r+780)**2;
  if(!fleet.visible)return;
  phase.value=seconds;
  const station=(seconds*55+2035)%4950-1817;
  const roll=Math.min(920,Math.max(180,station));
  const h=altitude(roll)+.102;
  // Flare and rotate over a finite arc. The gear just touches the paved
  // surface during the roll and remains down throughout the circuit.
  const delta=station-roll;
  const offset=Math.abs(delta),slope=delta>0?.117:.055;
  const lift=slope*(offset<75?offset*offset/150:offset-37.5);
  const incline=(altitude(roll+8)-altitude(roll-5))/13;
  const angle=incline*(1-Math.min(1,offset/75))+(delta>0?.114:.043)*Math.min(1,offset/75);
  shade.value.set(station,Math.exp(-lift*.28));
  // Wrap out of view. The ends are over open water beyond the thresholds.
  const scale=T.MathUtils.smoothstep(Math.min(station+1817,3133-station),0,460);
  matrix.makeRotationZ(-run.yaw).multiply(pitch.makeRotationX(angle));
  if(scale<1){matrix.multiplyScalar(scale);matrix.elements[15]=1}
  matrix.setPosition(run.x+run.a*station,run.y+run.b*station,h+lift);
  fleet.setMatrixAt(4,matrix);fleet.instanceMatrix.needsUpdate=true;
 };
}

// The static city shadow map is not refreshed for moving aircraft. A soft
// contact imprint grounds the parked planes even on the Performance preset.
function apron(alt){
 const p=[],colors=[],idx=[];
 for(const [x,y,yaw] of stands){
  const a=Math.sin(yaw),b=Math.cos(yaw);
  for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++){
   const u=x+2*(a*i+b*j),v=y+2*(b*i-a*j);
   const weight=Math.exp(-Math.min(.014*i*i+.49*j*j,.4*i*i+.014*j*j));
   const k=p.length/3;
   p.push(u,v,alt(u,v)+.057);
   colors.push(.03,.035,.036,weight*.51*Math.min(1,9-Math.max(Math.abs(i),Math.abs(j))));
   if(i>-9&&j>-9)idx.push(k,k-19,k-20,k,k-20,k-1);
  }
 }
 const g=new T.BufferGeometry();
 g.setIndex(idx);
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,4));
 const shade=new T.Mesh(g,new T.MeshBasicMaterial({transparent:true,depthWrite:false,vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetUnits:-1,polygonOffsetFactor:-1}));
 shade.name='Apron contact shadows';
 shade.material.forceSinglePass=true;
 return shade;
}

// A tug and its trailers use separate frames on the same loop so each cart
// follows the bend in turn. All service vehicles share one instanced batch.
function baggage(alt){
 const p=[],rgb=[],idx=[],ink=new T.Color();
 function box(x,y,z,w,d,h,color){
  const k=p.length/3;
  ink.setHex(color);
  for(const v of [z,z+h])for(const b of [-1,1])for(const a of [-1,1]){
   p.push(x+a*w*.5,y+b*d*.5,v);rgb.push(ink.r,ink.g,ink.b);
  }
  for(const [a,b,c,d] of [[0,1,5,4],[1,3,7,5],[3,2,6,7],[2,0,4,6],[4,5,7,6],[2,3,1,0]])
   idx.push(k+a,k+b,k+c,k+a,k+c,k+d);
 }
 box(0,0,.28,1.52,2.62,.42,0xd7ab48);
 box(0,-.55,.7,1.48,1.25,1.04,0x324d5b);
 box(0,-.55,1.74,1.56,1.33,.09,0xffb240);
 box(.4,-.54,1.83,.16,.16,.14,0xff6728);
 box(0,0,.28,.13,3.44,.13,0x48484a);
 for(const a of [-.72,.72])for(const b of [-.87,.87])box(a,b,.01,.18,.46,.46,0x202125);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);g.computeVertexNormals();
 const cars=new T.InstancedMesh(g,new T.MeshLambertMaterial({vertexColors:true,flatShading:true}),3);
 cars.name='Apron service convoy';cars.frustumCulled=false;
 cars.instanceMatrix.setUsage(T.DynamicDrawUsage);
 const run=fields[0],m=new T.Matrix4(),radius=8,len=240,half=len+Math.PI*radius;
 function update(seconds){
  for(let i=0;i<3;i++){
   const t=(seconds*5+87-i*3.32)%(2*half);
   const sign=t<half?1:-1,s=t%half,angle=Math.max(0,(s-len)/radius);
   const along=752+sign*(Math.min(len,s)-len*.5+radius*Math.sin(angle)),side=116-sign*radius*Math.cos(angle);
   const x=run.x+along*run.a-side*run.b,y=run.y+along*run.b+side*run.a;
   m.makeRotationZ(-run.yaw+angle+(sign===1?0:Math.PI)).setPosition(x,y,alt(x,y));
   cars.setMatrixAt(i,m);
  }
  cars.instanceMatrix.needsUpdate=true;
 }
 return {cars,update};
}
