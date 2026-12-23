import {it,expect} from 'vitest';
import {spellResources,multiclassSlots} from '../src/services/arena/v2/spellProgression.js';
import {SRD_SPELLS,spellSpec,spellParts,SPELL_PROVENANCE} from '../src/services/arena/v2/spellCatalog.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {initializeSpellcasting,spellPayment,payForSpell,consumeSpellMaterial} from '../src/services/arena/v2/spellState.js';
import {damageGroup,endConcentration} from '../src/services/arena/v2/combat.js';
import {armorClass} from '../src/services/arena/v2/rules.js';
const actor=()=>createActor(buildNpcTemplate('fighter-bulwark',20).profile,0,'balanced');
const ctx=values=>{const events=[];return {actors:[],events,emit:e=>events.push(e),dice:{roll(sides){const n=values.shift();if(!n||n>sides)throw Error('Missing die');return n;}}};};
it('imports the 319 SRD-2014 spells with exact official class lists, provenance and explicit resolver gating',()=>{
  expect(Object.keys(SRD_SPELLS)).toHaveLength(319);expect(SPELL_PROVENANCE.revision).toBe('8e67021c812a60327731dbb6df8c529484c3a3a9');
  expect(SRD_SPELLS.fireball.classes).toEqual(['sorcerer','wizard']);expect(SRD_SPELLS['cure-wounds'].classes).toContain('paladin');expect(()=>spellSpec('wish')).toThrow('ainda');expect(()=>spellSpec('hex')).toThrow();
});
it('uses full, single-class half-caster and pact progression at all 20 levels without treating a half-caster like multiclass rounding',()=>{
  for(let level=1;level<=20;level++)for(const id of ['bard','cleric','druid','paladin','ranger','sorcerer','warlock','wizard']){
    const r=spellResources(id,level);expect(r.slots).toHaveLength(10);expect(r.slots.every(n=>Number.isInteger(n)&&n>=0)).toBe(true);
    if(id==='warlock'){expect(r.pact.level).toBe(Math.min(5,Math.ceil(level/2)));expect(r.pact.uses).toBe(level>=17?4:level>=11?3:level>=2?2:1);}
  }
  expect(spellResources('paladin',3).slots[1]).toBe(3);expect(multiclassSlots([{id:'paladin',level:3},{id:'ranger',level:1}])[1]).toBe(2);
  expect(spellResources('wizard',20).slots).toEqual([0,4,3,3,3,3,2,2,1,1]);
});
it('uses actual prose overrides for Flame Strike and Ice Storm instead of incorrect automatic compendium scaling',()=>{
  expect(spellParts(spellSpec('fire-bolt'),0,17)[0]).toMatchObject({count:4,sides:10});
  expect(spellParts(spellSpec('ice-storm'),6,11).map(p=>[p.count,p.sides])).toEqual([[4,8],[4,6]]);
  expect(spellParts(spellSpec('flame-strike'),7,13).map(p=>[p.count,p.type])).toEqual([[4,'radiant'],[6,'fire']]);
  expect(spellParts(spellSpec('cure-wounds'),3,5,4)[0]).toMatchObject({count:3,sides:8,bonus:4});
});
it('pays slots, pact slots and individual arcanum once and never creates lower-level pact slots',()=>{
  const a=actor();a.spellcasting=initializeSpellcasting({class:'warlock',level:17,spells:['fireball','power-word-stun']});a.choices={arcanum:{8:'power-word-stun'}};
  expect(spellPayment(a,'fireball')).toEqual({kind:'pact',level:5});expect(spellPayment(a,'fireball',3)).toBeNull();payForSpell(a,spellPayment(a,'fireball'));expect(a.spellcasting.pact.uses).toBe(3);
  const arcanum=spellPayment(a,'power-word-stun');expect(arcanum).toMatchObject({kind:'arcanum',level:8});payForSpell(a,arcanum);expect(spellPayment(a,'power-word-stun')).toBeNull();
  a.hasFocus=false;expect(()=>consumeSpellMaterial(a,spellSpec('bless'))).toThrow('Foco');a.hasFocus=true;expect(()=>consumeSpellMaterial(a,spellSpec('bless'))).not.toThrow();
});
it('resolves a mixed-type source with one concentration check and removes all owned effects when it ends',()=>{
  const a=actor(),b=createActor(buildNpcTemplate('rogue-duelist',20).profile,1,'balanced'),c=ctx([20]);c.actors=[a,b];a.concentration={id:'bless',key:'test-key'};
  a.effects=[{id:'bless',concentrationKey:'test-key'},{id:'other'}];b.effects=[{id:'bless',concentrationKey:'test-key'}];
  expect(damageGroup(a,[{raw:5,type:'fire'},{raw:5,type:'cold'}],c).total).toBe(10);expect(c.events.filter(e=>e.type==='saving-throw')).toHaveLength(1);
  endConcentration(a,c,'test');expect(a.effects).toEqual([{id:'other'}]);expect(b.effects).toEqual([]);
});
it('does not stack same-name AC spells and chooses an AC formula before adding separate spell bonuses',()=>{
  const a=actor();a.armor='none';a.shield=false;a.effects=[{id:'mage-armor',baseAc:13},{id:'shield',ac:5},{id:'shield',ac:5},{id:'shield-of-faith',ac:2}];
  expect(armorClass(a)).toBe(13+Math.floor((a.abilities.dex-10)/2)+7);
});
