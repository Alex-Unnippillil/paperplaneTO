// Extract an independently indexed, lossless subset of the game archive. The
// fixed shoreline and towers never switch LOD when local meshes stream in.
import {inflateSync,deflateSync} from 'node:zlib';
import {permanent} from './src/layers.js';
export function bake(source,include=permanent) {
 const count=source.readUInt32LE(4),header=Buffer.alloc(8+count*20),chunks=[header];
 source.copy(header,0,0,8);
 let cursor=header.length;
 for(let t=0;t<count;t++){
  const off=8+20*t;
  const x=source.readInt32LE(off),y=source.readInt32LE(off+4),begin=source.readUInt32LE(off+8);
  const b=inflateSync(source.subarray(begin,begin+source.readUInt32LE(off+12)));
  const out=Buffer.allocUnsafe(b.length);
  let pos=4,n=0,j=4;
  for(let i=0;i<b.readUInt32LE(0);i++){
   const next=pos+7+4*b.readUInt16LE(pos+3)+6*b.readUInt16LE(pos+5);
   if(include(b[pos],b.readUInt16LE(pos+1)/10,x,y)){
    b.copy(out,j,pos,next);j+=next-pos;n++;
   }
   pos=next;
  }
  if(pos!==b.length) throw Error('Invalid input tile');
  out.writeUInt32LE(n,0);
  const compressed=deflateSync(out.subarray(0,j),{level:6});
  header.writeInt32LE(x,off);header.writeInt32LE(y,off+4);
  header.writeUInt32LE(cursor,off+8);header.writeUInt32LE(compressed.length,off+12);
  header.writeUInt32LE(j,off+16);
  chunks.push(compressed);cursor+=compressed.length;
 }
 return Buffer.concat(chunks);
}
