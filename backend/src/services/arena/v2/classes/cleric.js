import {casterAction,casterRange,casterBeforeAction,casterBonusAction} from '../spellAi.js';
import {has,heal,rollDamage,save,distance,incapacitated} from '../combat.js';
import {effectiveMaxHp,removeEffects,addEffect} from '../effects.js';
import {modifier,proficiency} from '../rules.js';
export function turnUndead(actor,target,context){
  if(actor.level<2||!actor.hasHolySymbol||!actor.resources['channel-divinity']||distance(actor,target)>30||has(target,'blinded')&&has(target,'deafened'))return false;
  actor.resources['channel-divinity']--;context.emit({type:'turn-undead',actor:actor.slot,target:target.slot,usesLeft:actor.resources['channel-divinity']});
  if(target.creatureType!=='undead'||save(target,'wis',8+proficiency(actor.level)+modifier(actor.abilities.wis),context,{reason:'turn-undead'}))return true;
  const cr=actor.level>=17?4:actor.level>=14?3:actor.level>=11?2:actor.level>=8?1:actor.level>=5?.5:-1;
  if(target.challengeRating!=null&&target.challengeRating<=cr){
    if(target.effects.some(e=>e.deathWard)){removeEffects(target,e=>e.deathWard,context);context.emit({type:'death-ward',actor:target.slot,instantDeathPrevented:true});}
    else {target.hp=0;context.emit({type:'destroy-undead',actor:actor.slot,target:target.slot,maximumCr:cr});}
  }else {addEffect(target,{id:'turned',turnedBy:actor.slot,source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10},context);}
  return true;
}
export function cleric(p){
  const level=p.level;
  return {attacks:1,critical:20,initiative:0,resources:{'channel-divinity':level>=18?3:level>=6?2:level>=2?1:0,'divine-intervention':level>=10?1:0},initial:{divineStrikeTurn:null},turnStart:[],
    beforeAction:casterBeforeAction,preferredRange:casterRange,bonusAction:casterBonusAction,maxHealingDice:level>=17,
    spellHealingBonus:({spec,level})=>spec.level>=1?2+level:0,
    afterSpellHealing:({actor,target,level:spellLevel,healed,...context})=>{if(level>=6&&actor.slot!==target.slot&&healed>0)heal(actor,2+spellLevel,'blessed-healer',context.emit);},
    extraDamagePackets:({actor,critical,...context})=>{
      if(level<8||context.activeSlot!==actor.slot||actor.divineStrikeTurn===context.turnId)return [];
      actor.divineStrikeTurn=context.turnId;const rolls=rollDamage(context.dice,level>=14?2:1,8,{critical});context.emit({type:'divine-strike',actor:actor.slot,rolls:rolls.map(r=>r.value),critical});return [{raw:rolls.reduce((n,r)=>n+r.value,0),type:'radiant'}];
    },
    action:({actor,target,...context})=>{
      if(target.creatureType==='undead'&&!target.effects.some(e=>e.turnedBy===actor.slot)&&!incapacitated(target)&&actor.hasHolySymbol&&actor.resources['channel-divinity']>0&&distance(actor,target)<=30)return turnUndead(actor,target,context);
      const maximum=effectiveMaxHp(actor),threshold={aggressive:.25,balanced:.55,defensive:.8}[actor.strategy];
      if(actor.hp<maximum/2&&!has(actor,'no-healing')&&actor.hasHolySymbol&&actor.resources['channel-divinity']>0){
        actor.resources['channel-divinity']--;const amount=Math.max(0,Math.min(5*level,Math.floor(maximum/2)-actor.hp));heal(actor,amount,'preserve-life',context.emit);context.emit({type:'preserve-life',actor:actor.slot,usesLeft:actor.resources['channel-divinity']});return true;
      }
      if(level>=10&&actor.resources['divine-intervention']>0&&actor.hp/maximum<=threshold&&!has(actor,'silenced')&&!has(actor,'no-healing')){
        actor.resources['divine-intervention']--;const roll=level===20?null:context.dice.roll(100),success=level===20||roll<=level;
        context.emit({type:'divine-intervention',actor:actor.slot,roll,success,automatic:level===20,effect:'heal'});
        // The Arena's approved request is the exact Heal effect. Intervention
        // is a class feature: it consumes no slot and cannot be Counterspelled.
        if(success){heal(actor,70,'divine-intervention-heal',context.emit);actor.conditions=actor.conditions.filter(c=>!['blinded','deafened'].includes(c));removeEffects(actor,e=>e.disease||['blinded','deafened'].includes(e.condition),context);}return true;
      }
      return casterAction({actor,target,...context});
    },
  };
}
