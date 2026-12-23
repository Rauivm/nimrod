import {modifier} from '../../catalog.js';
import {incapacitated,canReact,rollDamage,save,distance,dash,approach} from '../combat.js';
import {addEffect} from '../effects.js';
import {canUseBonus,spendBudget} from '../../v2/actions.js';
import {canSee} from '../../v2/visibility.js';
import {WEAPONS_2024} from '../equipment.js';
export function rogue2024(p){
  const level=p.progression.levels.rogue,thief=p.classes.some(c=>c.id==='rogue'&&c.subclass==='thief');
  return {
    extraFirstTurn:thief&&level>=17,elusive:level>=18,evasion:a=>level>=7&&!incapacitated(a),
    additionalSaves:level>=15?['wis','cha']:[],minimumCheck:(_a,_ability,rank)=>level>=7&&rank>=1?10:0,
    attackAdvantage:a=>!!a.steadyAim,
    afterD20:({actor,kind,rolled,bonus=0,dc,getDc,emit})=>{
      const threshold=getDc?getDc():dc;
      if(level<20||!Number.isFinite(threshold)||!actor.resources['stroke-of-luck']||rolled.natural+bonus>=threshold&&!(kind==='attack'&&rolled.natural===1)||kind==='attack'&&rolled.natural===20)return;
      actor.resources['stroke-of-luck']--;const rolls=[...rolled.rolls],selected=rolls.indexOf(rolled.natural);rolls[selected]=20;emit({type:'stroke-of-luck',actor:actor.slot,kind});return {rolls};
    },
    turnStart:[({actor})=>{actor.steadyAim=false;}],
    beforeAction:({actor,target,...c})=>{
      const spec=actor.capabilities.currentWeaponSpec(actor),inRange=distance(actor,target)<=(spec[3].includes('ranged')?spec[6]:spec[3].includes('reach')?10:5);
      if(level>=3&&inRange&&canUseBonus(actor,c)&&!actor.movementSpent){spendBudget(actor,'bonus',c);actor.steadyAim=true;addEffect(actor,{id:'steady-aim',source:actor.slot,speedZero:true,untilSourceEnd:actor.slot,expires:actor.turns},c);c.emit({type:'steady-aim',actor:actor.slot});}
    },
    closeRange:({actor,target,...c})=>{if(level<2||!canUseBonus(actor,c))return false;spendBudget(actor,'bonus',c);dash(actor,c,{bonusAction:true});return approach(actor,target,c);},
    onAttackRollResolved:({actor})=>{actor.steadyAim=false;},
    hitDice:({actor,target,attack,critical,advantage,disadvantage,turnId,dice,emit,actors})=>{
      const ally=p=>p!==actor&&p!==target&&p.team!=null&&p.team===actor.team&&p.hp&&!incapacitated(p)&&distance(p,target)<=5;
      if(actor.sneakTurn===turnId||!attack.ranged&&!WEAPONS_2024[attack.weapon]?.[3].includes('finesse')||disadvantage||!advantage&&!(actors||[]).some(ally))return [];
      actor.sneakTurn=turnId;let count=Math.ceil(level/2);const strikes=actor.classOptions?.rogue?.cunning||[];
      actor.cunningPending=[];
      for(const id of strikes.slice(0,level>=11?2:1)){const cost={trip:1,poison:1,daze:2,obscure:3,'knock-out':6}[id];if(cost<=count){count-=cost;actor.cunningPending.push(id);}}
      const rolls=rollDamage(dice,count,6,{critical});emit({type:'sneak-attack',actor:actor.slot,count,critical,rolls:rolls.map(r=>r.value)});return rolls;
    },
    afterSuccessfulAttack:({actor,target,...c})=>{
      for(const id of actor.cunningPending||[]){
        const ability=['trip','obscure'].includes(id)?'dex':'con',condition={trip:'prone',poison:'poisoned',obscure:'blinded','knock-out':'unconscious'}[id];
        if(id==='trip'&&['huge','grg'].includes(target.size))continue;
        if(!save(target,ability,8+actor.progression.proficiency+modifier(actor.abilities.dex),c,{reason:`cunning-${id}`,source:actor,condition}))addEffect(target,{id:`cunning-${id}`,condition,source:actor.slot,...(id==='trip'?{}:id==='daze'?{oneOption2024:true,untilSourceEnd:target.slot,expires:target.turns+1}:id==='obscure'?{untilSourceEnd:target.slot,expires:target.turns+1}:{dc:8+actor.progression.proficiency+modifier(actor.abilities.dex),repeat:'con',untilSourceEnd:actor.slot,expires:actor.turns+10,breakOnAnyDamage:id==='knock-out'})},c);
      }actor.cunningPending=[];
    },
    beforeDamage:({actor,source,amount,attack,...c})=>{if(level>=5&&attack&&amount>0&&canReact(actor)&&source&&canSee(actor,source,c)){actor.reaction--;c.emit({type:'uncanny-dodge',actor:actor.slot,originalDamage:amount});return {multiplier:.5};}},
  };
}
