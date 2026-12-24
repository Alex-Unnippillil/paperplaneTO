import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {readFileSync as read, writeFileSync as write, mkdirSync, rmSync, copyFileSync} from 'node:fs';
import sharp from 'sharp';
import {surveyCells,tileName,nearCells,nearName} from './src/survey-grid.js';
import {bake} from './bake.mjs';

// Build only the playable site. Never stage .git, build tools or local saves.
export const output='../Releases/Pages';
export async function stage(base,archive,assets){
 rmSync(output,{recursive:true,force:true});
 const dest=output+'/Content/City/';
 mkdirSync(dest,{recursive:true});
 for(const file of ['NOTICE.md','.nojekyll'])copyFileSync('../'+file,output+'/'+file);
 const manifest={};
 const put=(name,data,packed=false)=>{
  const sha=createHash('sha256').update(data).digest('hex');
  const rev=sha.slice(0,16),url=name.replace(/(\.[a-z]+)$/,'-'+rev+'$1');
  write(dest+url,data);
  manifest[name]={bytes:data.length,rev,packed,url};
 };
 // Keep every collision footprint and every locally rendered feature.
 // Land, shorelines and highways are already in the permanent horizon.
 const flight=bake(archive,(type,value)=>type===1||type===4||(type===5&&value>=8));
 const stride=Math.ceil(flight.length/3);
 for(let i=0;i<3;i++)put(assets[i],flight.subarray(stride*i,(i+1)*stride));
 for(const name of assets.slice(3)){
  const source=read(base+'/'+name);
  if(name.endsWith('.jpg')){
   put(name,source);
   // These are the first mip levels shown during startup. Higher levels
   // use the original survey photographs without a second lossy encode.
   const mip=await sharp(source).resize({width:2304,withoutEnlargement:true}).webp({quality:84}).toBuffer();
   put(name.replace('.jpg','.webp'),mip);
  }else if(name==='Horizon.bin'||name==='Streets.bin')put(name,source);
  else put(name,deflateSync(source,{level:9}),true);
 }
 for(const [i,j] of surveyCells(JSON.parse(read(base+'/Route.json')))){
  const name=tileName(i,j);
  put(name,read(base+'/Detail/'+name));
 }
 for(const [i,j] of nearCells(JSON.parse(read(base+'/Route.json')))){
  const name=nearName(i,j);
  put(name,read(base+'/Detail/'+name));
 }
 const total=assets.reduce((n,name)=>n+manifest[name.replace('.jpg','.webp')].bytes,0);
 console.log('Initial map payload',total,'bytes. Full photographs are optional upgrades.');
 return manifest;
}
