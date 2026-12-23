import {it,expect} from 'vitest';
import {profile2024} from './arena2024Fixtures.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {drinkHealingPotion2024,throwOil2024,deployGearZone2024,igniteGear2024,torchAttack2024,bindRope2024,escapeRope2024,gearMovement2024,gearTurnEnd2024} from '../src/services/arena/rules2024/gear.js';
import {damageGroup,moveActor,speed} from '../src/services/arena/v2/combat.js';
import {expireEffects} from '../src/services/arena/v2/effects.js';
function setup(){
  const p=validateProfile2024(profile2024(3,{consumables:{'potion-of-healing':3,oil:2,torch:10,tinderbox:1,rope:1,caltrops:1}})),a=createActor2024(p,0,'balanced'),b=createActor2024(p,1,'balanced');
  const events=[],context={actors:[a,b],activeSlot:0,turnId:1,dice:{roll:()=>1},emit:e=>events.push(e)};
  a.resources['heroic-inspiration']=0;b.resources['heroic-inspiration']=0;context.onMove=gearMovement2024;return {a,b,p,context,events};
}
it('uses a finite potion as a 2024 bonus action plus item interaction, caps healing and preserves the official profile',()=>{
  const {a,p,context,events}=setup(),before=structuredClone(p);a.hp=a.maxHp-3;
  expect(drinkHealingPotion2024(a,a,context)).toBe(true);expect(a.hp).toBe(a.maxHp);expect(a.bonus).toBe(0);expect(a.action).toBe(1);expect(a.objectInteraction).toBe(0);expect(a.consumables['potion-of-healing']).toBe(2);
  expect(drinkHealingPotion2024(a,a,context)).toBe(false);expect(events.find(e=>e.type==='consumable')).toMatchObject({rolls:[1,1],bonus:2});expect(p).toEqual(before);
  a.bonus=1;a.objectInteraction=1;a.shield=true;expect(drinkHealingPotion2024(a,a,context)).toBe(false);a.shield=false;a.consumables['potion-of-healing']=0;expect(drinkHealingPotion2024(a,a,context)).toBe(false);
});
it('throws Oil in place of one attack, uses the DEX save DC and applies five extra Fire damage only while coated',()=>{
  const {a,b,context,events}=setup();b.position=20;expect(throwOil2024(a,b,context)).toBe(true);expect(a.attacksThisTurn).toBe(1);expect(a.bonus).toBe(1);expect(a.consumables.oil).toBe(1);
  expect(events.find(e=>e.type==='consumable')).toMatchObject({item:'oil',dc:12,saved:false});
  const before=b.hp;damageGroup(b,[{raw:2,type:'fire'}],context,{source:a.slot});expect(b.hp).toBe(before-7);damageGroup(b,[{raw:2,type:'cold'}],context,{source:a.slot});expect(b.hp).toBe(before-9);
  a.turns=11;expireEffects(a,'untilSourceStart',context);damageGroup(b,[{raw:2,type:'fire'}],context,{source:a.slot});expect(b.hp).toBe(before-11);
});
it('deploys Caltrops with Utilize, affects entrants once per turn and stops movement only until their next turn',()=>{
  const {a,b,context}=setup();expect(deployGearZone2024(a,'caltrops',5,context)).toBe(true);expect(a.action).toBe(0);expect(a.consumables.caltrops).toBe(0);
  b.position=15;b.movementRemaining=30;moveActor(b,0,context);expect(speed(b)).toBe(0);expect(b.hp).toBe(b.maxHp-1);
  const hp=b.hp;gearMovement2024(b,15,5,{...context,fromHeight:0});expect(b.hp).toBe(hp);
  b.turns++;expireEffects(b,'untilSourceStart',context);expect(speed(b)).toBe(30);context.turnId++;b.position=15;b.movementRemaining=30;moveActor(b,0,context);expect(b.hp).toBe(hp-1);
});
it('burns deployed Oil on entry/end once per turn, respects flight and expires at the end of the lighting turn two rounds later',()=>{
  const {a,b,context}=setup();deployGearZone2024(a,'oil',5,context);const zone=a.effects.find(e=>e.gearZone==='oil');expect(igniteGear2024(a,context,{zone})).toBe(true);expect(a.bonus).toBe(0);
  b.position=5;gearTurnEnd2024(b,context);expect(b.hp).toBe(b.maxHp-5);gearTurnEnd2024(b,context);expect(b.hp).toBe(b.maxHp-5);
  context.turnId++;b.elevation=10;gearTurnEnd2024(b,context);expect(b.hp).toBe(b.maxHp-5);b.elevation=0;gearTurnEnd2024(b,context);expect(b.hp).toBe(b.maxHp-10);
  a.turns=3;expireEffects(a,'untilSourceEnd',context);expect(a.effects.includes(zone)).toBe(false);
});
it('lights a finite Torch with Tinderbox as a bonus action and deals the specified one Fire damage without STR damage',()=>{
  const {a,b,context,events}=setup();a.weapon='unarmed';a.twoHanded=false;b.position=5;expect(igniteGear2024(a,context)).toBe(true);expect(a.consumables.torch).toBe(9);
  context.dice={roll:()=>15};expect(torchAttack2024(a,b,context)).toBe(true);expect(events.find(e=>e.type==='attack')).toMatchObject({weapon:'torch',damage:1,damageModifier:0,bonus:5});
  expect(igniteGear2024(a,context)).toBe(false);a.turns=a.torchExpires;expect(torchAttack2024(a,b,context)).toBe(false);
});
it('requires a bound/grappled target before Rope, consumes Utilize and a successful knot check, and permits DC15 escape or DC20 bursting',()=>{
  const {a,b,context}=setup();a.weapon='unarmed';a.twoHanded=false;b.position=5;expect(bindRope2024(a,b,context)).toBe(false);
  b.conditions=['grappled'];context.dice={roll:()=>10};expect(bindRope2024(a,b,context)).toBe(true);expect(a.consumables.rope).toBe(0);expect(speed(b)).toBe(0);expect(a.action).toBe(0);
  context.activeSlot=1;context.dice={roll:()=>20};expect(escapeRope2024(b,context)).toBe(true);expect(b.effects.some(e=>e.ropeBinding)).toBe(false);
  b.action=1;b.conditions=[];b.effects.push({id:'rope',ropeBinding:true,condition:'restrained'});expect(escapeRope2024(b,context,{burst:true})).toBe(true);expect(speed(b)).toBe(30);
});
