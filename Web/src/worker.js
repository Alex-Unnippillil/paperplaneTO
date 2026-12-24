import {Atlas} from './world.js';
import {meshData} from './mesh.js';
let atlas;
self.onmessage=({data})=>{
 if(data.city){atlas=new Atlas(data.city,data.grid,data.route,true);return}
 // Permanent 2 km groups and streamed 1 km tiles share the same mesher.
 const result=meshData(atlas,data.ids??[data.id],Boolean(data.ids));
 self.postMessage({id:data.id,ticket:data.ticket,result},[result.position.buffer,result.info.buffer,result.index.buffer,result.normal.buffer]);
};
