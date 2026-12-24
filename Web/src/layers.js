// Long sight lines use the original geometry, with no substitute tower boxes.
// Keep the whole harbour, shoreline, inland water and high-rises resident.
export function permanent(type, value, tx, ty) {
 if (type===2 || type===3 || type===8 || (type===5 && value<4)) return true;
 return type===1 && (value>=18 || (tx>=-2 && tx<=2 && ty>=-5 && ty<=-2));
}

export const settings=high=>high
 ? {end:3350, fade:850, preload:4580, evict:4990}
 : {end:2130, fade:650, preload:3360, evict:3770};
