// Optional importer, separate from npm run pages. Production never depends
// on the municipal service. Accept only RGB images at the requested size.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdirSync,readFileSync,existsSync,writeFileSync,renameSync} from 'node:fs';
import sharp from 'sharp';
import {surveyCells,tileName,stride,apron,edgePixels,nearName,nearStride,nearApron,nearCells} from './src/survey-grid.js';

const run=promisify(execFile),base='../Content/City',out=base+'/Detail',cache='../work/ortho';
const route=JSON.parse(readFileSync(base+'/Route.json'));
const close=process.argv.includes('--close');
const jobs=close?nearCells(route):surveyCells(route);
const side=close?nearStride:stride, border=close?nearApron:apron;
mkdirSync(out,{recursive:true});mkdirSync(cache,{recursive:true});
const url='https://gis.toronto.ca/arcgis/rest/services/basemap/cot_ortho/MapServer/export';
const origin=[630090.9167371086,4833438.603138907];
const failures=[];
async function worker(){
 while(jobs.length){
  const [i,j]=jobs.shift(),name=close?nearName(i,j):tileName(i,j),file=out+'/'+name;
  if(existsSync(file))continue;
  const raw=cache+'/'+name.replace('.webp','.jpg');
  const x=origin[0]+i*side-border,y=origin[1]+j*side-border,span=side+2*border;
  const query='?bbox='+[x,y,x+span,y+span].join(',')+'&bboxSR=32617&imageSR=32617&size='+edgePixels+','+edgePixels+'&format=jpg&f=image';
  try{
   if(!existsSync(raw)){
    await run('curl',['-fsSL','--max-time','85','--retry','2',url+query,'-o',raw+'.part']);
    const meta=await sharp(raw+'.part').metadata();
    if(meta.width!==edgePixels||meta.height!==edgePixels||meta.channels!==3||meta.format!=='jpeg')throw Error('Unexpected panel');
    renameSync(raw+'.part',raw);
   }
   const photo=sharp(raw);
   const state=await photo.stats();
   if(state.channels.every(c=>c.stdev<1.5))throw Error('Empty panel');
   let result;
   for(const quality of (close?[86,82,78,74,70]:[82,78,73,68])){
    result=await photo.clone().webp({quality,effort:4}).toBuffer();
    if(result.length<990000)break;
   }
   writeFileSync(file+'.part',result);renameSync(file+'.part',file);
   console.log(name,result.length);
  }catch(error){failures.push(name);console.error(name,error.message)}
 }
}
await Promise.all([worker(),worker(),worker()]);
if(failures.length)throw Error('Missing panels '+failures.join(', '));
