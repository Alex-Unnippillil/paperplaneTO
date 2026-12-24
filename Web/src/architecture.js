import * as T from 'three';

// The worker supplies metres along a face in kind.z. Filter each material
// at its own texel size, including the fine mortar courses and window rails.
// This keeps masonry from sparkling as the plane banks past steep walls.
export const facade=`
  bool tower=seed>.5;
  bool terrace=seed>.69&&seed<.789;
  bool stone=seed>.9&&seed<.925;
  bool red=seed>.95&&seed<.97;
  bool brick=seed<.29;
  vec2 wall=vec2(kind.z,vWorld.z);
  vec2 moduleSize=tower?(terrace?vec2(2.8,3.06):vec2(1.83,3.78)):vec2(2.78,3.18);
  vec2 ST=wall/moduleSize;
  vec2 slope=max(vec2(.007),fwidth(ST)),cell=fract(ST),seam=min(cell,1.-cell);
  float fade=1.-smoothstep(.22,1.,max(slope.x,slope.y));
  vec2 margin=tower?vec2(.033,.056):vec2(.181,.168);
  if(stone||red)margin=vec2(.026,.184);
  vec2 opening=smoothstep(margin-slope*.5,margin+slope*.5,seam);
  float windowArea=(1.-2.*margin.x)*(1.-2.*margin.y);
  float pane=mix(windowArea,opening.x*opening.y,fade);
  float row=rnd(floor(ST*vec2(.28,1.))+seed*71.);
  float lit=rnd(floor(ST)+seed*103.);
  vec3 rn=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  vec3 ray=reflect(-veye,rn);
  float fres=pow(1.-clamp(abs(dot(veye,rn)),0.,1.),3.);
  float env=fb(ray.xy*6.+seed*9.);
  float silhouette=smoothstep(.06,.24,ray.z+.34*env);
  vec3 tint=mix(vec3(.047,.091,.124),vec3(.133,.23,.263),clamp((seed-.57)*3.,0.,1.));
  vec3 frames=mix(vec3(.074,.086,.109),vec3(.495,.46,.408),smoothstep(.55,.83,seed));
  if(stone){frames=vec3(.82,.806,.781);tint=vec3(.068,.088,.108);}
  if(red){frames=vec3(.39,.13,.085);tint=vec3(.126,.099,.1);}
  if(seed>.975){frames=vec3(.468,.309,.118);tint=vec3(.372,.225,.085);}
  float nearFace=streetDetail*(1.-smoothstep(58.,155.,dRange))*(1.-smoothstep(.045,.16,max(slope.x,slope.y)));
  if(!tower){
   frames=brick?mix(vec3(.115,.056,.035),vec3(.449,.166,.079),seed*3.3)
               :mix(vec3(.253,.243,.227),vec3(.65,.604,.52),(seed-.29)*4.7);
   // Running bond with staggered head joints and per-brick kiln variation.
   vec2 bond=wall/vec2(.238,.084);
   vec2 footprint=max(vec2(.001),fwidth(bond));
   if(brick&&footprint.y<1.){
    bond.x+=.5*mod(floor(bond.y),2.);
    vec2 joint=smoothstep(vec2(.025,.06)-.5*footprint,vec2(.025,.06)+.5*footprint,.5-abs(fract(bond)-.5));
    vec3 masonry=mix(vec3(.31,.278,.218),frames*(.73+.46*rnd(floor(bond))),joint.x*joint.y);
    frames=mix(masonry,frames,smoothstep(.28,1.,footprint.y));
   }
   if(nearFace>.001){
    // Water streaking under sills, dark mortar returns and raised reveals.
    vec2 border=(seam-margin)*moduleSize;
    float reveal=min(border.x,border.y);
    float width=max(.009,max(slope.x,slope.y)*1.4);
    float casing=1.-smoothstep(.045,.075+width,abs(reveal+.046));
    float bevel=smoothstep(-.07,-.02,reveal)*(1.-smoothstep(.01,.08,reveal));
    float rainfall=fb(vec2(wall.x*2.86,wall.y*.35));
    float run=(1.-smoothstep(.0,.12,seam.y))*smoothstep(.12,.33,seam.x);
    frames*=1.+nearFace*(.18*(rainfall-.5)-run*(.14+.21*wet)*rainfall);
    frames=mix(frames,vec3(.37,.33,.28),casing*.71*nearFace);
    frames*=1.-bevel*.62*nearFace;
    float cap=1.-smoothstep(.025,.054+width,abs((cell.y-.873)*moduleSize.y));
    frames=mix(frames,vec3(.336,.325,.300),cap*.74*step(.138,seam.x)*nearFace);
   }
   // Recessed lintels, stone sills and vertical sash dividers.
   float sill=(1.-smoothstep(.018,.034+slope.y,abs(cell.y-.143)))*step(.127,seam.x);
   frames=mix(frames,vec3(.55,.486,.369),.73*sill*fade);
   pane*=1.-fade*.8*(1.-smoothstep(.012,.02+slope.x,abs(cell.x-.5)));
  }
  vec3 mirror=mix(tint,hazeCol,.034+fres*.21+env*.092)*(.85+(lit-.5)*.53*fade);
  mirror=mix(mirror*.45,mirror*1.28+skyCol*.12,silhouette);
  if(tower){
   // Office spandrels and balcony rails. At small scales replace fine
   // horizontal lines with their average coverage.
   float slab=1.-smoothstep(.038,.085+slope.y,seam.y);
   float spandrel=smoothstep(.17,.26+slope.y,cell.y);
   mirror*=mix(.91,(.49+.51*spandrel)*(1.-.35*slab),fade);
   if(terrace){
    float lip=1.-smoothstep(.009,.022+slope.y,abs(cell.y-.405));
    vec3 rail=mix(mirror*.63+vec3(.015,.041,.056),vec3(.463,.516,.53),lip);
    mirror=mix(mirror,rail,(1.-smoothstep(.39,.43+slope.y,cell.y))*fade);
    frames=mix(frames,vec3(.56,.512,.445),slab*fade);
   }
   luminous+=mix(hazeCol,skyCol,smoothstep(.01,.7,ray.z))
     *(.035+.26*fres)*pane*silhouette*(1.-.6*cloud);
  }
  // Cast a short ray behind nearby glazing. Two bays share a room, so
  // an interior corner moves correctly behind the fixed window mullions.
  float roomFactor=1.;
  float nearRoom=(1.-smoothstep(75.,320.,dRange))*(1.-smoothstep(.06,.23,max(slope.x,slope.y)));
  if(nearRoom>.001){
   vec2 room=vec2(fract(ST.x*.5),cell.y);
   vec2 direction=-vec2(dot(veye.xy,vec2(-rn.y,rn.x)),veye.z);
   direction/=max(.045,abs(dot(veye,rn)))*moduleSize*vec2(2.,1.);
   vec2 endPlane=step(vec2(0.),direction);
   vec2 travel=abs(endPlane-room)/max(abs(direction),vec2(.00001));
   float depth=min(4.2,min(travel.x,travel.y));
   vec2 hit=room+direction*depth;
   float edge=min(min(hit.x,1.-hit.x),min(hit.y,1.-hit.y));
   float back=smoothstep(.0,.04,edge);
   float shade=mix(.48,1.18,hit.y)*(.79+.21*back);
   float ceiling=smoothstep(.97,1.,hit.y);
   float fixture=(1.-smoothstep(.07,.13,abs(hit.x-.5)))*(1.-smoothstep(.47,.68,abs(depth-2.3)));
   roomFactor=mix(1.,shade+ceiling*fixture*1.5,nearRoom);
   mirror*=roomFactor;
  }
  float blinds=step(.75,row)*smoothstep(.28+.36*lit,.34+.36*lit+slope.y,cell.y)*fade;
  mirror=mix(mirror,vec3(.34,.32,.265),.35*blinds);
  if(nearFace>.001){
   // Window trim and partial roller blinds in local facade space. Use
   // explicit pixel widths to remove fine slats as the glider banks away.
   float vpx=max(.004,slope.y);
   float angleShade=1.-smoothstep(.0,.085,min(seam.x-margin.x,seam.y-margin.y));
   float mullion=1.-smoothstep(.008,.012+vpx,abs(cell.y-(tower?.74:.62)));
   float casement=(tower?.62:.92)*mullion*(1.-smoothstep(.026,.073,vpx));
   float blindH=mix(.32,.77,row);
   float blind=step(.52,lit)*smoothstep(blindH-vpx,blindH+vpx,cell.y);
   float slat=cos(wall.y*61.)*(1.-smoothstep(.004,.018,vpx));
   vec3 cotton=mix(vec3(.23,.202,.163),vec3(.163,.218,.26),row);
   mirror=mix(mirror,cotton*(.93+.16*slat),nearFace*blind*.65);
   mirror=mix(mirror,vec3(.06,.069,.077),nearFace*casement);
   mirror*=1.-.5*angleShade*nearFace;
   float skyBand=smoothstep(.04,.59,ray.z+.21*env);
   luminous+=nearFace*pane*(.037+.102*skyBand)*mix(hazeCol,skyCol,skyBand)*(.4+.6*lit)*(1.-night);
  }
  float sunSpec=pow(max(0.,dot(ray,lightDir)),58.);
  luminous+=vec3(1.,.77,.54)*sunSpec*1.35*(1.-cloud)*(1.-night)*pane;
  vec3 lamp=mix(vec3(1.,.55,.19),vec3(.58,.76,.98),smoothstep(.64,.99,lit));
  float occupied=step(.705,mix(row,lit,.36));
  luminous+=lamp*pane*roomFactor*(.77-.32*blinds)*mix(.065,occupied,fade)*max(night,rain*.17);
  diffuseColor.rgb=mix(frames,mirror,pane)*mix(.49,1.,smoothstep(0.,33.,vWorld.z));
  // Narrow, street-height bays with a continuous threshold. Place lobby
  // glazing on high rises and shopfronts on a subset of low-rise buildings.
  // Use the window gradients from outside the branch at grazing angles.
  if(streetHeight>.12&&streetHeight<4.93&&dRange<245.){
   vec2 px=slope*moduleSize;
   // Quantize once. A hash of an interpolated seed can amplify tiny
   // floating-point errors into a different shop colour for each pixel.
   float facadeId=floor(seed*1024.+.5);
   float style=rnd(vec2(facadeId,17.));
   float reach=(1.-smoothstep(112.,245.,dRange))*(1.-smoothstep(.25,.94,max(px.x,px.y)));
   if(reach>.001&&(tower||style>.48)){
    float h=streetHeight-.45;
    float H=tower?4.1:3.46;
    float mask=smoothstep(-.32,-.1,h)*(1.-smoothstep(H,H+.36,h))*reach;
    float width=moduleSize.x*(tower&&!terrace?4.:3.);
    float bay=floor(wall.x/width);
    float id=rnd(vec2(bay+style*43.,facadeId));
    float u=mod(wall.x,width)-width*.5;
    float rim=width*.5-abs(u);
    float x=abs(u),ax=max(.012,.5*px.x),ay=max(.012,.5*px.y);
    // Paired entry leaves with a raised sill either side. Full-height
    // columns use a light reveal and a dark return along the glass.
    float door=1.-smoothstep(.92-ax,.92+ax,x);
    float reveal=tower?.39:.255;
    float inside=smoothstep(reveal-ax,reveal+ax,rim);
    float sill=mix(tower?.18:.43,.07,door);
    float top=H-(tower?.47:.67);
    float paneMask=smoothstep(sill-ay,sill+ay,h)*(1.-smoothstep(top-ay,top+ay,h));
    float mullion=min(x,min(abs(x-.92),abs(x-2.32)));
    float fine=1.-smoothstep(.05,.31,max(px.x,px.y));
    float rail=(1.-smoothstep(.026,.045+ax,mullion))*fine;
    float transom=(1.-smoothstep(.026,.05+ay,abs(h-2.27)))*fine;
    float clearPane=inside*paneMask*(1.-max(rail,transom));
    vec3 stonework=tower?mix(frames,vec3(.42,.397,.35),.53):frames;
    float bevel=smoothstep(.0,.13,rim)*(1.-smoothstep(reveal-.11,reveal,rim));
    stonework*=.47+.56*bevel+.15*sign(u)*bevel;
    vec3 surround=mix(stonework,vec3(.047,.051,.062),inside);
    // Recessed, softly lit display niches shift behind the fixed glass.
    float parallax=dot(veye.xy,vec2(-rn.y,rn.x))/max(.28,abs(dot(veye,rn)));
    float niche=abs(fract((u-1.3*parallax)/2.8)-.5);
    float panel=(1.-smoothstep(.23,.30+ax,niche))*smoothstep(.42,.62,h)*(1.-smoothstep(1.94,2.18,h));
    vec3 sky=mix(hazeCol,skyCol,smoothstep(-.14,.72,ray.z));
    vec3 glass=mix(tint*.49,sky,.065+.25*fres+.087*env);
    glass*=.71+.25*id+.22*panel-.23*door;
    vec3 finish=mix(surround,glass,clearPane);
    float pull=(1.-smoothstep(.016,.025+ax,abs(x-.13)))*(1.-smoothstep(.24,.28+ay,abs(h-1.11)));
    finish=mix(finish,vec3(.71,.65,.56),fine*pull);
    // Sun-faded fabric valance on selected retail bays. Filter fine
    // stripes into their mean colour before they shrink below a pixel.
    if(!tower&&id>.29){
     float c=smoothstep(top-.1-ay,top+ay,h)*(1.-smoothstep(H-.21-ay,H-.16+ay,h))*inside;
     vec3 cloth=id>.74?vec3(.38,.034,.025):id>.52?vec3(.022,.128,.1):vec3(.029,.067,.13);
     if(style>.68){
      float stripe=1.-smoothstep(.077-ax,.077+ax,abs(mod(u,.4)-.2));
      cloth=mix(cloth,vec3(.624,.568,.428),mix(.385,stripe,fine));
     }
     finish*=1.-.36*inside*smoothstep(top-.51,top,h);
     finish=mix(finish,cloth*mix(.46,1.,smoothstep(top+.09,top+.18,h)),c);
    }
    vec3 glow=sky*(.034+.22*fres)*(.9-.6*cloud);
    glow+=vec3(.96,.66,.379)*(.035+.22*panel)*night*(.32+.92*id);
    luminous=mix(luminous,glow*clearPane,mask);
    diffuseColor.rgb=mix(diffuseColor.rgb,finish,mask);
   }
  }
`;

