import {simulateDuel} from '../duelEngine.js';
import {createActor2024} from '../rules2024/capabilities.js';
import {weaponSpec2024} from '../rules2024/attackMechanics.js';
import {reactionShield2024,plannedSpell2024} from '../rules2024/casting.js';
import {spellDice2024,spell2024} from '../rules2024/spellCatalog.js';
import {ammunitionType} from '../rules2024/equipment.js';
import {heal,save,distance,speed,has} from '../v2/combat.js';
import {modifier} from '../catalog.js';
import {validateRegulationProfile} from './profile.js';
import {REGULATION_ENGINE,REGULATION_RULES} from './constants.js';
function packPolicy(id,pack){
  // House rules explicitly exclude hard control, planar removal and companions.
  // Keep the ordinary class packs unchanged for the official rules modes.
  if(id==='monk')return {...pack,afterSuccessfulAttack:null,attackStep:null};
  if(id==='warlock')return {...pack,afterSuccessfulAttack:null};
  if(id==='barbarian')return {...pack,preventKnockout:({actor,...context})=>{
    if(actor.progression.levels.barbarian<11||!actor.rage||actor.regulationRallyUsed||actor.arenaHealingRemaining<=0)return;
    actor.regulationRallyUsed=true;if(!save(actor,'con',10,context,{reason:'regulation-relentless-rage'}))return;
    actor.hp=Math.min(Math.ceil(actor.maxHp*.1),actor.arenaHealingRemaining);actor.arenaHealingRemaining-=actor.hp;context.emit({type:'regulation-rally',actor:actor.slot,remainingHp:actor.hp});
  }};
  return pack;
}
export function createRegulationActor(profile,slot,strategy){
  const a=createActor2024(profile.combat,slot,strategy,{classPackPolicy:packPolicy}),originalAc=a.capabilities.armorClass,offset=profile.sourceAc-profile.combat.sourceAc;
  a.hp=a.maxHp=profile.maxHp;a.sourceAc=profile.sourceAc;a.arenaHealingRemaining=Math.floor(a.maxHp*profile.healingFraction);
  a.capabilities.armorClass=actor=>originalAc(actor)+offset;
  a.capabilities.stationaryAttackWhenFrightened=true;
  a.capabilities.healingLimit=(actor,amount)=>Math.min(amount,actor.arenaHealingRemaining);
  a.capabilities.afterHealing=(actor,amount)=>{actor.arenaHealingRemaining=Math.max(0,actor.arenaHealingRemaining-amount);};
  a.capabilities.outgoingDamageScale=(actor,target)=>actor.team===target.team?1:profile.damageScale;
  a.capabilities.spellScore=(actor,entry,spec,payment,fallback)=>{
    if(!['attack','save','missile'].includes(spec.kind))return fallback;
    if(spec.kind==='missile')return (payment.level+2)*3.5;
    const beams=spec.beams?1+Number(actor.level>=5)+Number(actor.level>=11)+Number(actor.level>=17):spec.rays?payment.level+1:1;
    return beams*(spellDice2024(spec,payment.level,actor.level)*(spec.sides+1)/2+(spec.bonus||0)+(spec.abilityBonus?modifier(actor.abilities[actor.progression.spells.abilities[entry.classId]]):0));
  };
  if(profile.classes.length>1){
    const originalRange=a.capabilities.preferredRange;
    a.capabilities.preferWeaponAction=(actor,target,plan,context)=>{
      const spell=spell2024(plan.entry.id);if(!['attack','save','missile'].includes(spell.kind))return false;
      const spec=actor.capabilities.currentWeaponSpec(actor),ranged=spec[3].includes('ranged'),reach=ranged?spec[6]:spec[3].includes('reach')?10:5;
      if(distance(actor,target)>reach&&has(actor,'frightened'))return false;
      if(distance(actor,target)>reach+(ranged?0:speed(actor))||spec[3].includes('ammunition')&&!actor.ammunitionPools[ammunitionType(actor.weapon)])return false;
      const ability=actor.capabilities.weaponAbility(actor,actor.weapon,spec),dice=spec[0]*(spec[1]+1)/2+(spec[7]||0),dueling=actor.styles.includes('dueling')&&actor.capabilities.duelingApplies(actor,{weapon:actor.weapon,ranged})?2:0;
      let value=actor.capabilities.attacks*(dice+modifier(actor.abilities[ability])+dueling);
      if(actor.progression.levels.rogue&&actor.sneakTurn!==context.turnId&&(ranged||spec[3].includes('finesse')))value+=Math.ceil(actor.progression.levels.rogue/2)*3.5;
      if(target.effects.some(e=>e.mark2024==='hunters-mark'&&e.source===actor.slot))value+=actor.capabilities.attacks*(actor.progression.levels.ranger>=20?5.5:3.5);
      if(actor.progression.levels.paladin>=11&&!ranged)value+=actor.capabilities.attacks*4.5;
      return value>plan.score*1.1;
    };
    a.capabilities.preferredRange=(actor,target,context)=>{const plan=plannedSpell2024(actor,target,context);if(plan&&actor.capabilities.preferWeaponAction(actor,target,plan,context)){const spec=actor.capabilities.currentWeaponSpec(actor);return spec[3].includes('ranged')?spec[5]:spec[3].includes('reach')?10:5;}return originalRange(actor,target,context);};
  }
  return a;
}
const driver={engineVersion:REGULATION_ENGINE,rulesVersion:REGULATION_RULES,validateProfile:validateRegulationProfile,createActor:createRegulationActor,weaponSpecification:weaponSpec2024,reactToAttack:reactionShield2024,heal,inputError:'Perfis do regulamento da Arena inválidos.',linkActors:(actors,c)=>{for(const actor of actors)actor.combatRoster=c.actors;}};
export function simulateRegulation(input,dice){return regulationDuel(input,dice,driver);}
export function simulateCompetitiveRegulation(input,dice){return regulationDuel(input,dice,{...driver,engineVersion:'arena-competitive-regulation-1.0.0',crossLevel:true});}
function regulationDuel(input,dice,selectedDriver){
  if(input.maxRounds!==undefined&&(!Number.isInteger(input.maxRounds)||input.maxRounds<1||input.maxRounds>200))throw Error('Invalid round limit');
  const snapshots=input.snapshots;
  const result=simulateDuel({...input,maxRounds:Math.min(input.maxRounds??50,50)},dice,selectedDriver);
  return {...result,regulationVersion:'1.0.0',events:[...result.events.slice(0,-1),{...result.events.at(-1),regulationVersion:'1.0.0'}],adaptations:snapshots.map(s=>({name:s.profile.name,damageScale:s.profile.damageScale,maxHp:s.profile.maxHp,ac:s.profile.sourceAc,healingLimit:Math.floor(s.profile.maxHp*s.profile.healingFraction)}))};
}
