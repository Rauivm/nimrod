import {it,expect} from 'vitest';
import {allClassProfile} from './arena2024AllClassFixtures.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {weaponAttack,damageGroup,save,abilityCheck,has,moveActor} from '../src/services/arena/v2/combat.js';
import {layOnHands2024,bardicInspiration2024} from '../src/services/arena/rules2024/classes/divine.js';
import {wildShape2024} from '../src/services/arena/rules2024/classes/druid.js';
import {flexibleCasting2024} from '../src/services/arena/rules2024/classes/arcane.js';
import {rest2024,recoverSlots2024,wildResurgence2024} from '../src/services/arena/rules2024/rest.js';
import {spendBudget} from '../src/services/arena/v2/actions.js';
const actor=(id,level=3,overrides={})=>createActor2024(validateProfile2024(allClassProfile(id,level,overrides)),0,'aggressive');
const pair=(a,b,roll=n=>n===20?19:2)=>{a.slot=0;b.slot=1;a.position=0;b.position=5;a.turns=b.turns=1;a.resources['heroic-inspiration']=b.resources['heroic-inspiration']=0;const events=[];return {actors:[a,b],round:1,turnId:1,activeSlot:0,events,emit:e=>events.push(e),dice:{roll}};};
it('applies 2024 Frenzy once per turn with STR thrown attacks, physical Rage resistance and no exhaustion',()=>{
  const a=actor('barbarian'),b=actor('fighter'),c=pair(a,b);a.capabilities.beforeAction({actor:a,target:b,...c});
  const start=a.hp;damageGroup(a,[{raw:7,type:'slashing'}],c,{source:1});expect(a.hp).toBe(start-3);
  weaponAttack(a,b,c);weaponAttack(a,b,c);expect(c.events.filter(e=>e.type==='frenzy')).toHaveLength(1);expect(c.events.find(e=>e.type==='frenzy').rolls).toHaveLength(2);expect(a.exhaustion).toBe(0);
});
it('uses Barbarian level for Relentless Rage healing and escalating DC, with Primal Knowledge STR checks',()=>{
  const a=actor('barbarian',11),b=actor('fighter',11),c=pair(a,b,n=>n===20?19:1);a.rage={started:1};a.hp=1;
  damageGroup(a,[{raw:4,type:'fire'}],c,{source:1});expect(a.hp).toBe(22);expect(a.relentlessDc).toBe(15);
  a.skills.prc=1;abilityCheck(a,'wis',10,c,{skill:'prc'});expect(c.events.find(e=>e.type==='ability-check')).toMatchObject({ability:'str'});
});
it('uses class-level Sneak Attack and dice costs, and never spends Stroke of Luck on initiative',()=>{
  const a=actor('rogue',5,{classOptions:{rogue:{cunning:['trip']}}}),b=actor('fighter',5),c=pair(a,b);a.capabilities.beforeAction({actor:a,target:b,...c});weaponAttack(a,b,c);
  expect(c.events.find(e=>e.type==='sneak-attack')).toMatchObject({count:2});
  const legendary=actor('rogue',20);expect(legendary.capabilities.afterD20({actor:legendary,kind:'initiative',rolled:{rolls:[1],natural:1},...c})).toBeUndefined();expect(legendary.resources['stroke-of-luck']).toBe(1);
});
it('uses 2024 Monk flurry count, level-based deflection, all-save training and Fleet Step without a second bonus action',()=>{
  const a=actor('monk',14),b=actor('fighter',14),c=pair(a,b);a.capabilities.bonusAction({actor:a,target:b,attacked:false,...c});
  expect(c.events.filter(e=>e.type==='attack'&&e.tag==='flurry')).toHaveLength(3);expect(a.bonus).toBe(0);expect(a.capabilities.saves).toHaveLength(6);expect(c.events.filter(e=>e.type==='fleet-step')).toHaveLength(1);
  const deflector=actor('monk',3),enemy=actor('fighter',3),other=pair(deflector,enemy,n=>n===20?1:2),hp=deflector.hp;
  damageGroup(deflector,[{raw:6,type:'slashing'}],other,{source:1,attack:true});expect(deflector.hp).toBe(hp);expect(deflector.reaction).toBe(0);expect(other.events.some(e=>e.type==='deflect-attacks')).toBe(true);
});
it('retains PC body HP/type in Wild Shape and grants temporary HP rather than a second beast HP pool',()=>{
  const a=actor('druid',2,{classOptions:{druid:{order:'magician',forms:['wolf']}}}),b=actor('fighter',2),c=pair(a,b),bodyHp=a.hp,bodyMax=a.maxHp;
  expect(wildShape2024(a,'wolf',c)).toBe(true);expect(a.hp).toBe(bodyHp);expect(a.maxHp).toBe(bodyMax);expect(a.temporaryHp).toBe(2);expect(a.creatureType).not.toBe('beast');
  damageGroup(a,[{raw:5,type:'fire'}],c,{source:1});expect(a.hp).toBe(bodyHp-3);expect(a.form.id).toBe('wolf');
});
it('pays Lay on Hands from Paladin level and a bonus action, preserves the action and removes poison for five pool points',()=>{
  const a=actor('paladin',3),b=actor('fighter',3),c=pair(a,b);a.hp=1;
  expect(layOnHands2024(a,a,c,{amount:7})).toBe(true);expect(a.hp).toBe(8);expect(a.resources['lay-on-hands']).toBe(8);expect(a.action).toBe(1);expect(a.bonus).toBe(0);
  a.bonus=1;a.conditions.push('poisoned');expect(layOnHands2024(a,a,{...c,turnId:2},{condition:'poisoned'})).toBe(true);expect(has(a,'poisoned')).toBe(false);expect(a.resources['lay-on-hands']).toBe(3);
});
it('does not grant 2014 Jack of All Trades initiative and uses 2024 skill checks and one-hour inspiration',()=>{
  const a=actor('bard',5),b=actor('fighter',5),c=pair(a,b);expect(a.capabilities.initiative).toBe(0);a.skills.ath=0;abilityCheck(a,'str',20,c,{skill:'ath'});
  expect(c.events.find(e=>e.type==='ability-check').bonus).toBe(4);expect(bardicInspiration2024(a,b,c)).toBe(true);expect(b.effects.find(e=>e.id==='bardic-inspiration')).toMatchObject({inspirationDie:8,expires:601});expect(bardicInspiration2024(a,a,c)).toBe(false);
});
it('converts Sorcery slots without spending a casting slot budget, but creation needs a bonus action and level threshold',()=>{
  const a=actor('sorcerer',3),b=actor('fighter',3),c=pair(a,b);a.resources['sorcery-points']=0;
  expect(flexibleCasting2024(a,c,{consumeSlot:1})).toBe(true);expect(a.action).toBe(1);expect(a.bonus).toBe(1);expect(a.slotSpentTurn).toBeUndefined();
  a.resources['sorcery-points']=3;expect(flexibleCasting2024(a,c,{createSlot:2})).toBe(true);expect(a.bonus).toBe(0);expect(a.resources['sorcery-points']).toBe(0);expect(flexibleCasting2024(a,c,{createSlot:3})).toBe(false);
});
it('recovers bounded Wizard/Pact resources separately and cannot create free high slots through recovery',()=>{
  const a=actor('wizard',5);a.spellcasting.slots[1]=0;recoverSlots2024(a,'wizard',[1,1,1]);expect(a.spellcasting.slots[1]).toBe(3);expect(()=>recoverSlots2024(a,'wizard',[1])).toThrow();
  const warlock=actor('warlock',5);warlock.spellcasting.pact.uses=0;rest2024(warlock,'short');expect(warlock.spellcasting.pact.uses).toBe(2);expect(warlock.spellcasting.slots.slice(1).every(v=>v===0)).toBe(true);
  const druid=actor('druid',5);druid.resources['wild-shape']=0;expect(wildResurgence2024(druid,{turnId:1},{slot:1})).toBe(true);expect(wildResurgence2024(druid,{turnId:1},{slot:1})).toBe(false);
});
