import {modifier} from '../catalog.js';
import {incapacitated,distance} from './combat.js';
import {sanctuaryContains2024} from './classes/druid.js';
const paladins=actor=>(actor.combatRoster||[actor]).filter(provider=>provider.team===actor.team&&provider.progression?.levels.paladin>=6&&provider.hp>0&&!incapacitated(provider)&&distance(actor,provider)<=(provider.progression.levels.paladin>=18?30:10));
const sanctuaries=actor=>(actor.combatRoster||[actor]).flatMap(provider=>provider.team===actor.team&&provider.hp>0&&!incapacitated(provider)?provider.effects.filter(e=>e.naturesSanctuary2024&&sanctuaryContains2024(actor,e)):[]);
const halfCover=actor=>actor.effects.some(e=>e.halfCover2024)||paladins(actor).some(provider=>provider.effects.some(e=>e.halfCover2024))||sanctuaries(actor).length>0;
export function auraPolicies2024(){return {
  saveBonus:(actor,ability)=>Math.max(0,...paladins(actor).map(provider=>Math.max(1,modifier(provider.abilities.cha))))+(ability==='dex'&&halfCover(actor)?2:0),
  coverBonus:actor=>halfCover(actor)?2:0,
  resistance:(actor,type)=>sanctuaries(actor).some(zone=>zone.resistance===type)||(actor.combatRoster||[]).some(pet=>pet.companionKind==='dragon'&&pet.companionOwner===actor.slot&&pet.hp>0&&!pet.dismissed&&pet.element===type&&actor.turns<pet.expires&&(!pet.concentrationKey||actor.concentration?.key===pet.concentrationKey)),
  conditionSuppressed:(actor,id)=>['frightened','charmed'].includes(id)&&paladins(actor).some(provider=>id==='frightened'&&provider.progression.levels.paladin>=10||id==='charmed'&&provider.classes.some(c=>c.id==='paladin'&&c.subclass==='devotion'&&c.level>=7)),
};}
