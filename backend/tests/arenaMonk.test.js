import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {armorClass} from '../src/services/arena/v2/rules.js';
import {damage,weaponAttack,save,speed,has,moveActor,canReact} from '../src/services/arena/v2/combat.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
const actor=(level=1,slot=0)=>createActor(buildNpcTemplate('monk-openhand',level).profile,slot,'aggressive');
const scripted=(...values)=>({roll(sides){const v=values.shift();if(!v||v>sides)throw Error(`Missing d${sides}: ${v}`);return v;}});
const ctx=(dice,actors=[])=>{const events=[];return {dice,actors,events,emit:e=>events.push(e),turnId:1,round:1};};
it('uses Martial Arts, unarmored defense, legal ki, movement and attacks across all levels',()=>{
  for(let l=1;l<=20;l++){
    const a=actor(l);expect(a.resources.ki).toBe(l>=2?l:0);expect(a.capabilities.attacks).toBe(l>=5?2:1);
    expect(a.capabilities.weaponSpec(a,'unarmed')[1]).toBe(l>=17?10:l>=11?8:l>=5?6:4);
    expect(armorClass(a)).toBe(10+Math.floor((a.abilities.dex-10)/2)+Math.floor((a.abilities.wis-10)/2));
    expect(speed(a)).toBe(30+(l>=18?30:l>=14?25:l>=10?20:l>=6?15:l>=2?10:0));
  }
});
it('Martial Arts bonus attack needs an Attack action; Flurry spends one ki and adds two attacks only once',()=>{
  const a=actor(2),b=actor(2,1);a.position=25;let c=ctx(scripted(1,1),[a,b]);
  a.capabilities.bonusAction({actor:a,target:b,attacked:false,...c});expect(a.resources.ki).toBe(2);
  a.capabilities.bonusAction({actor:a,target:b,attacked:true,...c});expect(a.resources.ki).toBe(1);expect(a.bonus).toBe(0);expect(c.events.filter(e=>e.type==='attack')).toHaveLength(2);
  a.capabilities.bonusAction({actor:a,target:b,attacked:true,...c});expect(c.events.filter(e=>e.type==='attack')).toHaveLength(2);
});
it('Open Hand removes reactions without a save; Stunning Strike spends one ki and allows a real Constitution save',()=>{
  const a=actor(5),b=actor(5,1);a.turns=1;const c=ctx(scripted(1),[a,b]);a.strategy='balanced';
  a.capabilities.onHit({actor:a,target:b,weapon:'unarmed',attack:{ranged:false},tag:'flurry',rawDamage:1,...c});expect(canReact(b)).toBe(false);expect(has(b,'stunned')).toBe(true);expect(a.resources.ki).toBe(4);
});
it('Deflect Missiles uses d10 + Dex + monk level, spends a reaction, and can return a caught missile for one ki',()=>{
  const a=actor(3),b=actor(3,1);a.position=25;const c=ctx(scripted(10,1,1),[a,b]);
  expect(damage(a,5,'piercing',c,{source:1,attack:true,ranged:true,weapon:'shortbow',weaponSpec:[1,6,'piercing',['ranged'],null,80,320]})).toBe(0);
  expect(a.reaction).toBe(0);expect(a.resources.ki).toBe(2);expect(c.events.some(e=>e.type==='return-missile')).toBe(true);
  a.reaction=1;expect(damage(a,5,'fire',ctx(scripted(),[a,b]),{source:1,attack:true,ranged:true})).toBe(5);
});
it('Wholeness of Body heals three times monk level as an action once per rest and Stillness of Mind ends fear',()=>{
  const a=actor(7),b=actor(7,1),c=ctx(scripted());a.hp=1;a.strategy='defensive';
  expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);expect(a.hp).toBe(22);expect(a.resources['wholeness-of-body']).toBe(0);
  a.conditions=['frightened'];expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);expect(has(a,'frightened')).toBe(false);
});
it('Purity of Body grants poison immunity and Diamond Soul grants every save proficiency with a paid reroll',()=>{
  const a=actor(14),c=ctx(scripted(1,20));a.conditions=['poisoned'];expect(has(a,'poisoned')).toBe(false);expect(damage(a,99,'poison',c)).toBe(0);
  expect(a.capabilities.saves).toHaveLength(6);expect(save(a,'cha',15,c)).toBe(true);expect(a.resources.ki).toBe(13);expect(c.events.some(e=>e.type==='diamond-soul')).toBe(true);
});
it('Tranquility prevents individual attacks on a failed Wisdom save and ends as soon as the monk attacks',()=>{
  const a=actor(11),b=createActor(buildNpcTemplate('fighter-bulwark',11).profile,1,'balanced');a.position=25;
  const c=ctx(scripted(1,1),[a,b]);weaponAttack(b,a,c);expect(c.events.some(e=>e.type==='attack')).toBe(false);expect(c.events.find(e=>e.type==='sanctuary').blocked).toBe(true);
  weaponAttack(a,b,ctx(scripted(1),[a,b]));expect(a.sanctuary).toBe(false);
});
it('Empty Body uses an action and four ki, grants invisibility and resistance except force',()=>{
  const a=actor(18),b=actor(18,1),c=ctx(scripted());a.sanctuary=false;expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);
  expect(a.resources.ki).toBe(14);expect(has(a,'invisible')).toBe(true);expect(damage(a,9,'psychic',c)).toBe(4);expect(damage(a,9,'force',c)).toBe(9);
});
it('Quivering Palm costs three ki on an unarmed hit, then a separate action forces a Constitution save',()=>{
  const a=actor(17),b=createActor(buildNpcTemplate('fighter-bulwark',17).profile,1,'balanced');a.sanctuary=false;
  const c=ctx(scripted(20,1),[a,b]);a.capabilities.onHit({actor:a,target:b,weapon:'unarmed',attack:{ranged:false},tag:null,rawDamage:1,...c});expect(a.resources.ki).toBe(13);expect(a.vibrationTarget).toBe(1);
  b.resources.indomitable=0;c.dice=scripted(1);expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);expect(b.hp).toBe(0);expect(a.vibrationTarget).toBeNull();
});
it('Opportunity attacks require a visible departing enemy and one reaction; forced movement never triggers them',()=>{
  const a=actor(1),b=createActor(buildNpcTemplate('fighter-bulwark',1).profile,1,'balanced');a.position=25;const c=ctx(scripted(1),[a,b]);
  expect(moveActor(a,0,c)).toBe(true);expect(b.reaction).toBe(0);expect(c.events.some(e=>e.type==='opportunity-attack')).toBe(true);
  b.reaction=1;a.position=25;moveActor(a,0,ctx(scripted(),[a,b]),{forced:true});expect(b.reaction).toBe(1);
});
it('replays all Monk levels against the same player combat rules and never mutates snapshots',()=>{
  for(let level=1;level<=20;level++)for(const model of ['monk-openhand','monk-staff']){
    const p=buildNpcTemplate(model,level).profile,input={snapshots:[{profile:p,strategy:'aggressive'},{profile:p,strategy:'defensive'}],seed:level.toString(16).padStart(64,'0')},before=JSON.stringify(input);
    expect(simulateV2(input)).toEqual(simulateV2(input));expect(JSON.stringify(input)).toBe(before);
  }
});
