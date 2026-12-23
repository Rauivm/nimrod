import {modifier} from '../../catalog.js';
import {incapacitated,canHarm,distance,weaponAttack,rollDamage,damageGroup,heal,save,cleanupGrapples} from '../combat.js';
import {addEffect,temporaryHp} from '../effects.js';
import {canUseBonus,spendBudget} from '../../v2/actions.js';
import {spendResource} from '../resources.js';
import {cast2024,canCast2024} from '../casting.js';
export const sanctuaryContains2024=(actor,zone)=>Boolean(actor.absent)===Boolean(zone.plane)&&Math.abs(actor.position-zone.position)<=7.5&&(actor.elevation||0)<=15;
export function naturesSanctuary2024(actor,position,c,{move=false}={}){
  if(actor.progression.levels.druid<14||!actor.classes.some(cls=>cls.id==='druid'&&cls.subclass==='land')||!Number.isFinite(position)||Math.abs(position-actor.position)>120||incapacitated(actor))return false;
  const zone=actor.effects.find(e=>e.naturesSanctuary2024);
  if(move){if(!zone||Math.abs(position-zone.position)>60||!canUseBonus(actor,c))return false;spendBudget(actor,'bonus',c);zone.position=position;}
  else {if(actor.action<1||!spendResource(actor,'wild-shape'))return false;spendBudget(actor,'action',c);addEffect(actor,{id:'natures-sanctuary',naturesSanctuary2024:true,position,plane:!!actor.absent,resistance:{arid:'fire',polar:'cold',temperate:'lightning',tropical:'poison'}[actor.classOptions.druid.land],source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10},c);}
  c.emit({type:'natures-sanctuary',actor:actor.slot,position,move});return true;
}
// SRD 5.2.1 Animals, pp. 346, 348, 364. These are 2024 blocks, not the
// similarly named 2014 beasts. Physical transformations retain PC HP/type.
export const BEASTS_2024=Object.freeze({
  wolf:{id:'wolf',cr:.25,size:'med',ac:12,speed:40,abilities:{str:14,dex:15,con:12},skills:{prc:5,ste:4},attacks:[{id:'bite',count:1,sides:6,type:'piercing',bonus:2,toHit:4,prone:2}]},
  'brown-bear':{id:'brown-bear',cr:1,size:'lg',ac:11,speed:40,abilities:{str:17,dex:12,con:15},skills:{prc:3},attacks:[{id:'bite',count:1,sides:8,type:'piercing',bonus:3,toHit:5},{id:'claw',count:1,sides:4,type:'slashing',bonus:3,toHit:5,prone:3}]},
  eagle:{id:'eagle',cr:0,size:'sm',ac:12,speed:10,fly:60,abilities:{str:6,dex:15,con:12},skills:{prc:6},attacks:[{id:'talons',count:1,sides:4,type:'slashing',bonus:2,toHit:4}]},
});
export function wildShape2024(actor,id,c){
  const level=actor.progression.levels.druid,beast=BEASTS_2024[id];
  if(level<2||!beast||!actor.classOptions.druid?.forms?.includes(id)||beast.cr>(level>=8?1:level>=4?.5:.25)||beast.fly&&level<8||!canUseBonus(actor,c)||!spendResource(actor,'wild-shape'))return false;
  if(actor.form)revertWildShape2024(actor,c);
  actor.originalBody={abilities:structuredClone(actor.abilities),speed:actor.speed,size:actor.size,armor:actor.armor,shield:actor.shield,weapon:actor.weapon,offhand:actor.offhand,twoHanded:actor.twoHanded,acMode:actor.acMode,weaponStowed:actor.weaponStowed,heldGear:actor.heldGear,thrownMode:actor.thrownMode};
  actor.form={...structuredClone(beast),expires:actor.turns+Math.floor(level/2)*600};Object.assign(actor,{abilities:{...actor.abilities,...beast.abilities},speed:beast.speed,size:beast.size,armor:'none',shield:false,weapon:`beast:${beast.attacks[0].id}`,weaponStowed:false,heldGear:null,thrownMode:false,offhand:null,twoHanded:false,acMode:'ordinary'});
  actor.martialArts=false;spendBudget(actor,'bonus',c);temporaryHp(actor,level,{id:'wild-shape'},c);cleanupGrapples(c);c.emit({type:'wild-shape',actor:actor.slot,form:id,remainingHp:actor.hp,temporaryHp:actor.temporaryHp});return true;
}
export function revertWildShape2024(actor,c){
  if(!actor.form)return;const id=actor.form.id;Object.assign(actor,actor.originalBody);actor.form=null;actor.originalBody=null;cleanupGrapples(c);c.emit({type:'wild-shape-ended',actor:actor.slot,form:id,remainingHp:actor.hp});
}
export function druid2024(p){
  const level=p.progression.levels.druid,land=p.classes.some(c=>c.id==='druid'&&c.subclass==='land'&&c.level>=3);
  return {
    armorClass:actor=>actor.form?.ac??null,flySpeed:actor=>actor.form?.fly||0,
    conditionSuppressed:(_actor,id)=>land&&level>=10&&id==='poisoned',
    resistance:(actor,type)=>land&&level>=10&&({arid:'fire',polar:'cold',temperate:'lightning',tropical:'poison'}[actor.classOptions.druid.land]===type),
    checkBonus:(actor,ability,rank,{skill})=>{
      const formBonus=actor.form?.skills[skill];if(formBonus!=null)return Math.max(0,formBonus-modifier(actor.abilities[ability])-Math.floor(actor.progression.proficiency*rank));
      return actor.classOptions.druid.order==='magician'&&ability==='int'&&['arc','nat'].includes(skill)?Math.max(1,modifier(actor.abilities.wis)):0;
    },
    beforeAction:({actor,...c})=>{if(level>=2&&actor.classOptions.druid.forms?.length&&!actor.form&&actor.strategy==='aggressive')wildShape2024(actor,actor.classOptions.druid.forms[0],c);const zone=actor.effects.find(e=>e.naturesSanctuary2024);if(zone&&!sanctuaryContains2024(actor,zone))naturesSanctuary2024(actor,actor.position,c,{move:true});},
    action:({actor,target,...c})=>{
      if(level>=2&&actor.classOptions.druid.familiar==='owl'&&actor.resources['wild-shape']>0&&!c.actors.some(a=>a.companionOwner===actor.slot&&a.companionKind==='familiar'&&a.hp>0)&&canCast2024(actor,{id:'find-familiar',classId:'druid'},actor,c,{activation:'action',noMaterial:true})){
        cast2024(actor,{id:'find-familiar',classId:'druid'},actor,c,{feature:true,free:true,activation:'action',noMaterial:true});spendResource(actor,'wild-shape');return true;
      }
      if(land&&!actor.form&&actor.strategy==='defensive'&&actor.hp<actor.maxHp/2&&distance(actor,target)<=20&&spendResource(actor,'wild-shape')){
        spendBudget(actor,'action',c);const count=level>=14?4:level>=10?3:2,rolls=rollDamage(c.dice,count,6),saved=save(target,'con',8+actor.progression.proficiency+modifier(actor.abilities.wis),c,{reason:'lands-aid',source:actor});
        damageGroup(target,[{raw:rolls.reduce((n,r)=>n+r.value,0),type:'necrotic'}],c,{source:actor.slot,saved,saveHalf:true});heal(actor,rollDamage(c.dice,count,6).reduce((n,r)=>n+r.value,0),'lands-aid',c.emit);c.emit({type:'lands-aid',actor:actor.slot,target:target.slot});return true;
      }
      if(land&&level>=14&&actor.strategy==='defensive'&&!actor.effects.some(e=>e.naturesSanctuary2024)&&naturesSanctuary2024(actor,actor.position,c))return true;
      if(!actor.form||level>=18&&actor.strategy!=='aggressive'||!canHarm(actor,target)||distance(actor,target)>5)return false;
      if(actor.progression.attacks>actor.form.attacks.length)return false;
      spendBudget(actor,'action',c);
      for(const attack of actor.form.attacks){if(!actor.hp||!target.hp)break;weaponAttack(actor,target,c,{weaponId:`beast:${attack.id}`,attackBonusOverride:attack.toHit,damageModifierOverride:attack.bonus,tag:`beast:${attack.id}`});}
      return true;
    },
    onHit:({actor,target,weapon,...c})=>{const attack=actor.form?.attacks.find(a=>`beast:${a.id}`===weapon),rank={tiny:0,sm:1,med:2,lg:3,huge:4,grg:5};if(attack?.prone&&rank[target.size]<=attack.prone)addEffect(target,{id:'beast-prone',condition:'prone',source:actor.slot},c);},
    spellDamageBonus:({actor,entry,spec})=>level>=7&&actor.classOptions.druid.fury==='potent-spellcasting'&&entry.classId==='druid'&&spec.level===0?modifier(actor.abilities.wis):0,
    extraDamagePackets:({actor,turnId,activeSlot,critical,...c})=>{if(level<7||actor.classOptions.druid.fury!=='primal-strike'||activeSlot!==actor.slot||actor.primalStrikeTurn===turnId)return [];actor.primalStrikeTurn=turnId;return [{raw:rollDamage(c.dice,level>=15?2:1,8,{critical}).reduce((n,r)=>n+r.value,0),type:'cold'}];},
    turnStart:[({actor,...c})=>{if(actor.form&&(actor.form.expires<=actor.turns||incapacitated(actor)))revertWildShape2024(actor,c);if(level>=20&&actor.resources['wild-shape']===0&&actor.turns===1)actor.resources['wild-shape']=1;}],
    afterEffectAdded:({actor,...c})=>{if(incapacitated(actor))revertWildShape2024(actor,c);},onIncapacitated:({actor,...c})=>revertWildShape2024(actor,c),
  };
}
