import {it,expect} from 'vitest';
import {allClassProfile} from './arena2024AllClassFixtures.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {cast2024,payment2024} from '../src/services/arena/rules2024/casting.js';
import {naturesSanctuary2024,wildShape2024} from '../src/services/arena/rules2024/classes/druid.js';
import {addEffect} from '../src/services/arena/v2/effects.js';
import {has,damageGroup,weaponAttack} from '../src/services/arena/v2/combat.js';
import {rest2024,wildResurgence2024} from '../src/services/arena/rules2024/rest.js';
import {weaponAttack as modernAttack,damageGroup as modernDamage} from '../src/services/arena/rules2024/combat.js';
const actor=(id,level,overrides={})=>createActor2024(validateProfile2024(allClassProfile(id,level,overrides)),0,'balanced');
function pair(a,b,roll=2){a.slot=0;a.team=0;b.slot=1;b.team=1;a.turns=b.turns=1;a.position=0;b.position=5;const events=[],c={actors:[a,b],turnId:1,round:1,activeSlot:0,events,emit:e=>events.push(e),dice:{roll:n=>Math.min(n,roll)}};for(const p of c.actors){p.combatRoster=c.actors;p.resources['heroic-inspiration']=0;}return c;}
it('Holy Nimbus damages only chosen enemies, not an allied companion',()=>{
  const a=actor('paladin',20),b=actor('fighter',20),c=pair(a,b),ally=actor('fighter',1);ally.slot=2;ally.team=0;ally.position=5;c.actors.push(ally);a.effects.push({id:'holy-nimbus'});
  const allyHp=ally.hp,enemyHp=b.hp;a.capabilities.onOtherTurnStart({actor:a,target:ally,...c});a.capabilities.onOtherTurnStart({actor:a,target:b,...c});expect(ally.hp).toBe(allyHp);expect(b.hp).toBe(enemyHp-9);
});
it('Nature’s Sanctuary grants ground-based half cover and the selected land resistance only inside its live zone',()=>{
  const a=actor('druid',14),b=actor('fighter',14),c=pair(a,b);expect(naturesSanctuary2024(a,0,c)).toBe(true);expect(a.resources['wild-shape']).toBe(2);expect(a.capabilities.coverBonus(a)).toBe(2);expect(a.capabilities.saveBonus(a,'dex')).toBe(2);
  a.position=8;expect(a.capabilities.coverBonus(a)).toBe(0);a.bonus=1;expect(naturesSanctuary2024(a,8,c,{move:true})).toBe(true);expect(a.capabilities.coverBonus(a)).toBe(2);a.elevation=16;expect(a.capabilities.coverBonus(a)).toBe(0);a.elevation=0;
  a.conditions.push('incapacitated');expect(a.capabilities.coverBonus(a)).toBe(0);
});
it('ends Turn Undead immediately when its cleric becomes incapacitated or reaches zero HP',()=>{
  for(const mode of ['condition','damage']){
    const a=actor('cleric',2),b=actor('fighter',2),c=pair(a,b,1);b.creatureType='undead';expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);expect(has(b,'incapacitated')).toBe(true);
    if(mode==='condition')addEffect(a,{id:'test-stun',condition:'stunned',source:b.slot},c);else damageGroup(a,[{raw:1000,type:'force'}],c,{source:1});expect(b.effects.some(e=>e.turnedBy===a.slot)).toBe(false);
  }
});
it('grants improved Potent Spellcasting temporary HP only after the cleric cantrip actually causes damage',()=>{
  const a=actor('cleric',14,{classOptions:{cleric:{order:'thaumaturge',strikes:'potent-spellcasting'}}}),b=actor('fighter',14),c=pair(a,b,20);
  cast2024(a,a.spells[0],b,c);expect(a.temporaryHp).toBe(0);a.action=1;c.turnId++;b.resources.indomitable=0;c.dice.roll=n=>Math.min(n,1);cast2024(a,a.spells[0],b,c);expect(a.temporaryHp).toBe(6);
});
it('does not Overchannel a free Mastery spell; paid casts maximize and repeated use causes irreducible damage',()=>{
  const a=actor('wizard',18,{spells:[{id:'burning-hands',classId:'wizard'},{id:'scorching-ray',classId:'wizard'}],classOptions:{wizard:{mastery:['burning-hands','scorching-ray'],overchannel:true}}}),b=actor('fighter',18),c=pair(a,b);
  cast2024(a,a.spells[0],b,c);expect(c.events.find(e=>e.type==='spell-damage-dice').rolls).toEqual([2,2,2]);expect(a.overchannels).toBeUndefined();
  a.action=1;c.turnId++;cast2024(a,a.spells[0],b,c,{slot:1});expect(c.events.filter(e=>e.type==='spell-damage-dice').at(-1).rolls).toEqual([6,6,6]);expect(a.overchannels).toBe(1);
  const hp=a.hp;a.action=1;c.turnId++;cast2024(a,a.spells[0],b,c,{slot:1});expect(a.hp).toBe(hp-4);expect(a.overchannels).toBe(2);
});
it('negates Power Word Kill with Death Ward without changing HP, then resolves instant death exactly once',()=>{
  const a=actor('warlock',17,{spells:[{id:'power-word-kill',classId:'warlock',arcanum:true}]}),b=actor('fighter',1),c=pair(a,b),hp=b.hp;b.effects.push({id:'death-ward',deathWard:true});
  cast2024(a,a.spells[0],b,c);expect(b.hp).toBe(hp);expect(b.effects).toEqual([]);a.action=1;a.spellcasting.arcanum[9]=1;c.turnId++;cast2024(a,a.spells[0],b,c);expect(b.hp).toBe(0);expect(c.events.filter(e=>e.type==='instant-death')).toHaveLength(1);expect(a.temporaryHp).toBe(20);
});
it('does not cast Blight on constructs/undead and maximizes the spell’s damage against plants',()=>{
  for(const type of ['undead','construct','plant']){
    const a=actor('druid',7,{spells:[{id:'blight',classId:'druid'}]}),b=actor('fighter',7),c=pair(a,b);b.creatureType=type;const hp=b.hp;cast2024(a,a.spells[0],b,c);
    if(type==='plant')expect(c.events.find(e=>e.type==='spell-damage-dice').rolls).toEqual(Array(8).fill(8));else expect(b.hp).toBe(hp);
  }
});
it('Land Natural Recovery has a separate free prepared Circle spell use and does not spend the turn’s slot budget',()=>{
  const a=actor('druid',6,{spells:[{id:'burning-hands',classId:'druid'},{id:'fireball',classId:'druid'}]}),b=actor('fighter',6),c=pair(a,b),slots=[...a.spellcasting.slots];
  expect(payment2024(a,a.spells[0],c)).toMatchObject({kind:'natural-recovery-spell'});cast2024(a,a.spells[0],b,c);expect(a.spellcasting.slots).toEqual(slots);expect(a.resources['natural-recovery-spell']).toBe(0);expect(a.resources['natural-recovery']).toBe(1);expect(a.slotSpentTurn).toBeUndefined();expect(payment2024(a,a.spells[1],c).kind).toBe('slot');
});
it('does not consume Sorcerous Restoration at full points and creates only the exact even Archdruid slot requested',()=>{
  const sorcerer=actor('sorcerer',5);rest2024(sorcerer,'short');expect(sorcerer.resources['sorcerous-restoration']).toBe(1);sorcerer.resources['sorcery-points']=0;rest2024(sorcerer,'short');expect(sorcerer.resources['sorcery-points']).toBe(2);expect(sorcerer.resources['sorcerous-restoration']).toBe(0);
  const druid=actor('druid',20),before=[...druid.spellcasting.slots];expect(wildResurgence2024(druid,{turnId:1},{createSlot:3})).toBe(false);expect(druid.spellcasting.slots).toEqual(before);expect(wildResurgence2024(druid,{turnId:1},{createSlot:4})).toBe(true);expect(druid.spellcasting.slots[4]).toBe(before[4]+1);expect(druid.resources['wild-shape']).toBe(2);
});
it('uses the beast’s actual attack, not an Unarmed Strike or PC attack proficiency, including on a reaction',()=>{
  const a=actor('druid',8,{classOptions:{druid:{order:'magician',land:'arid',fury:'primal-strike',forms:['brown-bear']}}}),b=actor('fighter',8),c=pair(a,b,19);expect(wildShape2024(a,'brown-bear',c)).toBe(true);
  c.activeSlot=1;weaponAttack(a,b,c,{reaction:true});const attack=c.events.find(e=>e.type==='attack');expect(attack).toMatchObject({weapon:'beast:bite',bonus:5,damageModifier:3});expect(attack.damageRolls[0].sides).toBe(8);expect(c.events.some(e=>e.type==='martial-arts')).toBe(false);
  addEffect(a,{id:'test-stun',condition:'stunned',source:b.slot},c);expect(a.form).toBeNull();expect(a.weapon).toBe('dagger');
});
it('Beast Spells never bypasses costly or consumed materials, even with those materials in the original inventory',()=>{
  const a=actor('druid',18,{classOptions:{druid:{order:'magician',land:'arid',fury:'primal-strike',forms:['wolf']}},materialComponents:{'find-familiar':1}}),b=actor('fighter',18),c=pair(a,b);wildShape2024(a,'wolf',c);const before=[...a.spellcasting.slots];
  expect(()=>cast2024(a,{id:'find-familiar',classId:'druid'},a,c,{feature:true,activation:'action'})).toThrow('indisponíveis');expect(a.spellcasting.slots).toEqual(before);expect(a.action).toBe(1);
});
it('keeps nested saving-throw damage separate from the hit that triggered Hurl Through Hell',()=>{
  const a=actor('warlock',14),b=actor('monk',14),c=pair(a,b,1);b.resources.focus=0;const hp=b.hp;
  a.capabilities.afterSuccessfulAttack({actor:a,target:b,attack:{weapon:'dagger',ranged:false},hit:true,...c});expect(b.hp).toBe(hp-8);expect(b.reaction).toBe(1);expect(c.events.some(e=>e.type==='deflect-attacks')).toBe(false);expect(b.absent).toBeTruthy();
});
it('does not let previous hook descriptors replace a nested actor, target, hit or damage kind',()=>{
  const a=actor('fighter',3),b=actor('monk',3),c=pair(a,b,1),hp=b.hp;
  modernDamage(b,[{raw:5,type:'fire'}],{...c,actor:a,target:a,attack:{weapon:'longsword'},ranged:true,amount:99},{source:a.slot});expect(b.hp).toBe(hp-5);expect(b.reaction).toBe(1);
  modernAttack(a,b,{...c,actor:b,target:a,hit:true,critical:true,attack:true});expect(c.events.find(e=>e.type==='attack')).toMatchObject({actor:0,target:1,hit:false,critical:false});
});
it('can Quicken an action cantrip after a cantrip action, but never after a levelled spell in that turn',()=>{
  const a=actor('sorcerer',3,{spells:[{id:'fire-bolt',classId:'sorcerer'},{id:'magic-missile',classId:'sorcerer'}]}),b=actor('fighter',3),c=pair(a,b,19);
  cast2024(a,a.spells[0],b,c);expect(a.action).toBe(0);expect(a.capabilities.bonusAction({actor:a,target:b,...c})).toBe(true);expect(a.resources['sorcery-points']).toBe(1);expect(a.bonus).toBe(0);expect(c.events.filter(e=>e.type==='spell-cast').at(-1)).toMatchObject({activation:'bonus'});
  a.action=1;a.bonus=1;a.resources['sorcery-points']=3;c.turnId++;cast2024(a,a.spells[1],b,c);expect(a.capabilities.bonusAction({actor:a,target:b,...c})).toBe(false);expect(a.resources['sorcery-points']).toBe(3);
});
