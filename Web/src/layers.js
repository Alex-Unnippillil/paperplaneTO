// The skyline, shoreline, piers and long motorway ribbons remain resident.
// A motorway can reach over 1.5 km beyond the centre of its source cell.
export function permanent(type, value, tx, ty) {
 if (type===2 || type===3 || type===6 || type===8 || (type===5 && value<4)) return true;
 return type===1 && (value>=18 || (tx>=-2 && tx<=2 && ty>=-5 && ty<=-2));
}

// Bounds in metres. continuity.mjs checks the entire archive including
// building overhangs, corners of roads, movement between scans and camera lag.
export const localReach=1090, scanStep=80, cameraOffset=24;
export const settings=high=>high
 ? {end:3350, fade:850, preload:4920, lead:790, evict:6040}
 : {end:2130, fade:650, preload:3700, lead:510, evict:4540};
