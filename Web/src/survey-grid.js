// 512 m cores with an 8 m apron on each side for texture filtering.
export const stride=512, apron=8, edgePixels=2112;
export const tileName=(i,j)=>'Survey'+(i+50)+''+(j+50)+'.webp';
export function surveyCells(route){
 const cells=new Map();
 const include=(i,j)=>cells.set(tileName(i,j),[i,j]);
 // Downtown, inner harbour, the airfield and Island ferry approaches.
 for(let i=-3;i<=3;i++)for(let j=-2;j<=3;j++)include(i,j);
 for(let i=-3;i<=2;i++)for(let j=-4;j<=-3;j++)include(i,j);
 for(let i=-2;i<=2;i++)include(i,-5);
 // Cover the immediate approaches to each district launch in free flight.
 for(const [x,y] of route.spawns.slice(2)){
  const i=Math.floor(x/stride),j=Math.floor(y/stride);
  include(i,j);include(i,j+1);
 }
 return [...cells.values()];
}

// The close pass covers smaller panels at twice the original texel density.
// Keep the panel dimensions identical so low-spec decoders stay bounded.
export const nearStride=stride/2, nearApron=apron/2;
export const nearName=(i,j)=>'Close'+(i+100)+''+(j+100)+'.webp';
export function nearCells(route){
 const cells=new Map();
 const add=(i,j)=>cells.set(nearName(i,j),[i,j]);
 // Union to City Hall, the west side of the core and the waterfront.
 for(let i=0;i<=3;i++)for(let j=1;j<=5;j++)add(i,j);
 for(let i=-2;i<=1;i++)for(let j=-1;j<=0;j++)add(i,j);
 for(let i=-2;i<=-1;i++)for(let j=1;j<=3;j++)add(i,j);
 // Billy Bishop and the two closest blocks at the district starts.
 for(let i=-5;i<=-2;i++)add(i,-6);
 for(const [x,y] of route.spawns.slice(2,9)){
  const i=Math.floor(x/nearStride),j=Math.floor(y/nearStride);
  add(i,j);add(i,j+1);
 }
 return [...cells.values()];
}