// Coordinates measured in the December Toronto 3D Massing meshes. Split
// faces once at load by their centre. Shared buildings retain one material,
// draw call and shadow pass, with no additional image download.
const cx=-.855,cy=1.9;
const field=(x,y,z)=>[-166.25+.95106*x-.309*y,-111.75+.309*x+.95106*y,z];
export function architecturalDetails(scene,uniforms){
 const model=scene.children.find(o=>o.userData.reflect);
 if(!model||model.geometry.hasAttribute('zone'))return;
 const g=model.geometry,p=g.getAttribute('position').array,c=g.getAttribute('color').array;
 const extra=[],tones=[],zones=[];
 const swatch=new T.Color();
 function face(zone,color,...points){
  swatch.setHex(color);
  for(const i of [0,1,2,0,2,3]){
   extra.push(...points[i]);tones.push(swatch.r,swatch.g,swatch.b);zones.push(zone);
  }
 }
 const radial=(r,a,z)=>[cx+r*Math.cos(a),cy+r*Math.sin(a),z];
 // Horizontal flashings on the observation decks and the rotating restaurant.
 const tau=Math.PI*2;
 for(const [z,r,h] of [[350.31,22.1,.34],[353.35,22.11,.23],[355.44,22.14,.27],[359.62,22.76,.46],[450.36,7.82,.21],[452.42,7.82,.24]]){
  for(let i=0;i<96;i++){
   const a=tau*i/96,b=tau*(i+1)/96;
   face(3,0xd7d7cf,radial(r,a,z),radial(r,b,z),radial(r,b,z+h),radial(r,a,z+h));
  }
 }
 // EdgeWalk parapet and stanchions just above the steel roof.
 for(let i=0;i<64;i++){
  const a=tau*i/64,b=tau*(i+1)/64;
  face(3,0xadbbbe,radial(16.35,a,374.06),radial(16.35,b,374.06),radial(16.35,b,374.19),radial(16.35,a,374.19));
  face(3,0x525763,radial(16.35,a,373.15),radial(16.35,a+.009,373.15),radial(16.35,a+.009,374.09),radial(16.35,a,374.09));
 }
 // Fill the actual open bowl. Extend under the bleachers, grading into the
 // north stand to clear the existing terrain without touching the roof.
 const turf=(x,y)=>field(x,y,13.26+.041*y);
 for(const [w0,y0,w1,y1] of [[48,-72,65,-41],[65,-41,74,-10],[74,-10,74,92]]){
  face(4,0xffffff,turf(-w0,y0),turf(w0,y0),turf(w1,y1),turf(-w1,y1));
 }
 const attr=(base,tail)=>{
  const buf=new Float32Array(base.length+tail.length);
  buf.set(base);buf.set(tail,base.length);return new T.BufferAttribute(buf,3);
 };
 const zone=new Uint8Array(p.length/3+zones.length);
 for(let i=0;i<p.length;i+=9){
  const x=(p[i]+p[i+3]+p[i+6])/3,y=(p[i+1]+p[i+4]+p[i+7])/3;
  const tag=y>1000?2:x+.5*y< -78?1:0;
  zone.fill(tag,i/3,i/3+3);
 }
 zone.set(zones,p.length/3);
 g.setAttribute('position',attr(p,extra));g.setAttribute('color',attr(c,tones));
 g.setAttribute('zone',new T.BufferAttribute(zone,1));
 g.deleteAttribute('normal');g.computeVertexNormals();g.computeBoundingSphere();
 model.material.onBeforeCompile=shader=>{
  for(const key of ['night','wet','skyCol','hazeCol','clock'])shader.uniforms[key]=uniforms[key];
  shader.vertexShader='attribute float zone; varying float part; varying vec3 site;\n'+shader.vertexShader.replace(
    '#include <begin_vertex>','#include <begin_vertex>\npart=zone;site=position;');
  shader.fragmentShader=landmarkLib+shader.fragmentShader.replace('#include <color_fragment>',
    '#include <color_fragment>\n'+landmarkFinish).replace('#include <roughnessmap_fragment>',
    '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.18,glazing);');
 };
}

