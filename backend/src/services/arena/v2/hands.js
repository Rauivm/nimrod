import {arenaError} from '../catalog.js';
const ownTurn=(actor,context)=>context.activeSlot==null||context.activeSlot===actor.slot;
export function prepareSpellHands(actor,spec,context){
  if(actor.capabilities.spellHandsFree?.(actor,spec))return;
  if(!spec.components.includes('somatic')&&!spec.components.includes('material'))return;
  const mainHeld=actor.weapon!=='unarmed'&&!actor.weaponStowed,otherHeld=!!actor.offhand||actor.shield;
  // Two-handed weapons require both hands when attacking, not while holding.
  const free=actor.twoHanded&&!otherHeld?1:2-Number(mainHeld)-Number(otherHeld);
  if(free>0||actor.focusOnShield&&spec.components.includes('material'))return;
  if(!ownTurn(actor,context)||actor.objectInteraction<1)throw arenaError('Componente exige mão livre; não há interação disponível para guardar a arma.');
  actor.objectInteraction--;actor.weaponStowed=true;context.emit({type:'weapon-stowed',actor:actor.slot,weapon:actor.weapon});
}
export function readyWeapon(actor,context){
  if(!actor.weaponStowed)return actor.weapon;
  if(ownTurn(actor,context)&&actor.objectInteraction>0){actor.objectInteraction--;actor.weaponStowed=false;context.emit({type:'weapon-readied',actor:actor.slot,weapon:actor.weapon});return actor.weapon;}
  return actor.offhand||'unarmed';
}
