import {it,expect} from 'vitest';
import {validateProfile,armorClass,proficiency} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
import {damage,weaponAttack,has,save,speed} from '../src/services/arena/v2/combat.js';
import {endRage} from '../src/services/arena/v2/classes/barbarian.js';
const profile=(level=1,patch={})=>validateProfile({format:2,rules:'SRD-5.1-2014',class:'barbarian',subclass:level>=3?'berserker':null,level,name:'Berserker',abilities:{str:16,dex:14,con:14,int:10,wis:10,cha:12},
  maxHp:14+(level-1)*9,armor:'none',weapon:'greataxe',offhand:null,shield:false,twoHanded:true,styles:[],magic:{},conditions:[],resistances:[],immunities:[],vulnerabilities:[],unsupported:[],speed:30,ammunition:0,...patch});
const actor=(level=1,patch={},slot=0)=>createActor(profile(level,patch),slot,'aggressive');
const scripted=(...values)=>({roll(sides){const v=values.shift();if(!v||v>sides)throw Error(`Missing d${sides} ${v}`);return v;}});
const ctx=(dice,actors=[])=>{const events=[];return {dice,actors,events,emit:e=>events.push(e),turnId:1,round:1};};
it('gives Barbarian legal HP, unarmored defense, speed, rage uses, extra attack and feral initiative at every level',()=>{
  for(let l=1;l<=20;l++){const a=actor(l);expect(armorClass(a)).toBe(14);expect(a.capabilities.attacks).toBe(l>=5?2:1);expect(speed(a)).toBe(l>=5?40:30);expect(a.capabilities.initiativeAdvantage).toBe(l>=7);expect(a.resources.rage).toBe(l===20?null:l>=17?6:l>=12?5:l>=6?4:l>=3?3:2);}
  expect(()=>profile(1,{armor:'plate'})).toThrow('pesada');expect(()=>profile(19,{abilities:{str:24,dex:14,con:14,int:10,wis:10,cha:12}})).toThrow();
  expect(profile(20,{abilities:{str:24,dex:14,con:24,int:10,wis:10,cha:12}}).abilities.str).toBe(24);
});
it('Rage uses the bonus action, grants physical resistance and Strength-only melee damage, then expires without hostile attacks/damage',()=>{
  const a=actor(1),b=actor(1,{},1),c=ctx(scripted(14,6),[a,b]);a.turns=1;a.position=25;
  a.capabilities.beforeAction({actor:a,target:b,...c});expect(a.bonus).toBe(0);expect(a.resources.rage).toBe(1);
  expect(damage(a,9,'slashing',c)).toBe(4);expect(a.hp).toBe(10);
  weaponAttack(a,b,c);expect(c.events.find(e=>e.type==='attack')).toMatchObject({rawDamage:11});
  a.capabilities.turnEnd[0]({actor:a,target:b,...c});expect(a.rage).not.toBeNull();
  a.turns++;a.capabilities.turnEnd[0]({actor:a,target:b,...c});expect(a.rage).toBeNull();
});
it('Reckless grants advantage only to Strength melee attacks and gives enemies advantage until next turn',()=>{
  const a=actor(2),b=actor(2,{},1),c=ctx(scripted(1,18,5),[a,b]);a.turns=1;a.position=25;a.capabilities.beforeAction({actor:a,target:b,...c});
  weaponAttack(a,b,c);expect(c.events.find(e=>e.type==='attack').rolls).toEqual([1,18]);expect(a.reckless).toBe(true);
  a.capabilities.turnStart[0]({actor:a});expect(a.reckless).toBe(false);
});
it('Frenzy starts its bonus attack on subsequent turns and imposes actual exhaustion when rage ends',()=>{
  const a=actor(3),b=actor(3,{},1),c=ctx(scripted(1),[a,b]);a.turns=1;a.position=25;a.capabilities.beforeAction({actor:a,target:b,...c});
  a.bonus=1;a.capabilities.bonusAction({actor:a,target:b,...c});expect(c.events.some(e=>e.type==='attack')).toBe(false);
  a.turns=2;a.reckless=false;a.capabilities.bonusAction({actor:a,target:b,...c});expect(a.bonus).toBe(0);expect(c.events.some(e=>e.type==='frenzy-attack')).toBe(true);
  endRage(a,c.emit,'test');expect(a.exhaustion).toBe(1);a.rage={frenzy:true};endRage(a,c.emit,'test');expect(speed(a)).toBe(15);
});
it('Mindless Rage suspends fear and restores it after rage while Danger Sense grants only valid Dexterity advantage',()=>{
  const a=actor(6,{conditions:['frightened']}),b=actor(6,{},1),c=ctx(scripted(2,18));a.turns=1;a.capabilities.beforeAction({actor:a,target:b,...c});
  expect(has(a,'frightened')).toBe(false);expect(save(a,'dex',15,c)).toBe(true);endRage(a,c.emit,'test');expect(has(a,'frightened')).toBe(true);
  a.conditions=['blinded'];expect(a.capabilities.saveAdvantage(a,'dex','effect')).toBe(false);
});
it('Brutal Critical adds one weapon die at 9, two at 13 and three at 17 without doubling these dice',()=>{
  for(const [l,extra] of [[8,0],[9,1],[13,2],[17,3]]){const a=actor(l),b=actor(l,{},1);a.position=25;const c=ctx(scripted(20,...Array(2+extra).fill(1)));weaponAttack(a,b,c);expect(c.events.find(e=>e.type==='attack').damageRolls).toHaveLength(2+extra);}
});
it('Relentless Rage raises its save DC by five each attempt and cannot prevent instant death damage',()=>{
  const a=actor(11),b=actor(11,{},1);a.rage={frenzy:false};a.hp=1;
  const c=ctx(scripted(10,10),[a,b]);damage(a,20,'fire',c);expect(a.hp).toBe(1);expect(a.relentlessDc).toBe(15);
  damage(a,20,'fire',c);expect(a.hp).toBe(1);expect(a.relentlessDc).toBe(20);
  damage(a,1000,'fire',ctx(scripted(),[a,b]));expect(a.hp).toBe(0);
});
it('Retaliation spends a reaction only after actual damage from a conscious enemy within five feet',()=>{
  const a=actor(14),b=actor(14,{},1);a.position=25;const c=ctx(scripted(1),[a,b]);damage(a,1,'fire',c,{source:1});
  expect(a.reaction).toBe(0);expect(c.events.some(e=>e.type==='retaliation')).toBe(true);damage(a,1,'fire',ctx(scripted(),[a,b]),{source:1});
});
it('replays same-level Berserkers across 1–20 and strategies, preserving player/NPC parity',()=>{
  for(let level=1;level<=20;level++)for(const strategy of ['aggressive','balanced','defensive']){const p=profile(level),input={snapshots:[{profile:p,strategy},{profile:p,strategy:'balanced'}],seed:level.toString(16).padStart(64,'0')};expect(simulateV2(input)).toEqual(simulateV2(input));}
});
