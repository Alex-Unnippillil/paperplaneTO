import {Atlas} from './world.js';
import {meshData} from './mesh.js';
let atlas;
self.onmessage=({data})=>{
 if(data.city){atlas=new Atlas(data.city,data.grid,data.route,true);return}
 const result=meshData(atlas,[data.id],false);
 self.postMessage({...data,result},[result.position.buffer,result.info.buffer,result.index.buffer,result.normal.buffer]);
};
