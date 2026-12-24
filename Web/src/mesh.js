import {permanent} from './layers.js';

// Called by the tile worker and by the synchronous warm-up path. The fixed
// archive owns each long-range object outright. Local geometry never replaces
// it and never duplicates it, including 1 km seams and changes of quality.
export function meshData(atlas,ids,resident){
 const positions=[],info=[],indices=[],shared=new Map();
 const layer=resident?0:10;
 function vert(x,y,z,type,seed=0,u=0){
  positions.push(x,y,z);info.push(type+layer,seed,u);
 }
 for(const id of ids){
  const tile=atlas.tiles.get(id);
  for(const f of atlas.read(id)){
   const {type,value,p,n,tri,cx,cy,roof,base}=f;
   if(!resident && permanent(type,value,tile.x,tile.y))continue;
   const a=positions.length/3;
   if(type===1){
    const hash=Math.abs(Math.sin(cx*.034+cy*.045)*7919)%1;
    const seed=value>46?.53+hash*.47:hash*.5;
    for(let i=0;i<n;i++)vert(p[2*i],p[2*i+1],roof,2,seed);
    for(const index of tri)indices.push(a+index);
    for(let j=0;j<n;j++){
     const x=p[j*2],y=p[j*2+1],x2=p[(j*2+2)%p.length],y2=p[(j*2+3)%p.length];
     const len=Math.hypot(x2-x,y2-y);if(len<.01)continue;
     const k=positions.length/3;
     vert(x,y,base,1,seed,0);vert(x2,y2,base,1,seed,len);
     vert(x2,y2,roof,1,seed,len);vert(x,y,roof,1,seed,0);
     indices.push(k,k+1,k+2,k,k+2,k+3);
    }
   }else if(type===2){
    // Weld the 32 m lattice and clipped vertices inside this batch. Every
    // batch evaluates its border from the same terrain function.
    const map=[];
    for(let j=0;j<p.length;j+=2){
     const x=p[j],y=p[j+1],key=Math.round(x*10)*1000000+Math.round(y*10);
     let q=shared.get(key);
     if(q===undefined){
      q=positions.length/3;shared.set(key,q);vert(x,y,atlas.alt(x,y),3);
     }
     map.push(q);
    }
    for(const k of tri)indices.push(map[k]);
    // Vertical shoreline faces close the underside where the ground
    // meets the water. Internal grid edges have no exposed cross section.
    for(let j=0;j<n;j++){
     const i=2*j,x=p[i],y=p[i+1],u=p[(i+2)%p.length],v=p[(i+3)%p.length];
     if((x===u&&x%32===0)||(y===v&&y%32===0))continue;
     const k=positions.length/3;
     vert(x,y,-.52,8);vert(u,v,-.52,8);
     vert(u,v,atlas.alt(u,v),8);vert(x,y,atlas.alt(x,y),8);
     indices.push(k,k+1,k+2,k,k+2,k+3);
    }
   }else if(type<=4){
    // The ortho layer already supplies vegetation and real markings in the
    // detailed core. Overlaying flat paint here washed out the airport.
    if(type===4&&cx>-1650&&cx<2650&&cy<-750&&cy>-3980)continue;
    for(let j=0;j<p.length;j+=2){
     const x=p[j],y=p[j+1],z=atlas.alt(x,y);
     vert(x,y,z+(type===4?.10:.3),type===4?4:5);
    }
    for(const k of tri)indices.push(a+k);
   }else{
    // Runways, rail and lanes are sharper in the underlying orthophoto.
    const dock=type===5&&value<4;
    if(type===8||type===7||(!dock&&type===5&&value<8))continue;
    for(let j=2;j<p.length;j+=2){
     const x=p[j-2],y=p[j-1],x1=p[j],y1=p[j+1],dx=x1-x,dy=y1-y,l=Math.hypot(dx,dy);
     if(l<.1)continue;
     const u=dy/l*value*.5,v=-dx/l*value*.5,k=positions.length/3;
     const corners=[[x+u,y+v],[x1+u,y1+v],[x1-u,y1-v],[x-u,y-v]];
     for(const [e,r] of corners)vert(e,r,dock?.43:atlas.alt(e,r)+.36,dock?7:6,type===6?1:0);
     indices.push(k,k+1,k+2,k,k+2,k+3);
     if(dock){
      for(const [e,r] of corners)vert(e,r,-.45,8);
      for(let s=0;s<4;s++){
       const m=k+s,o=k+(s+1)%4;indices.push(m,o,o+4,m,o+4,m+4);
      }
     }
    }
   }
  }
 }
 return {position:new Float32Array(positions),info:new Float32Array(info),
  index:positions.length/3<65536?new Uint16Array(indices):new Uint32Array(indices)};
}
