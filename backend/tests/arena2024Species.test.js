import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {adapt2024} from '../src/services/arena/rules2024/characterAdapter.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {verifyDeterministicProfile} from '../src/services/arena/characterVerification.js';
import {speciesSupported2024} from '../src/services/arena/rules2024/species.js';
import {canFly,moveActor,speed,weaponAttack} from '../src/services/arena/v2/combat.js';
import {addEffect} from '../src/services/arena/v2/effects.js';
const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
const projection=()=>{const c=structuredClone(corpus[37]);return {c,p:adapt2024(c,{weaponItemId:c.arena_source.items.find(i=>i.system.identifier==='quarterstaff')._id,twoHanded:true})};};
it('preserves the actual MPMM/2014 species with the 2024 class, AC15, HP17, Lucky and flight equal to walk speed',()=>{
  const {c,p}=projection(),before=structuredClone(c),a=createActor2024(p,0,'balanced');expect(p.maxHp).toBe(17);expect(p.sourceAc).toBe(15);expect(p.masteries).toEqual([]);
  expect(p.species.rules).toBe('2014');expect(p.classes[0].rules).toBe('2024');expect(a.resources.luck).toBe(2);expect(a.resources['heroic-inspiration']).toBe(0);
  expect(a.capabilities.flySpeed(a)).toBe(40);expect(speed(a)).toBe(40);expect(verifyDeterministicProfile(p).deterministic).toBe(true);expect(c).toEqual(before);
  expect(p.sourceEvidence.literalSkillProficiencies).toEqual([{skill:'prc',rank:1,field:'system.skills.prc.value',advancementOriginRecorded:false}]);
});
it('charges vertical flight movement, falls when prone and disables MPMM flight with Medium/Heavy armor',()=>{
  const {p}=projection(),a=createActor2024(p,0,'balanced'),b=createActor2024(p,1,'balanced'),events=[],context={actors:[a,b],activeSlot:0,turnId:1,emit:e=>events.push(e),dice:{roll:()=>1}};
  a.movementRemaining=40;expect(moveActor(a,0,context,{elevation:20})).toBe(true);expect(a.movementRemaining).toBe(20);const hp=a.hp;
  addEffect(a,{id:'test-prone',condition:'prone',source:1},context);expect(a.elevation).toBe(0);expect(a.hp).toBe(hp-2);
  for(const armor of ['scale-mail','plate']){a.armor=armor;expect(canFly(a)).toBe(false);}a.armor='leather';expect(canFly(a)).toBe(true);
});
it('executes Talons as slashing unarmed damage with Monk DEX without pretending that Wind Caller is available before level3',()=>{
  const {p}=projection(),a=createActor2024(p,0,'aggressive'),b=createActor2024(p,1,'balanced'),events=[],context={actors:[a,b],activeSlot:0,turnId:1,emit:e=>events.push(e),dice:{roll:sides=>Math.min(15,sides)}};
  a.resources.luck=0;b.resources.luck=0;b.position=5;expect(weaponAttack(a,b,context,{weaponId:'unarmed'})).toBe(true);
  expect(events.find(e=>e.type==='attack')).toMatchObject({damageType:'slashing',damageModifier:3,bonus:5});expect(events.find(e=>e.type==='attack').damageRolls[0].sides).toBe(6);
  expect(a.spellcasting).toBeNull();expect(speciesSupported2024(p.species,3)).toBe(false);
});
