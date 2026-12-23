import {it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {allClassProfile} from './arena2024AllClassFixtures.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {ENGINE_2024} from '../src/services/arena/rules2024/progression.js';
import {cast2024} from '../src/services/arena/rules2024/casting.js';
import {summonCompanion2024,cleanupCompanions2024,afterTurnCompanions2024} from '../src/services/arena/rules2024/companions.js';
import {endConcentration,moveActor} from '../src/services/arena/v2/combat.js';
const actor=(id,level,overrides={})=>createActor2024(validateProfile2024(allClassProfile(id,level,overrides)),0,'balanced');
function pair(a,b){a.slot=0;b.slot=1;a.team=0;b.team=1;a.turns=b.turns=1;a.position=0;b.position=30;const events=[],c={actors:[a,b],mainInitiatives:[13,11],order:[0,1],roundOrder:[0,1],currentInitiative:13,orderIndex:0,round:1,turnId:1,activeSlot:0,events,emit:e=>events.push(e),dice:{roll:n=>n===20?10:2}};a.combatRoster=b.combatRoster=c.actors;return c;}
it('executes Wild Companion with a real one-HP familiar, separate initiative, Help and no familiar attacks',()=>{
  const p=allClassProfile('druid',2,{classOptions:{druid:{order:'magician',forms:[],familiar:'owl'}}}),before=structuredClone(p),input={engineVersion:ENGINE_2024,seed:createHash('sha256').update('owl-companion').digest('hex'),maxRounds:15,snapshots:[{profile:p,strategy:'balanced'},{profile:allClassProfile('fighter',2),strategy:'aggressive'}]};
  let checks=0;const result=simulate(input,{roll:n=>n===20?++checks===1?12:10:2}),summon=result.events.find(e=>e.type==='companion-summoned');
  expect(summon).toMatchObject({kind:'familiar',maxHp:1,ac:11});expect(result.events.some(e=>e.type==='companion-initiative')).toBe(true);expect(result.events.some(e=>e.type==='help')).toBe(true);expect(result.events.some(e=>e.type==='attack'&&e.actor===summon.companion)).toBe(false);expect(result.remainingHp).toHaveLength(2);expect(p).toEqual(before);
});
it('uses a base-level celestial steed’s actual HP/AC, separate actions and Life Bond capped by actual PC healing',()=>{
  const a=actor('paladin',5,{classOptions:{paladin:{steed:true}},spells:[{id:'cure-wounds',classId:'paladin'}]}),b=actor('fighter',5),c=pair(a,b);
  expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);const steed=c.actors.find(a=>a.companionKind==='steed');expect(steed).toMatchObject({maxHp:25,hp:25,creatureType:'celestial'});expect(steed.capabilities.armorClass()).toBe(12);expect(a.resources['faithful-steed']).toBe(0);
  a.action=1;a.hp=a.maxHp-3;steed.hp=1;c.turnId=2;cast2024(a,a.spells[0],a,c);expect(steed.hp).toBe(4);expect(c.events.find(e=>e.source==='life-bond')).toMatchObject({healed:3});
});
it('executes dragon multiattack with the casting class’s attack bonus, breath and independent HP',()=>{
  const a=actor('sorcerer',18,{classOptions:{sorcerer:{element:'fire',metamagic:[],dragonCompanion:true}}}),b=actor('fighter',18),c=pair(a,b);expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);
  const dragon=c.actors.find(a=>a.companionKind==='dragon');expect(dragon).toMatchObject({maxHp:50,hp:50,companionClass:'sorcerer'});expect(dragon.capabilities.armorClass()).toBe(19);expect(a.concentration).toBeNull();
  afterTurnCompanions2024(a,c);expect(c.events.filter(e=>e.type==='attack'&&e.actor===dragon.slot)).toHaveLength(2);expect(c.events.some(e=>e.type==='dragon-breath')).toBe(true);
});
it('binds ordinary Summon Dragon to concentration/materials and its death never ends the owner’s duel or movement',()=>{
  const a=actor('wizard',9,{spells:[{id:'summon-dragon',classId:'wizard'}],materialComponents:{'summon-dragon':1}}),b=actor('fighter',9),c=pair(a,b);cast2024(a,a.spells[0],a,c,{element:'cold'});
  const pet=c.actors.find(a=>a.companionKind==='dragon');expect(a.capabilities.resistance(a,'cold')).toBe(true);endConcentration(a,c,'test-break');expect(a.capabilities.resistance(a,'cold')).toBe(false);cleanupCompanions2024(c);expect(pet.hp).toBe(0);expect(a.hp).toBe(a.maxHp);
  a.movementRemaining=30;a.movementSpent=0;expect(moveActor(a,10,c)).toBe(true);expect(a.position).toBe(10);
});
it('includes enemy companions in Fireball and rolls its shared area damage only once',()=>{
  const a=actor('wizard',5,{spells:[{id:'fireball',classId:'wizard'}]}),b=actor('paladin',5),c=pair(a,b),steed=summonCompanion2024(b,'steed',c,{slot:2});
  cast2024(a,a.spells[0],b,c);expect(steed.hp).toBe(9);expect(c.events.filter(e=>e.type==='spell-damage-dice'&&e.spell==='fireball')).toHaveLength(1);expect(a.hp).toBe(a.maxHp);
});
it('reproduces real companion duels over multiple seeds and all strategies without mutating either input',()=>{
  const summoned=new Set();
  for(const [id,level,options]of [['druid',2,{order:'magician',forms:[],familiar:'owl'}],['paladin',5,{steed:true}],['sorcerer',18,{element:'fire',metamagic:[],dragonCompanion:true}]])for(const strategy of ['aggressive','balanced','defensive'])for(let n=0;n<4;n++){
    const profile=allClassProfile(id,level,{classOptions:{[id]:options}}),input={engineVersion:ENGINE_2024,seed:createHash('sha256').update(`${id}-${strategy}-${n}`).digest('hex'),maxRounds:20,snapshots:[{profile,strategy},{profile:allClassProfile('fighter',level),strategy:'balanced'}]},before=structuredClone(input),result=simulate(input);
    expect(result).toEqual(simulate(input));expect(input).toEqual(before);expect(result.remainingHp).toHaveLength(2);expect(result.remainingHp.every(Number.isFinite)).toBe(true);if(result.events.some(e=>e.type==='companion-summoned'))summoned.add(`${id}:${strategy}`);
    const sequences=result.events.map(e=>e.sequence);expect(sequences).toEqual(Array.from({length:sequences.length},(_,n)=>n));
  }
  expect(summoned.size).toBe(9);
});
