import {unzlibSync} from 'fflate';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Abort if a response stalls, but allow a slow link to keep making progress.
export async function download(name,meta,progress=()=>{},optional=false){
 const url='Content/City/'+(meta?.url??name);
 for(let attempt=0;attempt<3;attempt++){
  const controller=new AbortController();
  let timer;
  function heartbeat(){clearTimeout(timer);timer=setTimeout(()=>controller.abort(),25000)}
  try{
   heartbeat();
   const response=await fetch(url,{signal:controller.signal,cache:attempt?'reload':meta?'force-cache':'default',
    priority:optional?'low':'auto'});
   if(!response.ok)throw Error('HTTP '+response.status);
   let data;
   if(meta&&response.body){
    data=new Uint8Array(meta.bytes);
    const reader=response.body.getReader();
    let offset=0;
    while(true){
     const {done,value}=await reader.read();
     if(done)break;
     heartbeat();
     if(offset+value.length>data.length)throw Error('Unexpected file size');
     data.set(value,offset);offset+=value.length;progress(offset);
    }
    if(offset!==data.length)throw Error('Incomplete transfer');
   }else data=new Uint8Array(await response.arrayBuffer());
   if(meta){
    if(data.byteLength!==meta.bytes)throw Error('Wrong asset size');
    if(globalThis.crypto?.subtle){
     const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
     const id=Array.from(hash.slice(0,8),x=>x.toString(16).padStart(2,'0')).join('');
     if(id!==meta.rev)throw Error('Map revision mismatch');
    }
   }
   progress(data.byteLength);
   return meta?.packed?unzlibSync(data):data;
  }catch(error){
   controller.abort();
   if(attempt===2)throw Error('Could not load '+name+' ('+error.message+')');
   await delay(400*2**attempt);
  }finally{clearTimeout(timer)}
 }
}

// Begin with the terrain and skyline so their mesh workers can run during
// the remainder of the download. Keep in-flight network work bounded.
export async function fetchMap(files,site,notify,prepare){
 const names=files.map(f=>site?f.replace('.jpg','.webp'):f);
 const order=[3,8,4,5,7,0,1,2,6,9,...files.slice(10).map((_,i)=>10+i)];
 const sizes=names.map(name=>site?.[name]?.bytes??1),received=sizes.map(()=>0);
 const total=sizes.reduce((a,b)=>a+b,0);
 const result=[];
 let started=false,failed=false,building;
 async function next(){
  try{
   while(!failed&&order.length){
    const i=order.shift(),name=names[i];
    const report=n=>{
     received[i]=Math.max(received[i],site?n:1);
     notify(received.reduce((a,b)=>a+b,0)/total);
    };
    result[i]=await download(name,site?.[name],site?report:undefined);
    if(!site)report(1);
    if(!started&&result[3]&&result[8]){
     started=true;
     building=prepare(result[3],result[8]);
     // The other runners may fail or finish before the workers settle.
     building.catch(()=>{failed=true});
    }
   }
  }catch(error){failed=true;throw error}
 }
 await Promise.all(Array.from({length:4},next));
 await building;
 return result;
}
