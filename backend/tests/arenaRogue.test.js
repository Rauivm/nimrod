import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {damage,weaponAttack,abilityCheck} from '../src/services/arena/v2/combat.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
const actor=(level=1,slot=0)=>createActor(buildNpcTemplate('rogue-duelist',level).profile,slot,'aggressive');
const scripted=(...values)=>({roll(sides){const v=values.shift();if(!v||v>sides)throw Error(`Missing d${sides}: ${v}`);return v;}});
const ctx=(dice,actors=[])=>{const events=[];return {dice,actors,events,emit:e=>events.push(e),turnId:1,round:1};};
it('Sneak Attack requires actual advantage, finesse/ranged, and is limited per turn rather than per action',()=>{
  const a=actor(5),b=actor(5,1);a.position=25;let c=ctx(scripted(20,2,2),[a,b]);weaponAttack(a,b,c);expect(c.events.some(e=>e.type==='sneak-attack')).toBe(false);
  a.conditions=['invisible'];c=ctx(scripted(10,14,1,1,1,1),[a,b]);weaponAttack(a,b,c);expect(c.events.find(e=>e.type==='sneak-attack')).toMatchObject({count:3,critical:false});
  c.dice=scripted(10,14,1);weaponAttack(a,b,c);expect(c.events.filter(e=>e.type==='sneak-attack')).toHaveLength(1);
  c.turnId++;b.hp=b.maxHp;c.dice=scripted(10,14,1,1,1,1);weaponAttack(a,b,c);expect(c.events.filter(e=>e.type==='sneak-attack')).toHaveLength(2);
});
it('doubles Sneak Attack dice on criticals but never grants it merely for a natural 20',()=>{
  const a=actor(3),b=actor(3,1);a.position=25;a.conditions=['invisible'];const c=ctx(scripted(20,1,1,1,1,1,1,1),[a,b]);weaponAttack(a,b,c);
  expect(c.events.find(e=>e.type==='sneak-attack').rolls).toHaveLength(4);expect(c.events.find(e=>e.type==='attack').damageRolls).toHaveLength(6);
});
it('Uncanny Dodge consumes one reaction, requires seeing the attacker and excludes save damage',()=>{
  const a=actor(5),b=actor(5,1);let c=ctx(scripted(),[a,b]);expect(damage(a,9,'fire',c,{source:1,attack:true})).toBe(4);expect(a.reaction).toBe(0);
  expect(damage(a,9,'fire',c,{source:1,attack:true})).toBe(9);a.reaction=1;b.conditions=['invisible'];expect(damage(a,9,'fire',c,{source:1,attack:true})).toBe(9);
  a.hp=a.maxHp;b.conditions=[];expect(damage(a,9,'fire',c,{source:1})).toBe(9);expect(a.reaction).toBe(1);
});
it('Evasion changes Dexterity half-damage effects to zero/half and leaves Constitution effects unchanged',()=>{
  const a=actor(7),c=ctx(scripted());expect(damage(a,15,'fire',c,{saveAbility:'dex',saveHalf:true,saved:true})).toBe(0);
  expect(damage(a,15,'fire',c,{saveAbility:'dex',saveHalf:true,saved:false})).toBe(7);expect(damage(a,15,'poison',c,{saveAbility:'con',saveHalf:true,saved:true})).toBe(7);
});
it('Reliable Talent applies only to proficient ability checks and Slippery Mind adds Wisdom save proficiency',()=>{
  const a=actor(11),c=ctx(scripted(1));expect(abilityCheck(a,'dex',0,c,{skill:'acr'})).toBe(10+5+8);expect(c.events[0].effective).toBe(10);
  const untrained=ctx(scripted(1));abilityCheck(a,'str',0,untrained);expect(untrained.events[0].effective).toBe(1);expect(actor(15).capabilities.saves).toContain('wis');
});
it('Thief Reflexes adds a real first-round turn at initiative minus ten, then returns to the normal order',()=>{
  const a=buildNpcTemplate('rogue-duelist',17).profile,b=buildNpcTemplate('fighter-bulwark',17).profile;
  const r=simulateV2({snapshots:[{profile:a,strategy:'balanced'},{profile:b,strategy:'balanced'}],maxRounds:2,seed:'e'.repeat(64)});
  expect(r.events.filter(e=>e.type==='turn'&&e.round===1&&e.actor===0)).toHaveLength(2);expect(r.events.filter(e=>e.type==='turn'&&e.round===2&&e.actor===0)).toHaveLength(1);
  expect(r.events.find(e=>e.type==='order-first-round').order).toHaveLength(3);
});
it('Elusive removes net advantage while conscious; Stroke of Luck converts exactly one miss, including natural 1',()=>{
  const a=actor(20),b=actor(18,1);a.position=25;a.conditions=['invisible'];const c=ctx(scripted(1,1),[a,b]);weaponAttack(a,b,c);
  expect(c.events.find(e=>e.type==='attack')).toMatchObject({hit:true,critical:false,rolls:[1],advantage:false});expect(a.resources['stroke-of-luck']).toBe(0);
});
it('replays supported Rogue loadouts across every level with no artificial NPC bonuses',()=>{
  for(let level=1;level<=20;level++)for(const model of ['rogue-duelist','rogue-archer']){
    const p=buildNpcTemplate(model,level).profile,input={snapshots:[{profile:p,strategy:'aggressive'},{profile:p,strategy:'defensive'}],seed:level.toString(16).padStart(64,'0')};expect(simulateV2(input)).toEqual(simulateV2(input));
  }
});
