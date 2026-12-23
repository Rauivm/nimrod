import {modifier,proficiency} from '../v2/rules.js';
import {abilityCheck,damageGroup,distance,has,heal,incapacitated,save,weaponAttack} from './combat.js';
import {addEffect,removeEffects} from './effects.js';
import {canUseAction,canUseBonus,spendBudget,spendAttack} from '../v2/actions.js';
import {segmentBox} from '../v2/geometry.js';
import {samePlane} from '../v2/visibility.js';
import {freeHands2024} from './unarmed.js';
export const GEAR_2024=['potion-of-healing','oil','torch','tinderbox','caltrops','rope','healers-kit'];
const quantity=(actor,key)=>actor.consumables[key]||0;
function drawItem(actor,key,context){
  if(actor.form)return false;
  if(actor.heldGear===key)return true;
  if(actor.heldGear||freeHands2024(actor,context)<1||actor.objectInteraction<1)return false;
  actor.objectInteraction--;context.emit({type:'item-drawn',actor:actor.slot,item:key});return true;
}
export function drinkHealingPotion2024(actor,target,context){
  if(!quantity(actor,'potion-of-healing')||!actor.hp||incapacitated(actor)||!target.hp||!samePlane(actor,target)||distance(actor,target)>5||!canUseBonus(actor,context)||!drawItem(actor,'potion-of-healing',context))return false;
  spendBudget(actor,'bonus',context);actor.consumables['potion-of-healing']--;
  const rolls=[context.dice.roll(4),context.dice.roll(4)],amount=rolls.reduce((n,r)=>n+r,2);heal(target,amount,'potion-of-healing-2024',context.emit);
  context.emit({type:'consumable',actor:actor.slot,target:target.slot,item:'potion-of-healing',rolls,bonus:2,remaining:quantity(actor,'potion-of-healing')});return true;
}
export function throwOil2024(actor,target,context){
  if(!quantity(actor,'oil')||!target.hp||incapacitated(actor)||!samePlane(actor,target)||distance(actor,target)>20||!drawItem(actor,'oil',context)||!spendAttack(actor,context))return false;
  actor.consumables.oil--;const dc=8+modifier(actor.abilities.dex)+proficiency(actor.level),saved=save(target,'dex',dc,context,{source:actor,reason:'oil'});
  if(!saved){removeEffects(target,e=>e.oilCoating,context);addEffect(target,{id:'oil-coating',oilCoating:true,source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10},context);}
  context.emit({type:'consumable',actor:actor.slot,target:target.slot,item:'oil',dc,saved,remaining:quantity(actor,'oil')});return true;
}
export function coatedFirePackets2024({actor,packets,emit}){
  if(!actor.effects.some(e=>e.oilCoating)||!packets.some(p=>p.type==='fire'&&p.raw>0))return packets;
  const next=packets.map(p=>({...p})),fire=next.find(p=>p.type==='fire'&&p.raw>0);fire.raw+=5;
  emit({type:'burning-oil',actor:actor.slot,extraFire:5});return next;
}
export function deployGearZone2024(actor,item,position,context){
  if(!['oil','caltrops'].includes(item)||!Number.isFinite(position)||Math.abs(position-actor.position)>5||actor.elevation>0||!quantity(actor,item)||incapacitated(actor)||!canUseAction(actor,context)||!drawItem(actor,item,context))return false;
  spendBudget(actor,'action',context);actor.consumables[item]--;
  addEffect(actor,{id:`gear-${item}-${actor.slot}-${context.turnId}`,gearZone:item,position,radius:2.5,lastEntry:{},source:actor.slot,plane:!!actor.absent,lit:false},context);
  context.emit({type:'gear-deployed',actor:actor.slot,item,position,remaining:quantity(actor,item)});return true;
}
export function igniteGear2024(actor,context,{zone=null}={}){
  if(!quantity(actor,'tinderbox')||!canUseBonus(actor,context)||incapacitated(actor))return false;
  if(zone){
    if(zone.gearZone!=='oil'||zone.lit||actor.elevation>0||Math.abs(zone.position-actor.position)>5||!context.actors.some(a=>a.effects.includes(zone))||freeHands2024(actor,context)<1)return false;
    spendBudget(actor,'bonus',context);zone.lit=true;zone.untilSourceEnd=actor.slot;zone.expires=actor.turns+2;
    context.emit({type:'oil-ignited',actor:actor.slot,position:zone.position,expires:zone.expires});return true;
  }
  if(!quantity(actor,'torch')||actor.heldGear||freeHands2024(actor,context)<2||!drawItem(actor,'torch',context))return false;
  spendBudget(actor,'bonus',context);actor.consumables.torch--;actor.heldGear='torch';
  actor.torchExpires=actor.turns+600;context.emit({type:'torch-lit',actor:actor.slot,bright:20,dim:20,expires:actor.torchExpires,remaining:quantity(actor,'torch')});return true;
}
export function torchAttack2024(actor,target,context){
  if(actor.heldGear!=='torch'||actor.torchExpires<=actor.turns)return false;
  return weaponAttack(actor,target,context,{weaponId:'torch',spec:[0,0,'fire',[],null,null,null,1],damageModifierOverride:0,tag:'torch'});
}
export function bindRope2024(actor,target,context){
  if(!quantity(actor,'rope')||!target.hp||!canUseAction(actor,context)||incapacitated(actor)||!samePlane(actor,target)||distance(actor,target)>5||!['grappled','incapacitated','restrained'].some(c=>has(target,c))&&!incapacitated(target)||!drawItem(actor,'rope',context))return false;
  spendBudget(actor,'action',context);const success=abilityCheck(actor,'dex',10,context,{skill:'slt',reason:'tie-rope'})>=10;
  if(success){actor.consumables.rope--;addEffect(target,{id:`rope-${actor.slot}`,ropeBinding:true,condition:'restrained',source:actor.slot},context);}
  context.emit({type:'rope-binding',actor:actor.slot,target:target.slot,success});return true;
}
export function escapeRope2024(actor,context,{burst=false}={}){
  if(!actor.effects.some(e=>e.ropeBinding)||incapacitated(actor)||!canUseAction(actor,context))return false;
  spendBudget(actor,'action',context);const dc=burst?20:15,ability=burst?'str':'dex',skill=burst?'ath':'acr';
  const success=abilityCheck(actor,ability,dc,context,{skill,reason:burst?'burst-rope':'escape-rope'})>=dc;
  if(success)removeEffects(actor,e=>e.ropeBinding,context);context.emit({type:'rope-escape',actor:actor.slot,burst,dc,success});return true;
}
function applyZone(actor,owner,zone,context){
  if(!actor.hp||zone.lastEntry[actor.slot]===context.turnId)return;
  zone.lastEntry[actor.slot]=context.turnId;
  if(zone.gearZone==='caltrops'){
    if(!save(actor,'dex',15,context,{source:owner,reason:'caltrops'})){
      damageGroup(actor,[{raw:1,type:'piercing'}],context,{source:owner.slot,cause:'caltrops'});
      addEffect(actor,{id:'caltrops-stop',speedZero:true,source:owner.slot,untilSourceStart:actor.slot,expires:actor.turns+1},context);
    }
  }else if(zone.gearZone==='oil'&&zone.lit)damageGroup(actor,[{raw:5,type:'fire'}],context,{source:owner.slot,cause:'burning-oil-ground'});
}
export function gearMovement2024(actor,from,to,context){
  const start={position:from,elevation:context.fromHeight||0},end={position:to,elevation:actor.elevation||0};
  for(const owner of context.actors)for(const zone of owner.effects.filter(e=>e.gearZone)){
    if(Boolean(zone.plane)!==Boolean(actor.absent)||zone.gearZone==='oil'&&!zone.lit)continue;
    const within=point=>Math.abs(point.position-zone.position)<=2.5&&point.elevation===0;
    const entered=context.teleport?within(end):!within(start)&&!!segmentBox(start,end,zone,2.5,0);
    if(entered)applyZone(actor,owner,zone,context);
  }
}
export function gearTurnEnd2024(actor,context){
  for(const owner of context.actors)for(const zone of owner.effects.filter(e=>e.gearZone==='oil'&&e.lit))if(Boolean(zone.plane)===Boolean(actor.absent)&&(actor.elevation||0)===0&&Math.abs(actor.position-zone.position)<=2.5)applyZone(actor,owner,zone,context);
}
export function gearBonusPolicy2024({actor,...context}){
  const threshold={aggressive:.25,balanced:.55,defensive:.8}[actor.strategy];
  return actor.hp/actor.maxHp<=threshold&&drinkHealingPotion2024(actor,actor,context);
}
