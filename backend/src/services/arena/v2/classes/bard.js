import {canReact} from '../combat.js';
import {modifier,proficiency} from '../rules.js';
import {has,incapacitated,distance} from '../combat.js';
import {addEffect,removeEffects} from '../effects.js';
import {casterAction,casterRange,casterBeforeAction,casterBonusAction} from '../spellAi.js';
import {canSee} from '../visibility.js';
const die=level=>level>=15?12:level>=10?10:level>=5?8:6;
function canCut(actor,creature,context){
  return actor.level>=3&&actor.hp>0&&canReact(actor)&&actor.resources['bardic-inspiration']>0&&!incapacitated(actor)&&!has(actor,'silenced')&&distance(actor,creature)<=60&&canSee(actor,creature,context)&&!has(creature,'deafened')&&!creature.capabilities.conditionSuppressed?.(creature,'charmed');
}
function cut(actor,creature,context,kind){
  actor.reaction--;actor.resources['bardic-inspiration']--;const roll=context.dice.roll(die(actor.level));context.emit({type:'cutting-words',actor:actor.slot,target:creature.slot,kind,roll,usesLeft:actor.resources['bardic-inspiration']});return roll;
}
export function bardicInspiration(actor,target,context){
  if(!actor.bonus||!actor.resources['bardic-inspiration']||actor.slot===target.slot||distance(actor,target)>60||has(target,'deafened')||has(actor,'silenced')||incapacitated(actor))return false;
  actor.bonus--;actor.resources['bardic-inspiration']--;removeEffects(target,e=>e.id==='bardic-inspiration',context);
  addEffect(target,{id:'bardic-inspiration',source:actor.slot,inspirationDie:die(actor.level),untilSourceStart:actor.slot,expires:actor.turns+100},context);return true;
}
export function countercharm(actor,context){
  if(actor.level<6||!actor.action||incapacitated(actor)||has(actor,'silenced'))return false;
  actor.action--;addEffect(actor,{id:'countercharm',source:actor.slot,untilSourceEnd:actor.slot,expires:actor.turns+1},context);return true;
}
export function bard(p){
  const level=p.level;
  return {attacks:1,critical:20,initiative:level>=2?Math.floor(proficiency(level)/2):0,turnStart:[],
    resources:{'bardic-inspiration':Math.max(1,modifier(p.abilities.cha))},
    checkBonus:(_a,_ability,factor)=>level>=2&&factor===0?Math.floor(proficiency(level)/2):0,
    onInitiative:({actor,emit})=>{if(level===20&&actor.resources['bardic-inspiration']===0){actor.resources['bardic-inspiration']=1;emit({type:'superior-inspiration',actor:actor.slot});}},
    checkAdjustment:({actor,total,dc,...context})=>{
      if(level>=14&&actor.resources['bardic-inspiration']>0&&total<dc){actor.resources['bardic-inspiration']--;const roll=context.dice.roll(die(level));context.emit({type:'peerless-skill',actor:actor.slot,roll,usesLeft:actor.resources['bardic-inspiration']});return roll;}return 0;
    },
    opposingCheckAdjustment:({actor,creature,total,dc,...context})=>canCut(actor,creature,context)&&total>=dc?cut(actor,creature,context,'ability-check'):0,
    incomingAttackAdjustment:({actor,attacker,total,ac,critical,...context})=>!critical&&total>=ac&&total-ac<die(level)&&canCut(actor,attacker,context)?cut(actor,attacker,context,'attack'):0,
    damageRollReduction:({actor,source,...context})=>source&&canCut(actor,source,context)?cut(actor,source,context,'damage'):0,
    saveAdvantage:(actor,_ability,reason,context)=>!has(actor,'deafened')&&actor.effects.some(e=>e.id==='countercharm')&&(['frightened','charmed'].includes(context?.condition)||['frightened','fear','intimidating-presence','dragon-presence'].includes(reason)),
    beforeAction:casterBeforeAction,action:casterAction,preferredRange:casterRange,bonusAction:casterBonusAction,
  };
}
