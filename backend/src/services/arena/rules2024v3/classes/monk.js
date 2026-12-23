import {weaponAttack,approach,dash,has,heal} from '../../v2/combat.js';
import {spendBudget,canUseBonus} from '../../v2/actions.js';
import {spendResource} from '../resources.js';
import {isMonkWeapon} from '../equipment.js';

export const unarmoredMovement2024=level=>level>=18?30:level>=14?25:level>=10?20:level>=6?15:level>=2?10:0;
export const martialArtsAvailable=actor=>!!actor.progression.levels.monk&&actor.armor==='none'&&!actor.shield&&[actor.weapon,actor.offhand].filter(Boolean).every(isMonkWeapon);
export function monk2024(profile){
  const level=profile.progression.levels.monk||0;
  return {
    speed:actor=>actor.armor==='none'&&!actor.shield?unarmoredMovement2024(level):0,
    onInitiative:({actor,...context})=>{
      if(level<2||!actor.resources['uncanny-metabolism']||actor.resources.focus>=level&&actor.hp>=actor.maxHp)return;
      spendResource(actor,'uncanny-metabolism');actor.resources.focus=level;const roll=context.dice.roll(actor.progression.martialArtsDie);
      heal(actor,level+roll,'uncanny-metabolism',context.emit);context.emit({type:'uncanny-metabolism',actor:actor.slot,roll,focus:actor.resources.focus});
    },
    beforeAction:({actor,...context})=>{
      actor.martialArts=martialArtsAvailable(actor);
      if(level<2||!canUseBonus(actor,context)||actor.strategy!=='defensive'||actor.hp>=actor.maxHp/2||!actor.resources.focus)return;
      spendBudget(actor,'bonus',context);spendResource(actor,'focus');actor.dodging=true;actor.disengaged=true;
      context.emit({type:'patient-defense',actor:actor.slot,dodge:true,disengage:true,focus:actor.resources.focus});
    },
    closeRange:({actor,target,...context})=>{
      if(level<2||!canUseBonus(actor,context)||has(actor,'frightened'))return false;
      spendBudget(actor,'bonus',context);
      // A free bonus Dash is the 2024 base option. Focus is spent only for the
      // extra Disengage/jump benefit, never required merely to Dash.
      const enhanced=!!actor.resources.focus&&context.actors.some(a=>a!==actor&&Math.abs(a.position-actor.position)<=5);
      if(enhanced){spendResource(actor,'focus');actor.disengaged=true;actor.doubleJumpTurn=context.turnId;}
      dash(actor,context,{bonusAction:true});context.emit({type:'step-of-the-wind',actor:actor.slot,enhanced,focus:actor.resources.focus});return approach(actor,target,context);
    },
    bonusAction:({actor,target,...context})=>{
      if(!canUseBonus(actor,context)||!target.hp)return false;
      actor.martialArts=martialArtsAvailable(actor);
      const flurry=level>=2&&actor.resources.focus>0&&(actor.strategy==='aggressive'||actor.strategy==='balanced'&&actor.resources.focus>=2);
      if(!flurry&&!actor.martialArts)return false;
      spendBudget(actor,'bonus',context);if(flurry)spendResource(actor,'focus');
      context.emit({type:flurry?'flurry-of-blows':'martial-arts',actor:actor.slot,focus:actor.resources.focus||0});
      for(let n=0;n<(flurry?2:1)&&actor.hp&&target.hp;n++)weaponAttack(actor,target,context,{weaponId:'unarmed',tag:flurry?'flurry':'martial-arts'});
      return true;
    },
  };
}
