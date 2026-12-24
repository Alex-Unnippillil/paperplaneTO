import {unzlibSync} from 'fflate';

// A single 512 m bucket includes every centreline within 40 m of its
// boundary. Decode only the offsets at startup and scan only this bucket
// at flight time. The index works before the first street mesh is ready.
const span=512;
const bucket=(x,y)=>x*4096+y;
export class StreetIndex{
 constructor(packed){
  const data=unzlibSync(packed),view=new DataView(data.buffer,data.byteOffset,data.length);
  if(view.getUint32(0)!==0x50545231)throw Error('Invalid street index');
  const bytes=view.getUint32(4,true),count=view.getUint32(8,true);
  const labels=new TextDecoder().decode(data.subarray(12,12+bytes)).replace(/\0$/,'');
  this.names=labels.split('\n').map(s=>{
   const [name,sign=name]=s.split('\t');
   return {name,sign};
  });
  const words=this.words=new Int16Array(data.buffer,data.byteOffset+12+bytes);
  this.cells=new Map();
  let at=0;
  for(let cell=0;cell<count;cell++){
   const key=bucket(words[at++],words[at++]);
   this.cells.set(key,at);
   const n=words[at++];
   for(let i=0;i<n;i++)at+=3+2*words[at+2];
  }
  if(at!==words.length)throw Error('Truncated street index');
 }

 // Distance to the actual line segment, including the end cap. Prefer
 // continuing along the same street when passing a transverse street.
 // Angles use the absolute dot product so either direction works.
 nearest(x,y,yaw,previous=null,sign=false){
  const i=Math.floor(x/span),j=Math.floor(y/span);
  let k=this.cells.get(bucket(i,j));
  if(k===undefined)return null;
  const a=this.words,n=a[k++],east=Math.sin(yaw),north=Math.cos(yaw);
  const px=(x-i*span)*10,py=(y-j*span)*10;
  let best=null,score=Infinity;
  for(let row=0;row<n;row++){
   const label=this.names[a[k++]],half=a[k++]*.05,count=a[k++];
   let ax=a[k++],ay=a[k++];
   const current=label===previous;
   const range=sign?2:half+(current?22:17);
   for(let h=1;h<count;h++){
    const dx=a[k++],dy=a[k++],u=px-ax,v=py-ay;
    ax+=dx;ay+=dy;
    const length2=dx*dx+dy*dy;
    if(!length2)continue;
    const t=Math.max(0,Math.min(1,(dx*u+dy*v)/length2));
    const d2=(u-dx*t)**2+(v-dy*t)**2;
    if(d2>range*range*100)continue;
    const alignment=Math.abs(east*dx+north*dy)/Math.sqrt(length2);
    if(sign&&alignment<.88)continue;
    const s=Math.sqrt(d2)*.1+7*(1-alignment)-.14*half-(current?4.5:0);
    if(s<score){best=label;score=s}
   }
  }
  return best;
 }
}

export class StreetCaption{
 constructor(index){this.index=index;this.reset()}
 reset(){
  this.label=null;this.low=false;this.lastX=Infinity;
 }
 update(x,y,agl,yaw){
  // Clear on climb and use a separate re-entry threshold so terrain
  // undulations or a shallow bank cannot repeatedly flash the caption.
  this.low=agl<=(this.low?120:105);
  if(!this.low){this.label=null;this.lastX=Infinity;return null}
  const d=(x-this.lastX)**2+(y-this.lastY)**2;
  if(d<1&&Math.abs(yaw-this.lastYaw)<.09)return this.label;
  this.lastX=x;this.lastY=y;this.lastYaw=yaw;
  this.label=this.index.nearest(x,y,yaw,d>65**2?null:this.label);
  return this.label;
 }
}
