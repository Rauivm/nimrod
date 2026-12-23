import {it,expect} from 'vitest';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {castSpell,attemptShield} from '../src/services/arena/v2/spells.js';
import {has,weaponAttack,damage,heal,speed} from '../src/services/arena/v2/combat.js';
import {endEffects,expireEffects} from '../src/services/arena/v2/effects.js';
import {coverage,armorClass} from '../src/services/arena/v2/rules.js';
const caster=(slot=0,spells=[],classId='wizard',level=5)=>createActor({format:2,rules:'SRD-5.1-2014',class:classId,level,subclass:'evocation',name:'Rules fixture',maxHp:200,abilities:{str:10,dex:14,con:14,int:18,wis:18,cha:18},
  weapon:'dagger',armor:'none',shield:false,twoHanded:false,offhand:null,styles:[],magic:{},speed:30,ammunition:0,skills:{},conditions:[],resistances:[],vulnerabilities:[],immunities:[],spells,hasFocus:true},slot,'balanced');
const ctx=(actors,values)=>{const events=[];return {actors,events,turnId:1,emit:e=>events.push(e),reactToAttack:attemptShield,dice:{roll(sides){const n=values.shift();if(!n||n>sides)throw Error(`Missing d${sides}: ${n}`);return n;}}};};
const next=(a,c)=>{a.action=1;a.bonus=1;a.reaction=1;a.turns++;c.turnId++;};
it('declares only classes with a concrete level matrix as validated',()=>{expect(coverage().find(c=>c.id==='sorcerer').levels).toEqual(Array.from({length:20},(_,i)=>i+1));});
it('scales cantrips by character level, upcasts damage, applies saves and uses the real action/slot budget',()=>{
  const a=caster(0,['fire-bolt','fireball']),b=caster(1),c=ctx([a,b],[15,4,5]);const r=castSpell(a,'fire-bolt',b,c);expect(r.damage).toBe(9);expect(a.action).toBe(0);expect(()=>castSpell(a,'fire-bolt',b,c)).toThrow('Ação');
  next(a,c);c.dice={roll:sides=>sides};const second=castSpell(a,'fireball',b,c,{level:3});expect(second.saved).toBe(true);expect(second.damage).toBe(24);expect(a.spellcasting.slots[3]).toBe(1);
});
it('does not give spell attacks Champion critical range and doubles only dice on a real critical',()=>{
  const a=caster(0,['inflict-wounds'],'cleric'),b=caster(1);a.position=25;const c=ctx([a,b],[20,1,2,3,4,5,6]);expect(castSpell(a,'inflict-wounds',b,c,{level:1}).damage).toBe(21);
  expect(c.events.find(e=>e.type==='spell-attack')).toMatchObject({critical:true});
});
it('Shield uses a reaction and a slot, changes the triggering hit, expires next turn and blocks Magic Missile',()=>{
  const a=caster(0),b=caster(1,['shield']),c=ctx([a,b],[11]);a.position=25;weaponAttack(a,b,c);
  expect(c.events.find(e=>e.type==='attack')).toMatchObject({hit:false,ac:17});expect(b.reaction).toBe(0);expect(b.spellcasting.slots[1]).toBe(3);
  b.turns++;expireEffects(b,'untilSourceStart',c);expect(armorClass(b)).toBe(12);
  const m=caster(0,['magic-missile']),def=caster(1,['shield']),mc=ctx([m,def],[]);expect(castSpell(m,'magic-missile',def,mc).damage).toBe(0);
});
it('Counterspell consumes real reactions and can itself be countered without allowing infinite reactions',()=>{
  const a=caster(0,['fireball','counterspell']),b=caster(1,['counterspell']),c=ctx([a,b],[1,...Array(8).fill(1)]);
  const result=castSpell(a,'fireball',b,c,{level:3});expect(result.countered).not.toBe(true);expect(c.events.filter(e=>e.type==='spell-cast'&&e.spell==='counterspell')).toHaveLength(2);
  expect(a.reaction).toBe(0);expect(b.reaction).toBe(0);expect(a.spellcasting.slots[3]).toBe(0);
});
it('Counterspell at a lower level uses an ability check rather than a fabricated success roll',()=>{
  const a=caster(0,['fireball'],'wizard',9),b=caster(1,['counterspell']),c=ctx([a,b],[20]);const result=castSpell(a,'fireball',b,c,{level:5});expect(result.countered).toBe(true);
  expect(c.events.find(e=>e.type==='ability-check')).toMatchObject({ability:'int',dc:15,total:24,success:true});
});
it('bonus-action magic allows another action cantrip but excludes a leveled action spell or a reaction on the same turn',()=>{
  const a=caster(0,['healing-word','fireball','fire-bolt','shield']),b=caster(1),c=ctx([a,b],[1,15,1,1]);a.hp=1;
  castSpell(a,'healing-word',a,c);expect(()=>castSpell(a,'fireball',b,c)).toThrow('ação bônus');expect(castSpell(a,'fire-bolt',b,c).cast).toBe(true);
  expect(()=>castSpell(a,'shield',a,c,{reaction:true,incoming:{kind:'attack'}})).toThrow('ação bônus');
});
it('Hold Person performs real saves, ends concentration when replaced and ends paralysis after a successful end-turn save',()=>{
  const a=caster(0,['hold-person','bless']),b=caster(1),c=ctx([a,b],[1,20]);castSpell(a,'hold-person',b,c);expect(has(b,'paralyzed')).toBe(true);expect(a.concentration.id).toBe('hold-person');
  endEffects(b,c);expect(has(b,'paralyzed')).toBe(false);expect(a.concentration).toBeNull();next(a,c);castSpell(a,'bless',a,c);expect(a.concentration.id).toBe('bless');
});
it('Invisibility survives its own casting, breaks on an attack, and Greater Invisibility persists until concentration ends',()=>{
  const a=caster(0,['invisibility','greater-invisibility'],'wizard',7),b=caster(1),c=ctx([a,b],[1,1]);castSpell(a,'invisibility',a,c);expect(has(a,'invisible')).toBe(true);a.position=25;
  weaponAttack(a,b,c);expect(has(a,'invisible')).toBe(false);expect(a.concentration).toBeNull();next(a,c);castSpell(a,'greater-invisibility',a,c);expect(has(a,'invisible')).toBe(true);
});
it('Chill Touch blocks healing and Ray of Frost changes movement without invented damage bonuses',()=>{
  const a=caster(0,['chill-touch','ray-of-frost']),b=caster(1),c=ctx([a,b],[15,1,1]);castSpell(a,'chill-touch',b,c);expect(has(b,'no-healing')).toBe(true);
  expect(heal(b,99,'test',c.emit)).toBe(0);a.turns++;expireEffects(a,'untilSourceStart',c);expect(heal(b,1,'test',c.emit)).toBe(1);
  next(a,c);c.dice={roll:()=>15};castSpell(a,'ray-of-frost',b,c);expect(speed(b)).toBe(20);
});
it('restoration chooses one condition and expensive material is required and consumed exactly once',()=>{
  const a=caster(0,['lesser-restoration','greater-restoration'],'cleric',9),b=caster(1),c=ctx([a,b],[]);a.conditions=['blinded','poisoned'];castSpell(a,'lesser-restoration',a,c);expect(a.conditions).toEqual(['poisoned']);
  next(a,c);expect(()=>castSpell(a,'greater-restoration',a,c)).toThrow('Componente');a.materials={'greater-restoration':1};a.exhaustion=2;castSpell(a,'greater-restoration',a,c);expect(a.exhaustion).toBe(1);expect(a.materials['greater-restoration']).toBe(0);
});
it('different damage types use separate defenses and one concentration save for the same spell',()=>{
  const a=caster(0,['flame-strike'],'cleric',9),b=caster(1),c=ctx([a,b],[1,...Array(8).fill(1),20]);b.resistances=['fire'];b.concentration={id:'test',key:'key'};
  expect(castSpell(a,'flame-strike',b,c,{level:5}).damage).toBe(6);expect(c.events.filter(e=>e.type==='saving-throw'&&e.reason==='concentration')).toHaveLength(1);
});
