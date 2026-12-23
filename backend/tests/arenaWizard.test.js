import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {validateProfile} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {castSpell} from '../src/services/arena/v2/spells.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
const actor=(level=1,slot=0)=>createActor(buildNpcTemplate('wizard-evoker',level).profile,slot,'aggressive');
const target=level=>createActor(buildNpcTemplate('fighter-bulwark',level).profile,1,'balanced');
const ctx=(actors,values)=>{const events=[];return {actors,events,turnId:1,emit:e=>events.push(e),dice:{roll(sides){const n=values.shift();if(!n||n>sides)throw Error(`Missing d${sides}: ${n}`);return n;}}};};
const next=(a,c)=>{a.action=1;a.bonus=1;a.reaction=1;a.turns++;c.turnId++;};
it('validates Wizard prepared spells, cantrip limits, class list and subclass progression',()=>{
  const p=buildNpcTemplate('wizard-evoker',1).profile;
  expect(()=>validateProfile({...p,spells:['cure-wounds']})).toThrow('lista');
  expect(()=>validateProfile({...p,spells:['fireball']})).toThrow('progressão');
  expect(()=>validateProfile({...p,subclass:'evocation'})).toThrow('Subclasse');
  expect(()=>validateProfile({...p,spells:['fire-bolt','ray-of-frost','chill-touch','acid-splash']})).toThrow('Quantidade');
});
it('Potent Cantrip halves damage on successful saves; Empowered Evocation adds Intelligence to one damage roll',()=>{
  const a=actor(10),b=target(10);a.spellcasting.known=['acid-splash','magic-missile'];b.resources.indomitable=0;
  let c=ctx([a,b],[20,2,2]);expect(castSpell(a,'acid-splash',b,c).damage).toBe(2);
  next(a,c);c.dice={roll:()=>1};expect(castSpell(a,'magic-missile',b,c,{level:1}).damage).toBe(21);
});
it('Spell Mastery allows the selected first/second-level spells at base level without spending slots',()=>{
  const a=actor(18),b=target(18),c=ctx([a,b],[]),before=a.spellcasting.slots[2];
  expect(a.choices.spellMastery).toEqual(['shield','misty-step']);castSpell(a,'misty-step',a,c);expect(a.spellcasting.slots[2]).toBe(before);
  next(a,c);castSpell(a,'misty-step',a,c);expect(a.spellcasting.slots[2]).toBe(before);
  const p=buildNpcTemplate('wizard-evoker',18).profile;expect(()=>validateProfile({...p,choices:{spellMastery:['fireball','shield']}})).toThrow('spellMastery');
});
it('Signature Spells grant one real free cast per spell and then require a slot',()=>{
  const a=actor(20),b=target(20);a.strategy='defensive';b.resources.indomitable=0;const c=ctx([a,b],[20]);c.dice={roll:sides=>sides};
  const initial=a.spellcasting.slots[3];castSpell(a,'fireball',b,c,{level:3});expect(a.spellcasting.slots[3]).toBe(initial);expect(a.spellcasting.free.fireball.uses).toBe(0);
  next(a,c);b.hp=b.maxHp;castSpell(a,'fireball',b,c,{level:3});expect(a.spellcasting.slots[3]).toBe(initial-1);
});
it('Overchannel maximizes only eligible spell dice and its repeated backlash ignores resistance and immunity',()=>{
  const a=actor(14),b=target(14),c=ctx([a,b],[4,6]);a.hp=100;a.spellcasting.known=['magic-missile'];a.resistances=['necrotic'];a.immunities=['necrotic'];
  expect(castSpell(a,'magic-missile',b,c,{level:1}).damage).toBe(30);expect(a.hp).toBe(100);expect(a.resources['overchannel-uses']).toBe(1);
  next(a,c);expect(castSpell(a,'magic-missile',b,c,{level:1}).damage).toBe(30);expect(a.hp).toBe(90);expect(a.resources['overchannel-uses']).toBe(2);
});
it('does not spend Overchannel for a spell attack that never hits',()=>{
  const a=actor(14),b=target(14),c=ctx([a,b],[1]);a.spellcasting.known=['inflict-wounds'];a.position=25;
  expect(castSpell(a,'inflict-wounds',b,c,{level:1}).damage).toBe(0);expect(a.resources['overchannel-uses']).toBe(0);
});
it('Sculpt Spells protects only selected visible other creatures and never the caster',()=>{
  const a=actor(5),b=target(5),c=ctx([a,b],[]);a.spellcasting.known=['fireball'];
  expect(castSpell(a,'fireball',b,c,{sculptTargets:[1]}).damage).toBe(0);next(a,c);expect(()=>castSpell(a,'fireball',b,c,{sculptTargets:[0]})).toThrow('próprio');
});
it('runs every Wizard level against both player-equivalent Fighters and Wizards with deterministic full logs',()=>{
  for(let level=1;level<=20;level++)for(const model of ['fighter-bulwark','wizard-guardian']){
    const snapshots=[{profile:buildNpcTemplate('wizard-evoker',level).profile,strategy:'aggressive'},{profile:buildNpcTemplate(model,level).profile,strategy:'defensive'}];
    const input={snapshots,seed:level.toString(16).padStart(64,'0')},before=JSON.stringify(input);expect(simulateV2(input)).toEqual(simulateV2(input));expect(JSON.stringify(input)).toBe(before);
  }
});
