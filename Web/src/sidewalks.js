// A road strip always has four corners. Build sidewalks in a second pass
// so cars and crosswalks continue to share the original road coordinates.
// Both kerbs share each bend's miter, and stop short of the intersection.
export function sidewalks(atlas,positions,info,indices,vert,first,width,length){
 if(length<28)return;
 const rim=width>=11?2.55:1.75,scale=2*rim/width;
 const end=positions.length/3,clearance=width>=11?9.15:8.4;
 const level=.5+.006*(width-8);
 for(const side of [0,3]){
  let last;
  for(let k=first;k<end;k+=4){
   const start=info[3*k+2],stop=info[3*k+5];
   const a=Math.max(clearance,start),b=Math.min(length-clearance,stop);
   if(b-a<.01)continue;
   const offset=3*(k+side),step=side?-3:3,other=3*(k+3-side);
   function section(s){
    const t=(s-start)/(stop-start);
    const x=positions[offset]+(positions[offset+step]-positions[offset])*t;
    const y=positions[offset+1]+(positions[offset+step+1]-positions[offset+1])*t;
    const z=positions[offset+2]+(positions[offset+step+2]-positions[offset+2])*t;
    const oppositeX=positions[other]+(positions[other-step]-positions[other])*t;
    const oppositeY=positions[other+1]+(positions[other-step+1]-positions[other+1])*t;
    const ramp=Math.min(1,(Math.min(s,length-s)-clearance)/1.65);
    const reach=scale*(.72+.28*ramp)*.5;
    const u=x+(x-oppositeX)*reach,v=y+(y-oppositeY)*reach;
    const top=z+.025+.115*ramp,out=atlas.alt(u,v)+level-.115*(1-ramp);
    const id=positions.length/3,d=s-clearance;
    vert(x,y,z-.025,9,-.14,d);
    vert(x,y,top,9,0,d);
    vert(u,v,out,9,rim,d);
    vert(u,v,out-.79,9,rim+.67,d);
    if(last!==undefined){
     for(let h=0;h<3;h++){
      const m=last+h,n=id+h;
      if(side)indices.push(m,n,n+1,m,n+1,m+1);
      else indices.push(m,n+1,n,m,m+1,n+1);
     }
    }
    last=id;
   }
   if(last===undefined)section(a);
   // Drop kerbs only on the short wheelchair ramp near a zebra crossing.
   if(a<clearance+1.65&&clearance+1.65<b)section(clearance+1.65);
   if(a<length-clearance-1.65&&length-clearance-1.65<b)section(length-clearance-1.65);
   section(b);
  }
 }
}

export const walkShader=`
 float along=kind.z,across=kind.y;
 vec2 paving=vec2(across-.21,along);
 vec2 px=max(vec2(.015),fwidth(paving));
 float closeUp=1.-smoothstep(.12,.68,max(px.x,px.y));
 float slab=rnd(floor(paving.yx/vec2(1.56,1.19))+floor(vWorld.xy*.006));
 vec3 cement=mix(vec3(.277,.259,.236),vec3(.376,.367,.35),slab);
 diffuseColor.rgb=mix(vec3(.285,.279,.263),cement,closeUp);
 if(closeUp>.001){
  vec2 pitch=vec2(1.19,1.56);
  vec2 cut=abs(mod(paving+pitch*.5,pitch)-pitch*.5);
  vec2 joint=(1.-smoothstep(vec2(.003),px+.014,cut))*min(vec2(1.),.057/px);
  float kerb=1.-smoothstep(.185-px.x,.215+px.x,across);
  float grit=fb(vWorld.xy*5.2)-.5;
  diffuseColor.rgb+=vec3(.045*kerb+.057*grit+.075*(fb(vWorld.xy*.55)-.5))*closeUp;
  diffuseColor.rgb*=1.-(.5*max(joint.x,joint.y)+.26*(1.-smoothstep(-.08,.03,across)))*closeUp;
  float pad=1.-smoothstep(.5-px.y,.52+px.y,abs(along-.59));
  pad*=smoothstep(.1,.23,across)*(1.-smoothstep(1.4,1.58,across));
  float bump=length(mod(paving,.064)-.032);
  float stud=(1.-smoothstep(.009,.022,bump))*(1.-smoothstep(.015,.053,max(px.x,px.y)));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.163,.079)*(.88+stud*.32),pad*closeUp);
 }
`;
