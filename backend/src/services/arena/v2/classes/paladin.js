import {modifier,proficiency} from '../rules.js';
import {has,heal,rollDamage,save,distance,damageGroup} from '../combat.js';
import {addEffect,removeEffects,effectiveMaxHp} from '../effects.js';
import {casterBonusAction} from '../spellAi.js';
const evil=['aberration','celestial','elemental','fey','fiend','undead'];
const conscious=a=>a.hp>0&&!a.conditions.includes('unconscious')&&!a.effects.some(e=>e.condition==='unconscious');
export function divineSense(actor,context){
  if(!actor.action||!actor.resources['divine-sense'])return false;
  actor.action--;actor.resources['divine-sense']--;
  addEffect(actor,{id:'divine-sense',source:actor.slot,detectTypes:['celestial','fiend','undead'],untilSourceEnd:actor.slot,expires:actor.turns+1},context);
  const detected=context.actors.filter(a=>a.slot!==actor.slot&&distance(actor,a)<=60&&!a.totalCover&&['celestial','fiend','undead'].includes(a.creatureType)).map(a=>({slot:a.slot,creatureType:a.creatureType,position:a.position}));
  context.emit({type:'divine-sense',actor:actor.slot,detected,usesLeft:actor.resources['divine-sense']});return true;
}
export function layOnHands(actor,target,context,{amount=0,cure=null}={}){
  if(distance(actor,target)>5||!actor.action||!actor.resources['lay-on-hands']||['undead','construct'].includes(target.creatureType))return false;
  if(cure){
    if(!['poisoned','disease'].includes(cure)||actor.resources['lay-on-hands']<5)return false;
    actor.resources['lay-on-hands']-=5;
    if(cure==='poisoned')target.conditions=target.conditions.filter(c=>c!=='poisoned');
    removeEffects(target,e=>cure==='disease'?e.disease:e.condition==='poisoned',context);
  }else {
    if(!Number.isInteger(amount)||amount<1)return false;
    const requested=Math.min(amount,actor.resources['lay-on-hands']);actor.resources['lay-on-hands']-=requested;heal(target,requested,'lay-on-hands',context.emit);
  }
  actor.action--;context.emit({type:'lay-on-hands',actor:actor.slot,target:target.slot,cure,remainingPool:actor.resources['lay-on-hands']});return true;
}
export function turnUnholy(actor,target,context){
  if(actor.level<3||!actor.hasHolySymbol||!actor.resources['channel-divinity']||distance(actor,target)>30||has(target,'blinded')&&has(target,'deafened'))return false;
  actor.resources['channel-divinity']--;context.emit({type:'turn-the-unholy',actor:actor.slot,target:target.slot});
  if(['fiend','undead'].includes(target.creatureType)&&!save(target,'wis',8+proficiency(actor.level)+modifier(actor.abilities.cha),context,{reason:'turn-the-unholy'})){
    addEffect(target,{id:'turned',turnedBy:actor.slot,source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10},context);
  }
  return true;
}
export function paladin(p){
  const level=p.level;
  return {attacks:level>=5?2:1,critical:20,initiative:0,turnStart:[],diseaseImmune:level>=3,
    resources:{'lay-on-hands':5*level,'divine-sense':1+Math.max(0,modifier(p.abilities.cha)),'channel-divinity':level>=3?1:0,'cleansing-touch':level>=14?Math.max(1,modifier(p.abilities.cha)):0,'holy-nimbus':level===20?1:0},
    saveBonus:a=>level>=6&&conscious(a)?Math.max(1,modifier(a.abilities.cha)):0,
    conditionSuppressed:(a,id)=>conscious(a)&&(level>=7&&id==='charmed'||level>=10&&id==='frightened'),
    protectionCreatureTypes:()=>level>=15?evil:[],
    weaponAttackBonus:(a,weapon)=>a.effects.some(e=>e.id==='sacred-weapon'&&e.weapon===weapon)?Math.max(1,modifier(a.abilities.cha)):0,
    magicalWeapon:(a,weapon)=>a.effects.some(e=>e.id==='sacred-weapon'&&e.weapon===weapon),
    saveAdvantage:(a,_ability,reason,context)=>a.effects.some(e=>e.id==='holy-nimbus')&&reason!=='ability-check'&&context?.spell&&['fiend','undead'].includes(context.source?.creatureType),
    onOtherTurnStart:({actor,target,...context})=>{
      if(target.hp>0&&actor.effects.some(e=>e.id==='holy-nimbus')&&distance(actor,target)<=30)damageGroup(target,[{raw:10,type:'radiant'}],context,{source:actor.slot,magical:true});
    },
    bonusAction:casterBonusAction,
    action:({actor,target,...context})=>{
      const threshold={aggressive:.25,balanced:.55,defensive:.8}[actor.strategy];
      if(actor.resources['cleansing-touch']>0){
        const harmful=actor.effects.find(e=>e.spell&&e.source!==actor.slot&&(e.condition||e.maximumHpReduction||e.rollBonus?.sign<0));
        if(harmful){actor.resources['cleansing-touch']--;removeEffects(actor,e=>e.spell===harmful.spell&&e.source===harmful.source,context);context.emit({type:'cleansing-touch',actor:actor.slot,spell:harmful.spell,usesLeft:actor.resources['cleansing-touch']});return true;}
      }
      if(actor.resources['lay-on-hands']>0&&actor.hp/effectiveMaxHp(actor)<=threshold&&!has(actor,'no-healing'))return layOnHands(actor,actor,context,{amount:effectiveMaxHp(actor)-actor.hp});
      if(actor.resources['lay-on-hands']>=5&&has(actor,'poisoned'))return layOnHands(actor,actor,context,{cure:'poisoned'});
      if(actor.resources['holy-nimbus']>0&&distance(actor,target)<=30){actor.resources['holy-nimbus']--;addEffect(actor,{id:'holy-nimbus',source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10},context);return true;}
      if(actor.resources['channel-divinity']>0&&!actor.effects.some(e=>e.id==='sacred-weapon')&&actor.weapon!=='unarmed'){
        actor.resources['channel-divinity']--;addEffect(actor,{id:'sacred-weapon',source:actor.slot,weapon:actor.weapon,untilSourceStart:actor.slot,expires:actor.turns+10},context);return true;
      }
      return false;
    },
    extraDamagePackets:({actor,target,weapon,attack,critical,...context})=>{
      if(attack.ranged||weapon==='unarmed')return [];
      let count=level>=11?1:0,slot=0;
      if(level>=2){
        const available=actor.spellcasting.slots.map((n,i)=>n>0&&i>0?i:0).filter(Boolean);
        slot=(critical||actor.strategy==='aggressive'?available.reverse():available)[0]||0;
        if(slot){actor.spellcasting.slots[slot]--;count+=Math.min(5,slot+1)+Number(['fiend','undead'].includes(target.creatureType));}
      }
      if(!count)return [];
      const rolls=rollDamage(context.dice,count,8,{critical});context.emit({type:'divine-smite',actor:actor.slot,target:target.slot,slot,improved:level>=11,critical,rolls:rolls.map(r=>r.value)});
      return [{raw:rolls.reduce((n,r)=>n+r.value,0),type:'radiant'}];
    },
  };
}
