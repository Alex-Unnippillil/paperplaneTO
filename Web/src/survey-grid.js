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
