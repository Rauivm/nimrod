import {modifier,proficiency} from './rules.js';
import {CASTERS,spellResources} from './spellProgression.js';
import {spellSpec} from './spellCatalog.js';
import {arenaError} from '../catalog.js';

export function initializeSpellcasting(profile){
  if(!Object.hasOwn(CASTERS,profile.class))return null;
  return {ability:CASTERS[profile.class],...spellResources(profile.class,profile.level),known:[...(profile.spells||[])],free:{},castCount:0};
}
export const spellModifier=actor=>modifier(actor.abilities[actor.spellcasting.ability]);
export const spellDc=actor=>8+proficiency(actor.level)+spellModifier(actor);
export const spellAttackBonus=actor=>proficiency(actor.level)+spellModifier(actor);
export function spellPayment(actor,id,requestedLevel){
  const state=actor.spellcasting,spec=spellSpec(id);
  if(!state||!state.known.includes(id))return null;
  if(spec.level===0)return {kind:'cantrip',level:0};
  const free=state.free[id];
  if(free&&(free.uses===null||free.uses>0)&&(requestedLevel==null||requestedLevel===spec.level))return {kind:'free',level:spec.level,id};
  const level=requestedLevel??(spec.level>=6&&state.arcanum[spec.level]>0?spec.level:state.pact?.uses>0&&state.pact.level>=spec.level?state.pact.level:state.slots.findIndex((uses,i)=>i>=spec.level&&uses>0));
  if(!Number.isInteger(level)||level<spec.level||level>9)return null;
  if(state.slots[level]>0)return {kind:'slot',level};
  if(state.pact?.uses>0&&state.pact.level===level)return {kind:'pact',level};
  if(state.arcanum[level]>0&&actor.choices?.arcanum?.[level]===id&&spec.level===level)return {kind:'arcanum',level};
  return null;
}
export function payForSpell(actor,payment){
  const state=actor.spellcasting;
  if(payment.kind==='slot'){if(!state.slots[payment.level])throw Error('Spell slot exhausted');state.slots[payment.level]--;}
  else if(payment.kind==='pact'){if(!state.pact?.uses)throw Error('Pact slots exhausted');state.pact.uses--;}
  else if(payment.kind==='arcanum'){if(!state.arcanum[payment.level])throw Error('Arcanum exhausted');state.arcanum[payment.level]--;}
  else if(payment.kind==='free'&&state.free[payment.id].uses!==null){if(!state.free[payment.id].uses)throw Error('Free casting exhausted');state.free[payment.id].uses--;}
  else if(!['cantrip','free'].includes(payment.kind))throw Error('Unknown casting payment');
}
export function consumeSpellMaterial(actor,spec){
  if(!spec.components.includes('material'))return;
  if(spec.materials.cost>0||spec.materials.consumed){
    if(!(actor.materials?.[spec.id]>0))throw arenaError(`Componente material ausente: ${spec.name}.`);
    if(spec.materials.consumed)actor.materials[spec.id]--;
  }else if(!actor.hasFocus)throw arenaError('Foco ou bolsa de componentes ausente.');
}
export function spellRange(spec){
  if(typeof spec.range==='number')return spec.range;
  if(spec.range.units==='touch')return 5;
  if(spec.range.units==='self')return 0;
  if(spec.range.units==='mi')return Number(spec.range.value)*5280;
  const value=Number(spec.range.value);return Number.isFinite(value)&&value>=0?value:0;
}
export function spellDuration(spec){
  if(spec.rounds!==undefined)return spec.rounds;
  const value=Number(spec.duration.value),multiplier={round:1,minute:10,hour:600,day:14400}[spec.duration.units];
  return Number.isFinite(value)&&multiplier?value*multiplier:null;
}
