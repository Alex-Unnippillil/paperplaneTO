import {CanvasTexture,SRGBColorSpace} from 'three';

// One atlas shared by the whole junction batch. Reuse slots across
// rebuilds so crossing a block rarely requires painting more than a name.
export function streetSigns(){
 if(typeof document==='undefined')return null;
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=1024;
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)return null;
 const map=new CanvasTexture(canvas);
 map.colorSpace=SRGBColorSpace;map.anisotropy=4;
 const cells=new Map();
 return {map,write(labels,count,slots){
  const wanted=new Set(labels.slice(0,count));
  let dirty=false;
  for(const name of cells.keys())if(!wanted.has(name))cells.delete(name);
  const used=new Set(cells.values());
  let next=0;
  for(let i=0;i<count;i++){
   const name=labels[i];
   slots[i]=-1;
   if(!name)continue;
   if(!cells.has(name)){
    while(used.has(next))next++;
    if(next>=64)continue;
    const x=next%4*256,y=(next>>2)*64;
    ctx.fillStyle='#154b85';ctx.fillRect(x,y,256,64);
    ctx.fillStyle='#f6faff';
    ctx.fillRect(x+6,y+7,244,2);
    ctx.fillRect(x+6,y+55,244,2);
    ctx.font='bold 34px Arial, sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(name,x+128,y+34,231);
    cells.set(name,next);used.add(next++);dirty=true;
   }
   slots[i]=cells.get(name);
  }
  if(dirty)map.needsUpdate=true;
 }};
}
