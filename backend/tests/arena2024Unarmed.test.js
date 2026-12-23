import {it,expect} from 'vitest';
import {profile2024} from './arena2024Fixtures.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {unarmedStrike2024} from '../src/services/arena/rules2024/unarmed.js';
import {speed,moveActor,escapeGrapple,weaponAttack} from '../src/services/arena/v2/combat.js';
function setup(profile=profile2024()){
  const a=createActor2024(validateProfile2024(profile),0,'balanced'),b=createActor2024(validateProfile2024(profile2024()),1,'balanced');a.resources['heroic-inspiration']=0;b.resources['heroic-inspiration']=0;b.position=5;
  const events=[],context={actors:[a,b],activeSlot:0,turnId:1,dice:{roll:()=>1},emit:e=>events.push(e)};return {a,b,context,events};
}
it('uses 2024 saving throws for grapple/shove and an evidenced first-class save proficiency, not opposed 2014 checks',()=>{
  const {a,b,context,events}=setup();expect(unarmedStrike2024(a,b,context,{option:'grapple'})).toBe(true);expect(speed(b)).toBe(0);
  expect(events.find(e=>e.type==='unarmed-strike')).toMatchObject({option:'grapple',dc:13,saveAbility:'str',resisted:false});
  expect(events.some(e=>e.type==='ability-check')).toBe(false);expect(weaponAttack(a,b,context)).toBe(false);expect(unarmedStrike2024(a,b,context,{option:'damage'})).toBe(true);
  context.dice={roll:()=>20};context.activeSlot=1;expect(escapeGrapple(b,context)).toBe(true);expect(speed(b)).toBe(30);
});
it('drags a grappled opponent with the extra movement cost, and releases it after forced separation or normal teleportation',()=>{
  const {a,b,context}=setup();unarmedStrike2024(a,b,context,{option:'grapple'});a.movementRemaining=30;
  moveActor(a,10,context);expect(a.position).toBe(10);expect(b.position).toBe(15);expect(a.movementRemaining).toBe(10);expect(speed(b)).toBe(0);
  moveActor(a,-10,context,{forced:true});expect(b.position).toBe(15);expect(speed(b)).toBe(30);
  a.position=10;a.movementRemaining=30;unarmedStrike2024(a,b,context,{option:'grapple'});moveActor(a,50,context,{forced:true,teleport:true});expect(b.position).toBe(15);expect(speed(b)).toBe(30);
});
it('rejects oversized targets and occupied hands, permits a Monk DEX DC, and shoves prone without creating a grapple',()=>{
  const {a,b,context}=setup();b.size='huge';expect(unarmedStrike2024(a,b,context,{option:'grapple'})).toBe(false);b.size='med';a.shield=true;expect(unarmedStrike2024(a,b,context,{option:'grapple'})).toBe(false);
  a.shield=false;expect(unarmedStrike2024(a,b,context,{option:'shove',shove:'prone'})).toBe(true);expect(b.effects.some(e=>e.condition==='prone')).toBe(true);expect(b.effects.some(e=>e.grapple2024)).toBe(false);
  const p=profile2024(2,{classes:[{id:'monk',level:2,rules:'2024',hitPoints:{1:'max',2:'avg'}}],primaryClassId:'monk',armor:'none',acMode:'monk',sourceAc:14,styles:[],weapon:'quarterstaff',twoHanded:true,masteries:[],arsenal:['quarterstaff','unarmed'],weaponQuantities:{quarterstaff:1,unarmed:1},weaponMagic:{quarterstaff:0}});
  const f=setup(p);f.a.abilities.dex=18;unarmedStrike2024(f.a,f.b,f.context,{option:'shove',shove:'push'});expect(f.events.find(e=>e.type==='unarmed-strike').dc).toBe(14);expect(f.b.position).toBe(10);
});
