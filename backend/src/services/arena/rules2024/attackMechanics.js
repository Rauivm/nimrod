import {proficiency} from '../v2/rules.js';
import {rollDamage,damageGroup,save,distance,moveActor,weaponAttack,incapacitated} from './combat.js';
import {addEffect,removeEffects} from './effects.js';
import {MASTERIES,WEAPONS_2024,ammunitionType,isMelee,isMonkWeapon,proficientWith2024,weaponSpecification2024} from './equipment.js';
import {aarakocraMpmm} from './species.js';

// SRD 5.2.1 weapon damage, feats and masteries. No formulas or callbacks are
// accepted from profiles: these policies are constructed by the rules driver.
export const beastAttack2024=(actor,id)=>actor.form?.attacks.find(a=>`beast:${a.id}`===id);
export function weaponAbility2024(actor,id,spec){
  if(beastAttack2024(actor,id))return actor.form.id==='eagle'?'dex':'str';
  const dexAllowed=spec[3].includes('finesse')||actor.martialArts&&isMonkWeapon(id);
  return dexAllowed?(actor.abilities.dex>actor.abilities.str?'dex':'str'):isMelee(id)?'str':'dex';
}
export function weaponSpec2024(actor,id=actor.weapon){
  const beast=beastAttack2024(actor,id);if(beast)return [beast.count,beast.sides,beast.type,['beast'],null,null,null,0];
  const spec=weaponSpecification2024(actor,id,{thrownAttack:id===actor.weapon&&!!actor.thrownMode});
  if(id==='unarmed'&&aarakocraMpmm(actor.species))return [1,Math.max(6,actor.martialArts?actor.progression.martialArtsDie:0),'slashing',[],null,null,null,0];
  if(actor.martialArts&&isMonkWeapon(id)){
    const die=actor.progression.martialArtsDie;
    if(id==='unarmed')return [1,die,actor.unarmedType||'bludgeoning',[],null,null,null,0];
    if(die>spec[1]){spec[0]=1;spec[1]=die;}
    if(spec[4])spec[4]=Math.max(spec[4],die);
  }
  return spec;
}
export function greatWeaponFightingApplies(actor,attack){
  const spec=attack.weaponSpec||weaponSpec2024(actor,attack.weapon);
  return actor.styles.includes('great-weapon-fighting')&&actor.twoHanded&&isMelee(attack.weapon)&&!attack.ranged&&(spec[3].includes('twoHanded')||!!spec[4]);
}
export function attackDamageDice2024({actor,attack,count,sides,critical=false,dice}){
  const rolls=rollDamage(dice,count,sides,{critical});
  if(greatWeaponFightingApplies(actor,attack))for(const roll of rolls){roll.value=Math.max(3,roll.value);roll.minimum=3;}
  return rolls;
}
export function weaponDamageDice2024(context){
  const {actor,attack,emit,turnId}=context,first=attackDamageDice2024(context);
  if(attack.weapon==='unarmed'||beastAttack2024(actor,attack.weapon)||!context.count||!actor.feats.includes('savage-attacker')||actor.savageAttackerTurn===turnId)return first;
  actor.savageAttackerTurn=turnId;const second=attackDamageDice2024(context),sum=rolls=>rolls.reduce((n,r)=>n+r.value,0);
  const chosen=sum(second)>sum(first)?second:first;
  emit({type:'savage-attacker',actor:actor.slot,first:first.map(r=>r.value),second:second.map(r=>r.value),selected:chosen===first?1:2});return chosen;
}
export function consumeAmmunition2024({actor,weapon,weaponSpec,emit}){
  const key=weaponSpec[3].includes('ammunition')?ammunitionType(weapon):`weapon:${weapon}`;
  if(!(actor.ammunitionPools[key]>0)){emit({type:'ammunition-empty',actor:actor.slot,weapon,pool:key});return false;}
  actor.ammunitionPools[key]--;
  if(weaponSpec[3].includes('thrown')&&!weaponSpec[3].includes('ammunition')&&actor.weaponQuantities)actor.weaponQuantities[weapon]=Math.max(0,(actor.weaponQuantities[weapon]||0)-1);
  emit({type:'ammunition-spent',actor:actor.slot,weapon,pool:key,remaining:actor.ammunitionPools[key]});return true;
}
const nextRollEffect=e=>e.masteryVex||e.studiedAttack;
export function nextAttackAdvantage2024(actor,_attack,{target}){return actor.effects.some(e=>nextRollEffect(e)&&e.target===target.slot);}
export function resolveNextAttack2024({actor,target,hit,...context}){
  removeEffects(actor,e=>nextRollEffect(e)&&e.target===target.slot,context);
  if(!hit&&actor.progression.levels.fighter>=13)addEffect(actor,{id:'studied-attacks',studiedAttack:true,target:target.slot,source:actor.slot,untilSourceEnd:actor.slot,expires:actor.turns+1},context);
}
function replaceMasteryEffect(target,effect,context){
  removeEffects(target,e=>e.id===effect.id&&e.source===effect.source&&e.target===effect.target,context);addEffect(target,effect,context);
}
const sizeRank={tiny:0,sm:1,small:1,med:2,medium:2,lg:3,large:3,huge:4,grg:5,gargantuan:5};
export function resolveMastery2024({actor,target,attack,weapon,hit,damage,...context}){
  if(!actor.masteries.includes(weapon))return;
  const native=MASTERIES[weapon],replacement=actor.progression.levels.fighter>=9?attack.masteryOverride:null;
  const mastery=['push','sap','slow'].includes(replacement)?replacement:native;
  if(mastery==='graze'&&!hit){
    const amount=Math.max(0,attack.abilityModifier),applied=damageGroup(target,[{raw:amount,type:WEAPONS_2024[weapon][2]}],context,{source:actor.slot,weapon,cause:'graze'}).total;
    context.emit({type:'mastery',mastery,actor:actor.slot,target:target.slot,damage:applied});return;
  }
  if(!hit||!target.hp&&mastery!=='cleave')return;
  const expiry={source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+1};
  if(mastery==='vex'&&damage>0)replaceMasteryEffect(actor,{id:'mastery-vex',masteryVex:true,target:target.slot,source:actor.slot,untilSourceEnd:actor.slot,expires:actor.turns+1},context);
  else if(mastery==='sap')replaceMasteryEffect(target,{id:'mastery-sap',masterySap:true,...expiry},context);
  else if(mastery==='slow'&&damage>0)replaceMasteryEffect(target,{id:'mastery-slow',speedPenalty:10,...expiry},context);
  else if(mastery==='topple'){
    const dc=8+proficiency(actor.level)+attack.abilityModifier;
    if(!save(target,'con',dc,context,{source:actor,reason:'mastery-topple'}))addEffect(target,{id:'mastery-topple',condition:'prone',source:actor.slot},context);
  }else if(mastery==='push'&&sizeRank[target.size]<=3){
    const dist=distance(actor,target);if(dist>0)moveActor(target,target.position+(target.position-actor.position)*10/dist,context,{forced:true,elevation:Math.max(0,(target.elevation||0)+((target.elevation||0)-(actor.elevation||0))*10/dist)});
  }else if(mastery==='cleave'&&!attack.ranged&&actor.cleaveTurn!==context.turnId){
    const reach=attack.weaponSpec[3].includes('reach')?10:5;
    const other=context.actors.find(a=>a!==actor&&a!==target&&a.hp>0&&distance(a,target)<=5&&distance(actor,a)<=reach);
    if(other){actor.cleaveTurn=context.turnId;weaponAttack(actor,other,context,{weaponId:weapon,spec:attack.weaponSpec,tag:'cleave',damageModifierOverride:Math.min(0,attack.abilityModifier)+(actor.magic.weapon||0)});}
  }
  // Nick is resolved by the Light attack action hook, never on a hit here.
}
export function lightAttack2024({actor,target,attacked,...context},{nick=false}={}){
  if(!attacked||!actor.offhand||!target.hp||incapacitated(actor)||actor.lightAttackTurn===context.turnId)return false;
  const first=weaponSpec2024(actor),other=weaponSpec2024(actor,actor.offhand);
  if(actor.weapon===actor.offhand&&(actor.weaponQuantities?.[actor.weapon]||0)<2||![first,other].every(s=>s[3].includes('light')))return false;
  const hasNick=actor.masteries.includes(actor.offhand)&&MASTERIES[actor.offhand]==='nick';
  if(nick!==hasNick)return false;
  if(!nick){if(actor.bonus<1)return false;actor.bonus--;actor.spentBonusTurn=context.turnId;}
  actor.lightAttackTurn=context.turnId;
  return weaponAttack(actor,target,context,{weaponId:actor.offhand,spec:other,offhand:true,tag:nick?'nick':'light'});
}
export function attackPolicies2024(){return {
  exhaustionMode:'2024',singleDieReroll:true,d20Penalty:a=>2*(a.exhaustion||0),concentrationDc:amount=>Math.min(30,Math.max(10,Math.floor(amount/2))),
  currentWeaponSpec:weaponSpec2024,weaponSpec:weaponSpec2024,weaponAbility:weaponAbility2024,
  weaponMagicBonus:(a,id,{offhand})=>id==='unarmed'||beastAttack2024(a,id)?0:offhand?a.magic.offhand||0:a.weaponMagic?.[id]??(id===a.weapon?a.magic.weapon||0:0),
  weaponDamageModifier:({actor,attack})=>beastAttack2024(actor,attack.weapon)?.bonus??(attack.weapon==='torch'?0:undefined),
  weaponAttackBonus:(a,id)=>{const beast=beastAttack2024(a,id);return beast?beast.toHit-Math.floor((a.abilities[weaponAbility2024(a,id)]-10)/2)-a.progression.proficiency:0;},
  weaponProficient:(a,id)=>!!beastAttack2024(a,id)||proficientWith2024(a.weaponTraining,id),archeryApplies:(_a,id)=>!isMelee(id),
  duelingApplies:(a,attack)=>!beastAttack2024(a,attack.weapon)&&attack.weapon!=='unarmed'&&!attack.ranged&&!a.twoHanded&&(!a.offhand||a.weaponStowed),
  rollWeaponDamage:weaponDamageDice2024,rollAttackDamage:attackDamageDice2024,consumeAmmunition:consumeAmmunition2024,
  attackAdvantage:nextAttackAdvantage2024,onAttackRollResolved:resolveNextAttack2024,
  attackDisadvantage:(a,attack)=>attack.weaponSpec?.[3].includes('heavy')&&(isMelee(attack.weapon)?a.abilities.str<13:a.abilities.dex<13),
  resolveWeaponMastery:resolveMastery2024,managesLightAttacks:true,
  afterAttackAction:context=>lightAttack2024(context,{nick:true}),
};}
