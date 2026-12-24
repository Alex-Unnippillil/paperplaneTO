import {Atlas} from './src/world.js';
import {readFileSync as read, mkdirSync, writeFileSync as write} from 'node:fs';
import {buildSync} from 'esbuild';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const base=process.env.PTO_CITY || '../Content/City';
const standalone=process.argv.includes('--offline');
const src=buildSync({entryPoints:['src/main.js'],bundle:true,minify:true,write:false,format:'iife',target:'es2021',legalComments:'inline'}).outputFiles[0].text;
const credits=['three','fflate'].map(d=>read('node_modules/'+d+'/LICENSE','utf8')).join('\n\n');
const assets=['Toronto.0.bin','Toronto.1.bin','Toronto.2.bin','Terrain.bin','Toronto.jpg','City.jpg','Landmarks.bin'];
const route=JSON.parse(read(base+'/Route.json'));
// A small static skyline keeps distant towers visible beyond the streaming radius.
const atlas=new Atlas(new Uint8Array(Buffer.concat(assets.slice(0,3).map(f=>read(base+'/'+f)))),new Uint8Array(read(base+'/Terrain.bin')),route);
const skyline=[];
for(const id of atlas.tiles.keys())for(const b of atlas.read(id)){
 if(b.type!==1||b.value<58||b.east-b.west<4||b.north-b.south<4)continue;
 skyline.push([b.cx,b.cy,b.roof-b.value,b.east-b.west,b.north-b.south,b.value].map(Math.round));
}
const data=standalone ? assets.map(file=>read(base+'/'+file).toString('base64')):null;
let html=read('src/shell.html','utf8').replace('/*css*/',()=>read('src/style.css','utf8'))
 .replace('<!--LEGAL-->',()=>credits.replaceAll('&','&amp;').replaceAll('<','&lt;'))
 .replace('/*code*/',()=> 'const WORLD='+JSON.stringify(route)+', SKYLINE='+JSON.stringify(skyline)+', FILES='+JSON.stringify(assets)+', PACK='+JSON.stringify(data)+';\n'+src.replace(/<\/script/gi,'<\\/script'));
if(standalone)mkdirSync('../Releases',{recursive:true});
write(standalone?'../Releases/PaperplaneTO.html':'../Play.html',html);