const landmarkLib=`
varying float part;
varying vec3 site;
uniform float night,wet,clock;
uniform vec3 skyCol,hazeCol;
float strip(float t,float width){
 float w=max(.001,fwidth(t));
 float line=1.-smoothstep(width-w*.5,width+w*.5,abs(fract(t+.5)-.5));
 return mix(line,width*2.,smoothstep(.25,.95,w));
}
float band(float t,float centre,float width){
 float w=max(.001,fwidth(t));
 return 1.-smoothstep(width-w*.5,width+w*.5,abs(t-centre));
}
float hashPane(vec2 p){
 vec3 h=fract(p.xyx*.1031);
 h+=dot(h,h.yzx+33.33);
 return fract((h.x+h.y)*h.z);
}
vec3 fieldColor(vec2 xy){
 // Ball diamond, chalk, base bags and alternating turf stripes in metres.
 vec2 home=xy+vec2(0.,43.);
 vec2 fair=abs(home);
 float line=home.y-fair.x;
 vec2 bases=vec2((home.y+home.x)*.707107,(home.y-home.x)*.707107);
 float chalk=band(line,0.,.21)*step(0.,home.y);
 vec3 turf=mix(vec3(.047,.202,.055),vec3(.074,.249,.067),strip(xy.x/11.,.25));
 float arc=distance(home,vec2(0.,18.44));
 float clay=(1.-smoothstep(29.3,29.95,arc))*smoothstep(-4.,-3.3,line);
 float lawn=1.-smoothstep(16.03,16.42,abs(fair.x)+abs(home.y-19.4));
 float mound=1.-smoothstep(2.64,2.86,arc);
 float plate=1.-smoothstep(3.18,3.54,length(home));
 float edge=smoothstep(65.1,66.,abs(xy.x));
 float verge=smoothstep(66.,76.,length(vec2(xy.x,xy.y*1.13)));
 turf*=1.-.29*verge;
 float bags=1.-smoothstep(.28,.48,length(bases-27.43*clamp(floor(bases/27.43+.5),0.,1.)));
 vec3 diamond=mix(turf,vec3(.43,.178,.088),max(max(clay*(1.-lawn),mound),max(plate,edge)));
 return mix(diamond,vec3(.92,.88,.78),max(bags,chalk));
}
`;

