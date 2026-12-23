import {modifier,proficiency} from '../v2/rules.js';
import {incapacitated,canHarm,distance,save,moveActor,weaponAttack} from './combat.js';
import {samePlane} from '../v2/visibility.js';
import {addEffect} from './effects.js';
import {spendAttack} from '../v2/actions.js';
const ranks={tiny:0,sm:1,med:2,lg:3,huge:4,grg:5};
const heldGrapples=(actor,context)=>(context.actors||[]).filter(a=>a.effects.some(e=>e.grapple2024&&e.source===actor.slot));
export function freeHands2024(actor,context){
  const main=actor.weapon!=='unarmed'&&!actor.weaponStowed?1:0;
  return Math.max(0,2-main-Number(actor.shield)-Number(!!actor.offhand)-Number(!!actor.heldGear)-heldGrapples(actor,context).length);
}
export function canWield2024({actor,weapon,weaponSpec,...context}){
  if(actor.form?.attacks.some(a=>weapon===`beast:${a.id}`))return true;
  if(weapon==='unarmed')return true;
  if(weapon==='torch')return actor.heldGear==='torch';
  if(!(actor.weaponQuantities[weapon]>0))return false;
  return !weaponSpec[3].includes('twoHanded')&&!(weapon===actor.weapon&&actor.twoHanded)||!actor.shield&&!actor.offhand&&!actor.heldGear&&heldGrapples(actor,context).length===0;
}
export function unarmedStrike2024(actor,target,context,{option='damage',shove='prone'}={}){
  if(!['damage','grapple','shove'].includes(option)||!['prone','push'].includes(shove))throw Error('Opção de ataque desarmado desconhecida.');
  if(option==='damage')return weaponAttack(actor,target,context,{weaponId:'unarmed'});
  if(!actor.hp||!target.hp||incapacitated(actor)||!samePlane(actor,target)||distance(actor,target)>5||!canHarm(actor,target)||ranks[target.size]>ranks[actor.size]+1)return false;
  if(option==='grapple'&&(freeHands2024(actor,context)<1||target.effects.some(e=>e.grapple2024&&e.source===actor.slot)))return false;
  if(!spendAttack(actor,context))return false;
  const ability=actor.martialArts&&actor.abilities.dex>actor.abilities.str?'dex':'str',dc=8+modifier(actor.abilities[ability])+proficiency(actor.level);
  const bonus=a=>modifier(target.abilities[a])+(target.capabilities.saves.includes(a)?proficiency(target.level):0),saveAbility=bonus('dex')>bonus('str')?'dex':'str';
  const resisted=save(target,saveAbility,dc,context,{source:actor,reason:option==='grapple'?'unarmed-grapple':'unarmed-shove'});
  if(!resisted){
    if(option==='grapple')addEffect(target,{id:`grapple-${actor.slot}-${target.slot}`,grappleKey:`${actor.slot}:${target.slot}`,grapple2024:true,condition:'grappled',source:actor.slot,escapeDc:dc,reach:5},context);
    else if(shove==='prone')addEffect(target,{id:'unarmed-shove',condition:'prone',source:actor.slot},context);
    else {const dist=distance(actor,target),direction=dist?(target.position-actor.position)/dist:1;moveActor(target,target.position+direction*5,context,{forced:true});}
  }
  context.emit({type:'unarmed-strike',actor:actor.slot,target:target.slot,option,shove:option==='shove'?shove:null,saveAbility,dc,resisted});return true;
}
export function grappleMovementCost2024(actor,feet,context){
  return heldGrapples(actor,context).some(target=>ranks[target.size]>0&&ranks[actor.size]-ranks[target.size]<2)?feet:0;
}
export function dragGrappled2024({actor,from,fromHeight=0,teleport,forced,...context}){
  if(teleport||forced)return; // Forced separation releases a grapple; no drag chain.
  const dx=actor.position-from,dy=(actor.elevation||0)-fromHeight;
  for(const target of heldGrapples(actor,context))moveActor(target,target.position+dx,context,{forced:true,elevation:Math.max(0,(target.elevation||0)+dy)});
}
