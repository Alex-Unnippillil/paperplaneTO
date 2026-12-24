import {bake} from './bake.mjs';
import {readFileSync as read, mkdirSync, writeFileSync as write} from 'node:fs';
import {buildSync} from 'esbuild';
import {fileURLToPath} from 'node:url';

process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const base=process.env.PTO_CITY || '../Content/City';
const standalone=process.argv.includes('--offline');
const pages=process.argv.includes('--pages');
if(pages&&standalone)throw Error('Choose either --pages or --offline');
const worker=buildSync({entryPoints:['src/worker.js'],bundle:true,minify:true,write:false,format:'iife',target:'es2021'}).outputFiles[0].text;
const src=buildSync({entryPoints:['src/main.js'],bundle:true,minify:true,write:false,format:'iife',target:'es2021',legalComments:'inline'}).outputFiles[0].text;
const credits=['three','fflate'].map(d=>read('node_modules/'+d+'/LICENSE','utf8')).join('\n\n');
const assets=['Toronto.0.bin','Toronto.1.bin','Toronto.2.bin','Terrain.bin','Toronto.jpg','City.jpg','Landmarks.bin','Islands.jpg','Horizon.bin','Canopy.bin','Streets.bin'];
const route=JSON.parse(read(base+'/Route.json'));
const archive=Buffer.concat(assets.slice(0,3).map(f=>read(base+'/'+f)));
const horizon=bake(archive);
write(base+'/Horizon.bin',horizon);
const site=pages?await (await import('./pages.mjs')).stage(base,archive,assets):null;
const data=standalone ? assets.map(file=>read(base+'/'+file).toString('base64')):null;
let html=read('src/shell.html','utf8').replace('/*css*/',()=>read('src/style.css','utf8'))
 .replace('<!--LEGAL-->',()=>credits.replaceAll('&','&amp;').replaceAll('<','&lt;'))
 .replace('/*code*/',()=> 'const SITE='+JSON.stringify(site)+', WORLD='+JSON.stringify(route)+', FILES='+JSON.stringify(assets)+', WORKER='+JSON.stringify(worker).replaceAll('<','\\u003c')+', PACK='+JSON.stringify(data)+';\n'+src.replace(/<\/script/gi,'<\\/script'));
if(standalone)mkdirSync('../Releases',{recursive:true});
write(pages?'../Releases/Pages/index.html':standalone?'../Releases/PaperplaneTO.html':'../Play.html',html);
