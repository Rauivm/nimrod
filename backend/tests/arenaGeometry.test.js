import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {distance,moveActor,speed,weaponAttack,checkFall,approach,save} from '../src/services/arena/v2/combat.js';
import {movementCost,affordableStep} from '../src/services/arena/v2/geometry.js';
import {addEffect,expireEffects} from '../src/services/arena/v2/effects.js';
import {planSpell,casterAction} from '../src/services/arena/v2/spellAi.js';
import {castSpell,applyMovementZones} from '../src/services/arena/v2/spells.js';
const pair=()=>[createActor(buildNpcTemplate('wizard-evoker',7).profile,0,'balanced'),createActor(buildNpcTemplate('fighter-bulwark',7).profile,1,'balanced')];
function ctx(actors){const events=[];return {actors,events,turnId:1,activeSlot:0,emit:e=>events.push(e),dice:{roll:()=>1}};}
it('measures height in attack range and charges actual three-dimensional movement without free flight',()=>{
  const [a,b]=pair(),c=ctx([a,b]);a.position=30;a.elevation=20;expect(distance(a,b)).toBe(20);expect(weaponAttack(b,a,c)).toBe(false);
  expect(moveActor(b,30,c,{elevation:20})).toBe(false);b.effects.push({flySpeed:30});b.movementRemaining=30;expect(moveActor(b,30,c,{elevation:20})).toBe(true);expect(b.movementRemaining).toBe(10);
});
it('prone flight falls immediately, rolls real capped damage and cannot hover through paralysis',()=>{
  const [a,b]=pair(),c=ctx([a,b]);a.effects.push({flySpeed:30});a.elevation=20;a.flying=true;const before=a.hp;
  addEffect(a,{id:'trip',condition:'prone',source:1},c);expect(a.elevation).toBe(0);expect(a.hp).toBe(before-2);expect(c.events.find(e=>e.type==='fall-dice').rolls).toHaveLength(2);
  a.conditions=[];a.effects=[];a.elevation=1000;checkFall(a,c);expect(c.events.filter(e=>e.type==='fall-dice').at(-1).rolls).toHaveLength(20);
});
it('Slow Fall uses a Monk reaction and prevents prone if all falling damage is avoided',()=>{
  const a=createActor(buildNpcTemplate('monk-staff',4).profile,0,'balanced'),b=pair()[1],c=ctx([a,b]);a.elevation=20;const before=a.hp;checkFall(a,c);
  expect(a.hp).toBe(before);expect(a.reaction).toBe(0);expect(a.conditions).not.toContain('prone');
});
it('difficult terrain costs one additional foot per foot, does not stack and combines additively with crawling',()=>{
  const [a,b]=pair(),c=ctx([a,b]);a.effects.push({position:15,terrain:{radius:10,magical:true}},{position:15,terrain:{radius:10,magical:true}});
  expect(movementCost(a,30,0,c)).toBe(50);expect(affordableStep(a,30,0,30,c).position).toBeCloseTo(17.5);
  a.conditions.push('prone');expect(movementCost(a,30,0,c)).toBe(80);a.conditions=[];a.effects.push({freedomOfMovement:true});expect(movementCost(a,30,0,c)).toBe(30);
});
it('Ice Storm leaves real ground terrain until the end of the caster next turn and flight ignores it',()=>{
  const [a,b]=pair(),c=ctx([a,b]);a.spellcasting.known=['ice-storm'];b.resources.indomitable=0;castSpell(a,'ice-storm',b,c);
  expect(movementCost(b,0,0,c)).toBe(50);expect(movementCost(b,0,20,c)).toBeCloseTo(Math.hypot(30,20));a.turns++;expireEffects(a,'untilSourceEnd',c);expect(a.effects.some(e=>e.terrain)).toBe(false);
});
it('approach spends only affordable movement in terrain and does not invent vertical melee reach',()=>{
  const [a,b]=pair(),c=ctx([a,b]);a.effects.push({position:15,terrain:{radius:20,magical:true}});a.movementRemaining=30;approach(a,b,c,5);expect(a.position).toBeCloseTo(15);expect(a.movementRemaining).toBeCloseTo(0);
  a.effects=[{flySpeed:30}];a.position=30;a.elevation=20;b.movementRemaining=speed(b);expect(approach(b,a,c)).toBe(false);
});

it('Danger Sense sees local effects even with an invisible caster, but not through magical darkness',()=>{
  for(const dark of [false,true]){const a=createActor(buildNpcTemplate('barbarian-berserker',2).profile,0,'balanced'),b=pair()[1],c=ctx([a,b]);let index=0;c.dice={roll:()=>[1,20][index++]};b.conditions.push('invisible');if(dark)b.effects.push({id:'darkness',position:a.position,elevation:0,darkness:{radius:15}});expect(save(a,'dex',10,c,{reason:'spell',source:b,spell:true})).toBe(!dark);}
});
it('Light is dispelled in either casting order when its area overlaps Darkness',()=>{
  for(const darkFirst of [true,false]){const [a,b]=pair(),c=ctx([a,b]);a.spellcasting.known=['light','darkness'];if(!darkFirst){castSpell(a,'light',a,c);a.action=1;c.turnId++;}castSpell(a,'darkness',a,c);if(darkFirst){a.action=1;c.turnId++;castSpell(a,'light',a,c);}expect(a.effects.some(e=>e.illumination)).toBe(false);}
});
it('Spike Growth checks recognition only for a creature that could not see the area being transformed',()=>{
  const a=createActor(buildNpcTemplate('druid-arctic',5).profile,0,'balanced'),b=pair()[1],c=ctx([a,b]);c.onMove=applyMovementZones;a.spellcasting.known=['spike-growth'];b.conditions.push('blinded');castSpell(a,'spike-growth',b,c);b.conditions=[];moveActor(b,b.position-5,c,{forced:true});expect(c.events.find(e=>e.type==='ability-check')).toMatchObject({reason:'spike-growth-recognition',skill:'prc'});const count=c.events.filter(e=>e.type==='ability-check').length;moveActor(b,b.position-5,c,{forced:true});expect(c.events.filter(e=>e.type==='ability-check')).toHaveLength(count);
});

it('automatic caster strategy actually uses reviewed terrain and avoids repeatedly replacing its concentration',()=>{
  const a=createActor(buildNpcTemplate('druid-arctic',5).profile,0,'balanced'),b=pair()[1],c=ctx([a,b]);a.spellcasting.known=['spike-growth','produce-flame'];expect(planSpell(a,b,c).id).toBe('spike-growth');casterAction({actor:a,target:b,...c});a.action=1;c.turnId++;expect(planSpell(a,b,c).id).toBe('produce-flame');
  a.concentration=null;a.effects=[];a.spellcasting.known=['sleet-storm','produce-flame'];b.concentration={id:'bless',key:'test'};const plan=planSpell(a,b,c);expect(plan.id).toBe('sleet-storm');expect(Math.abs(plan.position-a.position)).toBeGreaterThan(40);
  a.effects.push({id:'charmed',condition:'charmed',source:b.slot});expect(()=>castSpell(a,'sleet-storm',b,c)).toThrow('Charmed');
});
