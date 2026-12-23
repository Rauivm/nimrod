import {canReact} from '../combat.js';
import {modifier,WEAPONS} from '../rules.js';
import {has,incapacitated,distance,rollDamage,weaponAttack} from '../combat.js';
import {addEffect,effectiveMaxHp} from '../effects.js';
import {casterAction,casterRange} from '../spellAi.js';
import {castSpell} from '../spells.js';
import {spellPayment} from '../spellState.js';
const favored=(actor,target)=>actor.choices.favoredEnemies.includes(target.creatureType||'humanoid')||actor.choices.favoredEnemies.includes(`humanoid:${target.race||'human'}`)&&(target.creatureType||'humanoid')==='humanoid';
export function hunterMultiattack(actor,target,context){
  if(actor.level<11||!actor.action||incapacitated(actor))return false;
  const ranged=actor.choices.multiattack==='volley',spec=WEAPONS[actor.weapon];
  if(ranged!==spec[3].includes('ranged'))return false;
  actor.action--;context.emit({type:'hunter-multiattack',actor:actor.slot,choice:actor.choices.multiattack});
  const candidates=context.actors.filter(a=>a.slot!==actor.slot&&a.hp>0&&(ranged?Math.abs(a.position-target.position)<=10:distance(actor,a)<=5));
  for(const candidate of candidates)weaponAttack(actor,candidate,context);
  return true;
}
export function primevalAwareness(actor,context,level=1){
  if(actor.level<3||!actor.action||!actor.spellcasting.slots[level])return false;
  actor.action--;actor.spellcasting.slots[level]--;
  const types=['aberration','celestial','dragon','elemental','fey','fiend','undead'];
  const present=types.filter(type=>context.actors.some(a=>a.slot!==actor.slot&&a.creatureType===type&&distance(actor,a)<=5280));
  addEffect(actor,{id:'primeval-awareness',source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10*level},context);
  context.emit({type:'primeval-awareness',actor:actor.slot,slot:level,present});return true;
}
export function ranger(p){
  const level=p.level;
  return {attacks:level>=5?2:1,critical:20,initiative:0,resources:{},initial:{colossusTurn:null,foeSlayerTurn:null,hordeTurn:null},turnStart:[],
    evasion:level>=15&&p.choices.superiorDefense==='evasion',ignoreUnseenAttackPenalty:level>=18,ignoreNaturalDifficultTerrain:level>=8,
    saveAdvantage:(a,_ability,reason)=>level>=7&&a.choices.defensiveTactics==='steel-will'&&['frightened','fear','intimidating-presence','dragon-presence'].includes(reason),
    incomingDisadvantage:(a,attack)=>level>=7&&a.choices.defensiveTactics==='escape-the-horde'&&attack.tag==='opportunity',
    wasHit:({actor,attacker,...context})=>{
      if(level<7||actor.choices.defensiveTactics!=='multiattack-defense')return;
      const turn=context.actors.find(a=>a.slot===(context.activeSlot??attacker.slot));
      if(!actor.effects.some(e=>e.id==='multiattack-defense'&&e.attacker===attacker.slot&&e.turnId===context.turnId))addEffect(actor,{id:'multiattack-defense',ac:4,attacker:attacker.slot,turnId:context.turnId,source:actor.slot,untilSourceEnd:turn.slot,expires:turn.turns},context);
    },
    attackAdjustment:({actor,target,total,natural,ac,...context})=>{
      const bonus=modifier(actor.abilities.wis);
      if(level===20&&context.activeSlot===actor.slot&&actor.foeSlayerTurn!==context.turnId&&favored(actor,target)&&natural!==1&&total<ac&&total+bonus>=ac){actor.foeSlayerTurn=context.turnId;context.emit({type:'foe-slayer',actor:actor.slot,kind:'attack',bonus});return bonus;}return 0;
    },
    extraDamagePackets:({actor,target,critical,attack,...context})=>{
      const packets=[];
      if(level>=3&&actor.choices.hunterPrey==='colossus-slayer'&&actor.colossusTurn!==context.turnId&&target.hp<effectiveMaxHp(target)){
        actor.colossusTurn=context.turnId;const rolls=rollDamage(context.dice,1,8,{critical});packets.push({raw:rolls.reduce((n,r)=>n+r.value,0),type:WEAPONS[attack.weapon][2]});context.emit({type:'colossus-slayer',actor:actor.slot,critical,rolls:rolls.map(r=>r.value)});
      }
      if(level===20&&context.activeSlot===actor.slot&&actor.foeSlayerTurn!==context.turnId&&favored(actor,target)){
        actor.foeSlayerTurn=context.turnId;const bonus=modifier(actor.abilities.wis);packets.push({raw:Math.max(0,bonus),type:WEAPONS[attack.weapon][2]});context.emit({type:'foe-slayer',actor:actor.slot,kind:'damage',bonus});
      }
      return packets;
    },
    beforeDamage:({actor,source,amount,attack,emit})=>{
      if(level>=15&&actor.choices.superiorDefense==='uncanny-dodge'&&attack&&amount>0&&canReact(actor)&&source&&!has(actor,'blinded')&&!has(source,'invisible')&&!incapacitated(actor)){
        actor.reaction--;emit({type:'uncanny-dodge',actor:actor.slot,originalDamage:amount});return {multiplier:.5};
      }return null;
    },
    afterAttack:({actor,attacker,attack,hit,...context})=>{
      if(!canReact(actor)||!actor.hp)return;
      if(level>=3&&actor.choices.hunterPrey==='giant-killer'&&['lg','huge','grg'].includes(attacker.size)&&distance(actor,attacker)<=5&&!has(actor,'blinded')&&!has(attacker,'invisible')){actor.reaction--;context.emit({type:'giant-killer',actor:actor.slot,target:attacker.slot});weaponAttack(actor,attacker,context,{reaction:true});return;}
      if(level>=15&&actor.choices.superiorDefense==='stand-against-the-tide'&&!hit&&!attack.ranged){
        const other=context.actors.find(a=>a.slot!==actor.slot&&a.slot!==attacker.slot&&a.hp>0&&distance(attacker,a)<=5);
        if(other&&attack.weapon){actor.reaction--;context.emit({type:'stand-against-the-tide',actor:actor.slot,target:other.slot});weaponAttack(attacker,other,context,{weaponId:attack.weapon,tag:'redirected'});}
      }
    },
    afterWeaponAttack:({actor,target,attack,...context})=>{
      if(level<3||context.activeSlot!==actor.slot||actor.choices.hunterPrey!=='horde-breaker'||actor.hordeTurn===context.turnId)return;
      const other=context.actors.find(a=>a.slot!==actor.slot&&a.slot!==target.slot&&a.hp>0&&distance(a,target)<=5&&distance(a,actor)<=(attack.ranged?WEAPONS[attack.weapon][6]:5));
      if(other){actor.hordeTurn=context.turnId;context.emit({type:'horde-breaker',actor:actor.slot,target:other.slot});weaponAttack(actor,other,context);}
    },
    preferredRange:casterRange,
    beforeAction:({actor,target,...context})=>{
      if(actor.bonus&&actor.spellcasting.known.includes('hunters-mark')&&spellPayment(actor,'hunters-mark')&&!target.effects.some(e=>e.id==='hunters-mark'&&e.source===actor.slot)&&distance(actor,target)<=90){
        try{castSpell(actor,'hunters-mark',target,context);}catch(error){if(!error.statusCode)throw error;}
      }
    },
    action:casterAction,
  };
}