const landmarkFinish=`
 vec3 eye=normalize(cameraPosition-site);
 vec3 face=normalize(cross(dFdx(site),dFdy(site)));
 vec3 ray=reflect(-eye,face);
 float glassAngle=pow(1.-clamp(abs(dot(eye,face)),0.,1.),3.);
 float z=site.z;
 float range=length(cameraPosition-site);
 float dust=(1.-smoothstep(32.,225.,range))*(hashPane(floor(vec2(site.x+site.y,z)*3.))-.5);
 float glazing=0.;
 vec3 glassTint=vec3(.043,.098,.148);
 vec3 trimLight=vec3(0.);
 vec2 arena=mat2(.95106,-.309,.309,.95106)*(site.xy+vec2(166.25,111.75));
 if(part<.5){
  vec2 local=site.xy-vec2(-.855,1.9);
  float az=atan(local.y,local.x)/6.28318530718;
  if(z>457.7){
   // Antenna stripes are horizontal even across long triangulated faces.
   float paint=strip((z-462.4)/18.,.245);
   diffuseColor.rgb=mix(vec3(.83,.816,.763),vec3(.65,.047,.021),paint);
   float beacon=band(z,557.36,.87)+band(z,511.,.46)+band(z,494.9,.55);
   trimLight=vec3(1.,.029,.008)*beacon*(.45+2.5*night)*(.34+.66*smoothstep(.1,.8,cos(clock*4.1)));
  }else if(z>337.96&&z<373.2||z>447.73&&z<457.7){
   float mullion=strip(az*(z>400.?28.:84.),.051);
   float floorBar=strip((z-350.32)/2.64,.06);
   float windowBand=band(z,352.96,2.67)+band(z,451.49,1.2);
   float grating=strip(az*154.,.078);
   glazing=clamp(windowBand,0.,1.)*(1.-floorBar)*(1.-mullion);
   float bubble=band(z,342.8,3.8);
   diffuseColor.rgb=mix(vec3(.67,.654,.62),vec3(.235,.271,.286),bubble);
   float hood=band(z,363.4,3.38);
   float panel=strip(az*44.,.021);
   float fascia=band(z,369.,.18)+band(z,371.76,.15);
   diffuseColor.rgb*=1.-.21*grating*bubble-.15*panel*hood-.37*fascia;
   diffuseColor.rgb*=1.-.19*band(z,348.44,1.71);
   glassTint*=.65+.36*hashPane(floor(vec2(az*84.,z/2.64)));
   trimLight+=night*(vec3(1.,.596,.229)*glazing*.65+
     vec3(.064,.272,1.)*bubble*.55+vec3(1.,.052,.011)*band(z,363.8,3.4)*.9);
  }else if(z>15.){
   float track=strip(az*3.+.094,.123)*(1.-smoothstep(7.82,9.22,length(local)));
   float rail=strip(az*3.+.094,.014);
   float segment=strip(z/3.8,.017);
   glazing=track*(1.-rail)*(1.-.74*segment);
   diffuseColor.rgb=vec3(.585,.544,.487)*(1.-.12*segment);
   float lift=band(z,175.+150.*sin(floor(az*3.+.594)*2.0944+clock*.039),1.7);
   glassTint=mix(glassTint,vec3(.55,.202,.076),lift);
   trimLight+=night*(vec3(.98,.062,.023)*(.16+.64*track)+track*lift*vec3(1.,.69,.4));
  }
 }else if(part<1.5){
  float radius=length(arena);
  float row=strip(z/.83,.199);
  float aisle=strip(atan(arena.y,arena.x)*6.3662,.048);
  if(z>55.){
   // Standing seams and translucent skylight strips on the open roof.
   float seam=strip(arena.x/3.7,.023);
   float truss=strip((arena.y-48.)/13.8,.026);
   diffuseColor.rgb=vec3(.774,.781,.755)*(1.-.26*seam-.36*truss);
   glazing=.47*strip((arena.x+6.)/24.,.047);
  }else if(radius<99.&&abs(face.z)>.22&&z<52.){
   vec3 seats=mix(vec3(.018,.065,.21),vec3(.071,.128,.255),row);
   float seat=strip(atan(arena.y,arena.x)*131.1437,.132);
   seats*=1.-.33*seat;
   seats+=vec3(.012,.014,.027)*step(.77,hashPane(floor(arena*.45)));
   diffuseColor.rgb=mix(seats,vec3(.39,.389,.357),aisle);
  }else{
   float windowBand=band(z,30.48,3.4)+band(z,21.8,1.9);
   float pillar=strip(atan(arena.y,arena.x)*15.2789,.094);
   diffuseColor.rgb=mix(vec3(.497,.457,.387),vec3(.085,.132,.235),band(z,44.,.83));
   glazing=windowBand*(1.-pillar);
   trimLight+=night*(glazing*vec3(.25,.14,.074)+vec3(.06,.185,.9)*band(z,42.,.45));
  }
 }else if(part<2.5){
  vec2 local=site.xy-vec2(225.94,1217.67);
  float az=atan(local.y,local.x)/6.28318530718;
  float bay=strip(az*112.,.054);
  float sill=strip((z-24.16)/3.72,.096);
  float ribs=strip(az*124.,.227);
  float inside=1.-smoothstep(34.,37.,length(local));
  float blinds=step(.68,hashPane(floor(vec2(az*48.,(z-24.16)/3.72))));
  glassTint=mix(glassTint,vec3(.26,.237,.224),blinds*step(.54,fract((z-24.16)/3.72)));
  float wall=1.-smoothstep(.19,.37,abs(face.z));
  glazing=wall*inside*(1.-bay)*(1.-sill);
  diffuseColor.rgb=vec3(.63,.613,.566)*(1.-wall*(1.-inside)*ribs*.49);
  if(z<24.26&&length(local)>24.){
   vec2 tile=mat2(.95106,-.309,.309,.95106)*local;
   diffuseColor.rgb*=.82-.18*max(strip(tile.x/3.,.01),strip(tile.y/3.,.01));
  }
  if(z<34.&&length(local)<24.){
   diffuseColor.rgb=vec3(.45,.471,.465)*(1.-.38*bay);
   glazing*=band(z,31.,1.95);
  }
  trimLight+=night*glazing*step(.56,hashPane(floor(vec2(az*58.,z/3.72))))*vec3(.65,.453,.204);
 }else if(part<3.5){
  trimLight+=night*vec3(1.,.416,.151);
 }else{
  diffuseColor.rgb=fieldColor(arena);
  trimLight+=diffuseColor.rgb*.28;
 }
 vec3 reflectedSky=mix(hazeCol,skyCol,smoothstep(.02,.84,ray.z));
 diffuseColor.rgb=mix(diffuseColor.rgb,glassTint,glazing);
 diffuseColor.rgb*=1.-.15*wet+.057*dust;
 if(glazing>.001){
  float reflectedWindows=hashPane(floor(ray.xy*18.));
  reflectedSky*=mix(.51+.17*reflectedWindows,1.,smoothstep(-.085,.22,ray.z));
 }
 totalEmissiveRadiance+=trimLight+glazing*reflectedSky*(.094+.52*glassAngle+.13*smoothstep(-.21,.12,ray.z));
`;

