import {spendResource} from './resources.js';
import {arenaError} from '../catalog.js';

// A legal deterministic policy decides before seeing the random value whether
// to use Luck. Heroic Inspiration rerolls one die afterward and keeps the new
// die, even when worse; it is not the 2014 Lucky three-die mechanic.
export function rerollHeroicDie(actor,rolls,index,sides,context){
  if(!Array.isArray(rolls)||!Number.isInteger(index)||index<0||index>=rolls.length||!Number.isInteger(sides)||sides<2||sides>100)throw arenaError('Dado inválido para Inspiração Heroica.');
  if(!spendResource(actor,'heroic-inspiration'))return null;
  const next=[...rolls],before=next[index];next[index]=context.dice.roll(sides);
  context.emit({type:'heroic-inspiration',actor:actor.slot,index,sides,before,after:next[index],usesLeft:actor.resources['heroic-inspiration']});return next;
}
export function featPolicies2024(profile){
  return {
    initiative:profile.feats.includes('alert')?profile.progression.proficiency:0,
    beforeD20:({actor,kind,advantage,disadvantage,emit})=>{
      if(kind==='initiative'||advantage||!actor.resources.luck)return null;
      if(!spendResource(actor,'luck'))return null;
      emit({type:'lucky',actor:actor.slot,kind,benefit:disadvantage?'cancel-disadvantage':'advantage',usesLeft:actor.resources.luck});return {advantage:true};
    },
    beforeIncomingD20:({actor,disadvantage,emit})=>{
      if(disadvantage||!actor.resources.luck||!spendResource(actor,'luck'))return null;
      emit({type:'lucky',actor:actor.slot,kind:'incoming-attack',benefit:'disadvantage',usesLeft:actor.resources.luck});return {disadvantage:true};
    },
    afterD20:({actor,kind,rolled,bonus=0,dc,getDc,criticalThreshold=20,...context})=>{
      if(!actor.resources['heroic-inspiration']||kind==='initiative')return null;
      const threshold=dc??getDc?.();if(!Number.isFinite(threshold)||rolled.natural+bonus>=threshold&&!(kind==='attack'&&rolled.natural===1)||kind==='attack'&&rolled.natural>=criticalThreshold)return null;
      const index=rolled.rolls.indexOf(rolled.natural),rolls=rerollHeroicDie(actor,rolled.rolls,index,20,context);return rolls?{rolls}:null;
    },
  };
}
