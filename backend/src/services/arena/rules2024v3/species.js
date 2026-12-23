import {moveActor,canFly} from '../v2/combat.js';
// Keep the origin edition, including the explicit MPMM Aarakocra + 2024 class
// resolver. Functional traits are checked against the supplied official item
// structures; no book descriptions are redistributed.
export function speciesSupported2024(species,level){
  return !!species&&(species.id==='human'&&species.rules==='2024'&&['sm','med'].includes(species.size)
    ||species.id==='aarakocra'&&species.rules==='2014'&&species.book==='MPMM'&&species.size==='med'&&level<3);
}
export const aarakocraMpmm=species=>species?.id==='aarakocra'&&species.rules==='2014'&&species.book==='MPMM';
export function speciesCapabilities2024(profile){
  if(!aarakocraMpmm(profile.species))return {};
  return {flySpeed:a=>['none','padded','leather','studded-leather'].includes(a.armor)?a.speed+(a.capabilities.speed?.(a)||0):0};
}
export function speciesPrepareCombat2024({actor,target,...context}){
  if(!canFly(actor)||(target.elevation||0)<=5||actor.elevation>=target.elevation)return;
  moveActor(actor,actor.position,context,{elevation:Math.min(target.elevation,(actor.elevation||0)+(actor.movementRemaining||0))});
}
