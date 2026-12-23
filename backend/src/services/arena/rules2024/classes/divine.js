import {modifier} from '../../catalog.js';
import {has,canReact,canHarm,distance,rollDamage,damageGroup,heal,save,weaponAttack} from '../combat.js';
import {canSee} from '../../v2/visibility.js';
import {addEffect,removeEffects,temporaryHp} from '../effects.js';
import {canUseAction,canUseBonus,spendBudget} from '../../v2/actions.js';
import {spendResource} from '../resources.js';
import {cast2024,canCast2024,spellDc2024} from '../casting.js';
const sum=rolls=>rolls.reduce((n,r)=>n+r.value,0);
const subclass=(p,id,sub)=>p.classes.some(c=>c.id===id&&c.subclass===sub&&c.level>=3);

export function layOnHands2024(actor,target,context,{amount=0,condition=null}={}){
  const l=actor.progression.levels.paladin;if(!l||!canUseBonus(actor,context)||distance(actor,target)>5)return false;
  const conditions=['poisoned',...l>=14?['blinded','charmed','deafened','frightened','paralyzed','stunned']:[]];
  if(condition){if(!conditions.includes(condition)||actor.resources['lay-on-hands']<5)return false;spendResource(actor,'lay-on-hands',5);target.conditions=target.conditions.filter(c=>c!==condition);removeEffects(target,e=>e.condition===condition,context);}
  else {if(!Number.isInteger(amount)||amount<1)return false;const paid=Math.min(actor.resources['lay-on-hands'],amount);if(!paid)return false;spendResource(actor,'lay-on-hands',paid);heal(target,paid,'lay-on-hands',context.emit);}
  spendBudget(actor,'bonus',context);context.emit({type:'lay-on-hands',actor:actor.slot,target:target.slot,condition,usesLeft:actor.resources['lay-on-hands']});return true;
}
export function paladin2024(p){
  const level=p.progression.levels.paladin,devotion=subclass(p,'paladin','devotion');
  return {
    saveAdvantage:(actor,_ability,_reason,c)=>actor.effects.some(e=>e.id==='holy-nimbus')&&['fiend','undead'].includes(c.source?.creatureType),
    beforeAttackAction:({actor,...c})=>{
      if(devotion&&!actor.effects.some(e=>e.id==='sacred-weapon')&&actor.weapon!=='unarmed'&&spendResource(actor,'paladin-channel'))addEffect(actor,{id:'sacred-weapon',weapon:actor.weapon,source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+100},c);
    },
    weaponAttackBonus:(actor,id)=>actor.effects.some(e=>e.id==='sacred-weapon'&&e.weapon===id)?Math.max(1,modifier(actor.abilities.cha)):0,
    extraDamagePackets:({actor,attack,critical,...c})=>{
      if(level<11||attack.ranged||attack.weapon?.startsWith('beast:'))return [];
      const rolls=rollDamage(c.dice,1,8,{critical});c.emit({type:'radiant-strikes',actor:actor.slot,rolls:rolls.map(r=>r.value)});return [{raw:sum(rolls),type:'radiant'}];
    },
    afterSuccessfulAttack:({actor,target,attack,critical,...c})=>{
      if(level<2||!attack||attack.ranged||attack.weapon?.startsWith('beast:')||!canUseBonus(actor,c))return;
      const free=actor.resources['paladin-smite']>0;
      try{const result=cast2024(actor,{id:'divine-smite',classId:'paladin'},target,c,{feature:true,free,trigger:{attack,critical}});if(free&&result.cast)spendResource(actor,'paladin-smite');
        if(devotion&&level>=15)addEffect(actor,{id:'smite-of-protection',source:actor.slot,halfCover2024:true,untilSourceStart:actor.slot,expires:actor.turns+1},c);
      }catch(error){if(!error.statusCode)throw error;}
    },
    beforeAction:({actor,...c})=>{
      if(actor.hp<actor.maxHp*({aggressive:.25,balanced:.55,defensive:.8}[actor.strategy]))layOnHands2024(actor,actor,c,{amount:actor.maxHp-actor.hp});
      else if(has(actor,'poisoned'))layOnHands2024(actor,actor,c,{condition:'poisoned'});
      if(devotion&&level>=20&&canUseBonus(actor,c)&&spendResource(actor,'holy-nimbus')){spendBudget(actor,'bonus',c);addEffect(actor,{id:'holy-nimbus',source:actor.slot,illumination:true,untilSourceStart:actor.slot,expires:actor.turns+100},c);}
    },
    onOtherTurnStart:({actor,target,...c})=>{if(target.team!==actor.team&&actor.effects.some(e=>e.id==='holy-nimbus')&&distance(actor,target)<=(level>=18?30:10))damageGroup(target,[{raw:modifier(actor.abilities.cha)+actor.progression.proficiency,type:'radiant'}],c,{source:actor.slot,magical:true});},
    action:({actor,...c})=>{
      if(level<5||!actor.classOptions.paladin?.steed||c.actors.some(a=>a.companionOwner===actor.slot&&a.companionKind==='steed'&&a.hp>0)||!canCast2024(actor,{id:'find-steed',classId:'paladin'},actor,c))return false;
      const free=actor.resources['faithful-steed']>0;
      try{cast2024(actor,{id:'find-steed',classId:'paladin'},actor,c,{feature:true,free});if(free)spendResource(actor,'faithful-steed');return true;}catch(e){if(!e.statusCode)throw e;return false;}
    },
  };
}
export function divineSpark2024(actor,target,c,{healing=false}={}){
  const level=actor.progression.levels.cleric;
  if(level<2||!canUseAction(actor,c)||!actor.castingEquipment?.cleric||target===actor||distance(actor,target)>30||!canSee(actor,target,c)||!spendResource(actor,'cleric-channel'))return false;
  spendBudget(actor,'action',c);const count=level>=18?4:level>=13?3:level>=7?2:1,rolls=rollDamage(c.dice,count,8),raw=Math.max(0,sum(rolls)+modifier(actor.abilities.wis));
  if(healing)heal(target,raw,'divine-spark',c.emit);else {const saved=save(target,'con',spellDc2024(actor,'cleric'),c,{reason:'divine-spark',source:actor});damageGroup(target,[{raw,type:'radiant'}],c,{source:actor.slot,saved,saveHalf:true});}
  c.emit({type:'divine-spark',actor:actor.slot,target:target.slot,rolls:rolls.map(r=>r.value),healing});return true;
}
export function cleric2024(p){
  const level=p.progression.levels.cleric,life=subclass(p,'cleric','life');
  return {
    checkBonus:(a,ability,_rank,{skill})=>a.classOptions.cleric.order==='thaumaturge'&&ability==='int'&&['arc','rel'].includes(skill)?Math.max(1,modifier(a.abilities.wis)):0,
    extraDamagePackets:({actor,attack,critical,turnId,activeSlot,...c})=>{
      if(attack.weapon==='unarmed'||attack.weapon?.startsWith('beast:')||level<7||actor.classOptions.cleric.strikes!=='divine-strike'||activeSlot!==actor.slot||actor.divineStrikeTurn===turnId)return [];
      actor.divineStrikeTurn=turnId;return [{raw:sum(rollDamage(c.dice,level>=14?2:1,8,{critical})),type:'radiant'}];
    },
    spellDamageBonus:({actor,entry,spec})=>entry.classId==='cleric'&&spec.level===0&&level>=7&&actor.classOptions.cleric.strikes==='potent-spellcasting'?modifier(actor.abilities.wis):0,
    afterCast:({actor,entry,spec,result,...c})=>{if(result.damage>0&&level>=14&&entry.classId==='cleric'&&spec.level===0&&actor.classOptions.cleric.strikes==='potent-spellcasting')temporaryHp(actor,2*modifier(actor.abilities.wis),{id:'improved-blessed-strikes'},c);},
    action:({actor,target,...c})=>{
      if(level>=2&&target.creatureType==='undead'&&!target.effects.some(e=>e.turnedBy===actor.slot)&&distance(actor,target)<=30&&actor.castingEquipment?.cleric&&actor.resources['cleric-channel']>0){
        spendBudget(actor,'action',c);spendResource(actor,'cleric-channel');const dc=spellDc2024(actor,'cleric');
        if(!save(target,'wis',dc,c,{reason:'turn-undead',source:actor})){
          if(level>=5){const count=Math.max(1,modifier(actor.abilities.wis));damageGroup(target,[{raw:sum(rollDamage(c.dice,count,8)),type:'radiant'}],c,{source:actor.slot});}
          for(const condition of ['frightened','incapacitated'])addEffect(target,{id:`turn-undead-${condition}`,condition,turnedBy:actor.slot,source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10},c);
        }c.emit({type:'turn-undead',actor:actor.slot,target:target.slot});return true;
      }
      if(life&&actor.hp<actor.maxHp/2&&actor.resources['cleric-channel']>0&&actor.castingEquipment?.cleric&&!has(actor,'no-healing')){spendResource(actor,'cleric-channel');spendBudget(actor,'action',c);heal(actor,Math.min(5*level,Math.floor(actor.maxHp/2)-actor.hp),'preserve-life',c.emit);return true;}
      const intervention=actor.classOptions.cleric.intervention;
      if(level>=10&&intervention&&actor.resources['divine-intervention']&&actor.hp<actor.maxHp/2){const result=cast2024(actor,{id:intervention,classId:'cleric'},actor,c,{feature:true,free:true,activation:'action',noMaterial:true});if(result.cast)spendResource(actor,'divine-intervention');return true;}
      if(!actor.spells.some(e=>e.classId==='cleric'&&e.id==='sacred-flame')&&canHarm(actor,target))return divineSpark2024(actor,target,c);
      return false;
    },
  };
}
export function ranger2024(p){
  const level=p.progression.levels.ranger,hunter=subclass(p,'ranger','hunter');
  return {
    blindsightRange:level>=18?30:0,
    speed:actor=>level>=6&&!['ring-mail','chain-mail','splint','plate'].includes(actor.armor)?10:0,
    ignoreConcentrationDamage:actor=>level>=13&&actor.concentration?.id==='hunters-mark',
    attackAdvantage:(actor,_attack,{target})=>level>=17&&target.effects.some(e=>e.mark2024==='hunters-mark'&&e.source===actor.slot),
    incomingDisadvantage:(actor,attack)=>hunter&&level>=7&&(actor.classOptions.ranger.defense==='escape-the-horde'&&attack.tag==='opportunity'||actor.effects.some(e=>e.id==='multiattack-defense'&&e.attacker===attack.source)),
    beforeAction:({actor,target,...c})=>{
      if(level>=14&&canUseBonus(actor,c)&&!has(actor,'invisible')&&spendResource(actor,'natures-veil')){spendBudget(actor,'bonus',c);addEffect(actor,{id:'natures-veil',condition:'invisible',source:actor.slot,untilSourceEnd:actor.slot,expires:actor.turns+1},c);return;}
      if(canUseBonus(actor,c)&&canCast2024(actor,{id:'hunters-mark',classId:'ranger'},target,c)&&!target.effects.some(e=>e.mark2024==='hunters-mark'&&e.source===actor.slot)&&actor.resources['favored-enemy']){cast2024(actor,{id:'hunters-mark',classId:'ranger'},target,c,{feature:true,free:true});spendResource(actor,'favored-enemy');}
    },
    wasHit:({actor,attacker,...c})=>{if(hunter&&level>=7&&actor.classOptions.ranger.defense==='multiattack-defense')addEffect(actor,{id:'multiattack-defense',attacker:attacker.slot,incomingDisadvantage:true,source:actor.slot,untilSourceEnd:attacker.slot,expires:attacker.turns},c);},
    extraDamagePackets:({actor,target,critical,attack,turnId,...c})=>{
      if(!hunter||attack.weapon==='unarmed'||attack.weapon?.startsWith('beast:')||actor.classOptions.ranger.prey!=='colossus-slayer'||actor.colossusTurn===turnId||target.hp>=target.maxHp)return [];
      actor.colossusTurn=turnId;return [{raw:sum(rollDamage(c.dice,1,8,{critical})),type:attack.weaponSpec[2]}];
    },
    onAttackRollResolved:({actor,target,turnId})=>{if(actor.targetsTurn!==turnId){actor.targetsTurn=turnId;actor.attackedTargets=[];}if(!actor.attackedTargets.includes(target.slot))actor.attackedTargets.push(target.slot);},
    afterWeaponAttack:({actor,target,attack,...c})=>{
      if(!hunter||attack.weapon==='unarmed'||attack.weapon?.startsWith('beast:')||c.activeSlot!==actor.slot||actor.classOptions.ranger.prey!=='horde-breaker'||actor.hordeTurn===c.turnId)return;
      const other=c.actors.find(a=>a!==actor&&a!==target&&a.team!==actor.team&&a.hp&&!actor.attackedTargets?.includes(a.slot)&&canSee(actor,a,c)&&distance(a,target)<=5&&distance(actor,a)<=(attack.ranged?attack.weaponSpec[6]:5));
      if(other){actor.hordeTurn=c.turnId;weaponAttack(actor,other,c,{weaponId:attack.weapon,spec:attack.weaponSpec});}
    },
    beforeDamage:({actor,packets,...c})=>{
      if(!hunter||level<15||!canReact(actor))return;actor.reaction--;
      const types=[...new Set(packets.map(p=>p.type))],active=c.actors.find(a=>a.slot===c.activeSlot);
      addEffect(actor,{id:'superior-hunters-defense',source:actor.slot,resistances:types,untilSourceEnd:active?.slot??actor.slot,expires:active?.turns??actor.turns},c);
    },
    action:({actor,...c})=>{if(level<10||actor.temporaryHp||actor.strategy!=='defensive'||!spendResource(actor,'tireless'))return false;spendBudget(actor,'action',c);temporaryHp(actor,Math.max(1,c.dice.roll(8)+modifier(actor.abilities.wis)),{id:'tireless'},c);return true;},
  };
}
export function bard2024(p){
  const level=p.progression.levels.bard,lore=subclass(p,'bard','lore'),die=level>=15?12:level>=10?10:level>=5?8:6;
  const canCut=(actor,target,c)=>lore&&actor.resources['bardic-inspiration']>0&&canReact(actor)&&distance(actor,target)<=60&&canSee(actor,target,c);
  const cut=(actor,target,c,kind)=>{actor.reaction--;spendResource(actor,'bardic-inspiration');const roll=c.dice.roll(die);c.emit({type:'cutting-words',actor:actor.slot,target:target.slot,kind,roll});return roll;};
  const peerless=({actor,total,dc,...c})=>{if(!lore||level<14||total>=dc||actor.resources['bardic-inspiration']<1)return 0;const roll=c.dice.roll(die);if(total+roll>=dc)spendResource(actor,'bardic-inspiration');c.emit({type:'peerless-skill',actor:actor.slot,roll,success:total+roll>=dc});return roll;};
  return {
    checkBonus:(_a,_ability,rank,{skill})=>level>=2&&skill&&rank===0?Math.floor(p.progression.proficiency/2):0,
    onInitiative:({actor})=>{if(level>=18)actor.resources['bardic-inspiration']=Math.max(2,actor.resources['bardic-inspiration']);},
    checkAdjustment:peerless,attackAdjustment:c=>peerless({...c,dc:c.ac}),
    failedSaveReroll:({actor,condition,source,...c})=>{if(level<7||!['charmed','frightened'].includes(condition)||!canReact(actor))return;actor.reaction--;c.emit({type:'countercharm',actor:actor.slot});return {advantage:true};},
    incomingAttackAdjustment:({actor,attacker,total,ac,critical,...c})=>!critical&&total>=ac&&canCut(actor,attacker,c)?cut(actor,attacker,c,'attack'):0,
    damageRollReduction:({actor,source,...c})=>source&&canCut(actor,source,c)?cut(actor,source,c,'damage'):0,
    opposingCheckAdjustment:({actor,creature,total,dc,...c})=>total>=dc&&canCut(actor,creature,c)?cut(actor,creature,c,'check'):0,
  };
}
export function bardicInspiration2024(actor,target,c){
  const level=actor.progression.levels.bard;if(!level||actor===target||!canUseBonus(actor,c)||distance(actor,target)>60||!canSee(target,actor,c)&&has(target,'deafened')||!spendResource(actor,'bardic-inspiration'))return false;
  spendBudget(actor,'bonus',c);removeEffects(target,e=>e.id==='bardic-inspiration',c);addEffect(target,{id:'bardic-inspiration',inspirationDie:level>=15?12:level>=10?10:level>=5?8:6,source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+600},c);return true;
}