// Gate corridors and hangars at CYTZ use measured building outlines.
// A filtered wall-space treatment keeps the two sets of finishes distinct.
export const terminalFacade=`
 vec2 m=vec2(kind.z,streetHeight);
 vec2 px=max(vec2(.006),fwidth(m));
 bool hangar=seed<.52;
 float clarity=1.-smoothstep(.09,.72,max(px.x,px.y));
 float groove=(1.-smoothstep(.004,.021+px.x,abs(mod(m.x,.23)-.115)))*min(1.,.034/px.x);
 float trim=(1.-smoothstep(.018,.055+px.y,abs(mod(m.y,1.14)-.57)))*min(1.,.14/px.y);
 vec3 sheet=vec3(.46,.49,.505)*(.93-.48*groove-.16*trim);
 float bay=abs(mod(m.x,hangar?5.7:1.62)-(hangar?2.85:.81));
 float frame=1.-smoothstep(.034,.066+px.x,bay);
 float glazing=hangar
  ? 1.-smoothstep(.4,.51+px.y,abs(m.y-6.4))
  : 1.-smoothstep(1.18,1.38+px.y,abs(mod(m.y,3.6)-2.11));
 float post=1.-smoothstep(.07,.14+px.x,abs(mod(m.x,8.1)-.81));
 vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
 vec3 ray=reflect(-veye,n);
 float sky=smoothstep(-.1,.14,ray.z);
 vec3 glass=mix(vec3(.021,.059,.081),hazeCol*.45+skyCol*.26,sky);
 float shutter=1.-smoothstep(9.,9.5,m.y);
 if(hangar)sheet=mix(sheet,vec3(.25,.285,.32)*(.96-.36*trim-.3*frame*clarity),shutter);
 float pane=glazing*(1.-frame*clarity)*(1.-post*clarity);
 float accent=1.-smoothstep(.07,.19+px.y,abs(m.y-3.65));
 diffuseColor.rgb=mix(sheet,glass,pane);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.021,.082,.135),accent);
 diffuseColor.rgb*=mix(.54,1.,smoothstep(.12,1.5,m.y));
 luminous+=pane*(skyCol*.126+.55*night*vec3(1.,.75,.39)*(.7+.3*floor(mod(m.x*.616,2.))));
`;
