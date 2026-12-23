import {readFileSync} from 'node:fs';
const data=JSON.parse(readFileSync(new URL('./data/srdBeasts.json',import.meta.url),'utf8'));
export const WILD_SHAPES=Object.freeze(data.forms);
export const WILD_SHAPE_PROVENANCE=Object.freeze(data.provenance);
export function legalWildShapes(level){return Object.values(WILD_SHAPES).filter(f=>level>=2&&f.cr<=(level>=8?1:level>=4?.5:.25)&&(!f.movement.fly||level>=8)&&(!f.movement.swim||level>=4)).map(f=>f.id);}
