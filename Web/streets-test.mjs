import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {StreetIndex,StreetCaption} from './src/street-names.js';
import {terrain} from './src/world.js';

const data=name=>read(new URL('../Content/City/'+name,import.meta.url));
const index=new StreetIndex(data('Streets.bin'));
const caption=new StreetCaption(index),alt=terrain(data('Terrain.bin'));
assert.equal(index.names.length,10873);
assert.equal(index.cells.size,2550);
assert.equal(index.names.some(l=>!l.name||!l.sign||l.name==='None'),false);
for(const [x,y,angle,expected] of [
 [603,479,-.304,'Bay Street'],[-17262,4568,1.7,'Dixon Road'],
 [-2537,14935,-.2,'Yonge Street'],[6081,20127,-.3,'Kennedy Road'],
 [10741,20560,-.33,'Markham Road'],[534.7,686.1,1.27,'King Street West'],
 [534.7,686.1,-.3,'Bay Street']
]){
 const label=index.nearest(x,y,angle);
 assert.equal(label.name,expected);
 assert.equal(index.nearest(x,y,angle+Math.PI),label);
}
assert(alt(-2537,14935)>105,'test site needs real upland terrain');
assert.equal(caption.update(-2537,14935,26,-.2).name,'Yonge Street');
assert.equal(caption.update(-2537,14935,118,-.2).name,'Yonge Street');
assert.equal(caption.update(-2537,14935,121,-.2),null);
assert.equal(caption.update(-2537,14935,112,-.2),null);
assert.equal(caption.update(-2537,14935,105,-.2).name,'Yonge Street');
for(const [x,y] of [[0,-2260],[-360,-903],[880,-2290],[-1328,-1719],[22100,24800]]){
 assert.equal(caption.update(x,y,40,.26),null);
}
// A northbound glider crosses Wellington, King, Adelaide, Temperance,
// Richmond and two index boundaries without flashing their names.
caption.reset();
for(let d=0;d<566;d++){
 const x=603+Math.sin(-.304)*d,y=479+Math.cos(-.304)*d;
 assert.equal(caption.update(x,y,19,-.304).name,'Bay Street');
}
caption.reset();
const king=[534.7,686.1];
assert.equal(caption.update(...king,11,-.3).name,'Bay Street');
assert.equal(caption.update(...king,11,1.27).name,'King Street West');
assert.equal(index.nearest(...king,1.27,null,true).sign,'King St W');
assert.equal(index.nearest(...king,-.3,null,true).sign,'Bay St');
assert.equal(index.nearest(603,479,1.26,null,true),null);
caption.reset();assert.equal(caption.label,null);
console.log('Street index, district samples, intersection direction, altitude and water clearance passed.');
