// Material families for the major downtown tower groups. Coordinates refer
// to section centres in the packed city, so podiums and shafts can match.
// Keep the existing seed range for compact reflections and roof variation.
export function facadeSeed(x,y,height,hash){
 // Reserve the unused interval between houses and office towers.
 if(x>-1040&&x< -350&&y> -1480&&y< -1150)
  return x< -755||x> -540?.513:.527;
 if(height<=46)return hash*.5;
 if(x>345&&x<655&&y>370&&y<865){
  if(Math.abs(x-419)<33&&Math.abs(y-697)<37)return .91; // First Canadian Place
  if(Math.abs(x-591)<26&&Math.abs(y-780)<35)return .96; // Scotia Plaza
  if(Math.abs(x-467)<82&&Math.abs(y-569)<47)return .54; // TD Centre
  if(Math.abs(x-597)<29&&Math.abs(y-634)<40)return .94; // Commerce Court
  if(Math.abs(x-555)<38&&Math.abs(y-450)<35)return .99; // Royal Bank Plaza
 }
 // Reserve a small interval for these coordinated finishes.
 return .55+hash*.34;
}
