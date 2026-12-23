import {it,expect} from 'vitest';
import {classProgression2024} from '../src/services/arena/rules2024/progression.js';
import {weaponTraining2024} from '../src/services/arena/rules2024/equipment.js';
import {attackPolicies2024,lightAttack2024,resolveMastery2024} from '../src/services/arena/rules2024/attackMechanics.js';
import {resourceDefinitions2024,createResources} from '../src/services/arena/rules2024/resources.js';
import {featPolicies2024} from '../src/services/arena/rules2024/feats.js';
import {fighter2024} from '../src/services/arena/rules2024/classes/fighter.js';
import {weaponAttack,rollD20Test,save,speed,abilityCheck} from '../src/services/arena/v2/combat.js';
import {effectiveMaxHp,expireEffects} from '../src/services/arena/v2/effects.js';
const cls=(id,level,subclass=null)=>({id,level,rules:'2024',subclass});
function actor(overrides={}){
  const p={slot:0,class:'fighter',classes:[cls('fighter',3,'champion')],primaryClassId:'fighter',abilities:{str:16,dex:14,con:14,int:10,wis:10,cha:10},level:3,
    feats:[],styles:[],weapon:'greataxe',offhand:null,armor:'none',twoHanded:true,shield:false,magic:{},skills:{},conditions:[],effects:[],hp:100,maxHp:100,temporaryHp:0,
    ammunitionPools:{arrow:16,'weapon:javelin':5},masteries:[],speed:30,position:0,reaction:1,bonus:1,action:1,turns:1,size:'med',exhaustion:0,resistances:[],immunities:[],vulnerabilities:[],...overrides};
  p.progression=classProgression2024(p.classes,{primaryClassId:p.primaryClassId,abilities:p.abilities});p.level=p.progression.level;p.weaponTraining=weaponTraining2024(p.classes,{primaryClassId:p.primaryClassId});
  p.resourceDefinitions=resourceDefinitions2024(p.progression,{lucky:p.feats.includes('lucky'),humanResourceful:p.humanResourceful});p.resources=createResources(p.resourceDefinitions);
  p.capabilities={critical:20,saves:p.progression.saves,...attackPolicies2024(),...featPolicies2024(p),...fighter2024(p)};return p;
}
function battle(a,b,rolls=[]){
  const events=[],queue=[...rolls],context={actors:[a,b],turnId:1,activeSlot:a.slot,emit:e=>events.push(e),dice:{roll:sides=>{const n=queue.length?queue.shift():Math.min(10,sides);if(n<1||n>sides)throw Error(`Bad fixture roll ${n} for d${sides}`);return n;}}};
  return {context,events,queue};
}
const opponent=overrides=>actor({slot:1,position:5,...overrides});
it('uses 2024 GWF minimums and once-per-turn weapon pools without 2014 rerolls or duplicated class dice',()=>{
  const a=actor({weapon:'greatsword',styles:['great-weapon-fighting'],feats:['savage-attacker']}),b=opponent(),{context,events,queue}=battle(a,b,[10,1,2,4,1,10,2,6]);
  weaponAttack(a,b,context);weaponAttack(a,b,context);
  const hits=events.filter(e=>e.type==='attack');expect(hits[0].damageRolls.map(r=>r.value)).toEqual([4,3]);expect(hits[0].damage).toBe(10);
  expect(hits[1].damageRolls.map(r=>r.value)).toEqual([3,6]);expect(events.filter(e=>e.type==='savage-attacker')).toHaveLength(1);expect(queue).toEqual([]);
  const isolated=actor({weapon:'unarmed',twoHanded:false,feats:['savage-attacker']});const fight=battle(isolated,opponent(),[10]);weaponAttack(isolated,fight.context.actors[1],fight.context);expect(fight.events.some(e=>e.type==='savage-attacker')).toBe(false);
});
it('uses STR for thrown melee weapons, DEX for bows, finite separate pools and no Archery bonus on thrown weapons',()=>{
  const a=actor({weapon:'javelin',twoHanded:false,thrownMode:true,styles:['archery']}),b=opponent({position:20}),{context,events}=battle(a,b,[10,4]);
  weaponAttack(a,b,context);expect(events.find(e=>e.type==='attack')).toMatchObject({bonus:5,damage:7});expect(a.ammunitionPools['weapon:javelin']).toBe(4);expect(a.ammunitionPools.arrow).toBe(16);
  a.weapon='shortbow';a.twoHanded=true;weaponAttack(a,b,context);expect(events.filter(e=>e.type==='attack')[1].bonus).toBe(6);expect(a.ammunitionPools.arrow).toBe(15);
  a.ammunitionPools.arrow=0;const before=b.hp;expect(weaponAttack(a,b,context)).toBe(false);expect(b.hp).toBe(before);
});
it('applies Vex to the next attack on the correct target and consumes it even when disadvantage cancels it',()=>{
  const a=actor({weapon:'shortbow',masteries:['shortbow']}),b=opponent({position:20}),fight=battle(a,b,[10,4,10,4]);weaponAttack(a,b,fight.context);
  expect(a.effects.some(e=>e.masteryVex)).toBe(true);a.conditions.push('poisoned');weaponAttack(a,b,fight.context);
  const next=fight.events.filter(e=>e.type==='attack')[1];expect(next.rolls).toHaveLength(1);expect(next.advantage).toBe(true);expect(next.disadvantage).toBe(true);
  // The second hit renews Vex; a miss consumes it without renewal.
  a.conditions=[];fight.context.dice={roll:()=>1};weaponAttack(a,b,fight.context);expect(a.effects.some(e=>e.masteryVex)).toBe(false);
});
it('requires damage for Slow/Vex, does not stack Slow, consumes Sap on one roll, and expires at the source turn',()=>{
  const a=actor({weapon:'javelin',masteries:['javelin']}),b=opponent(),f=battle(a,b);
  const hit={actor:a,target:b,weapon:'javelin',attack:{abilityModifier:3},hit:true,...f.context};
  resolveMastery2024({...hit,damage:0});expect(speed(b)).toBe(30);resolveMastery2024({...hit,damage:1});resolveMastery2024({...hit,damage:1});expect(speed(b)).toBe(20);expect(b.effects.filter(e=>e.id==='mastery-slow')).toHaveLength(1);
  a.turns=2;expireEffects(a,'untilSourceStart',f.context);expect(speed(b)).toBe(30);
  a.weapon='mace';a.masteries=['mace'];resolveMastery2024({...hit,weapon:'mace',damage:0});expect(b.effects.some(e=>e.masterySap)).toBe(true);
  weaponAttack(b,a,f.context);expect(f.events.filter(e=>e.type==='attack').at(-1).disadvantage).toBe(true);expect(b.effects.some(e=>e.masterySap)).toBe(false);
});
it('resolves Topple saves, Push size restriction and Graze without adding normal damage bonuses',()=>{
  const a=actor({weapon:'battleaxe',masteries:['battleaxe']}),b=opponent(),f=battle(a,b,[1]);
  resolveMastery2024({actor:a,target:b,weapon:'battleaxe',attack:{abilityModifier:3},hit:true,damage:1,...f.context});expect(b.effects.some(e=>e.condition==='prone')).toBe(true);
  b.effects=[];a.masteries=['pike'];a.weapon='pike';resolveMastery2024({actor:a,target:b,weapon:'pike',attack:{abilityModifier:3},hit:true,damage:1,...f.context});expect(b.position).toBe(15);
  b.size='huge';resolveMastery2024({actor:a,target:b,weapon:'pike',attack:{abilityModifier:3},hit:true,damage:1,...f.context});expect(b.position).toBe(15);
  a.weapon='greatsword';a.masteries=['greatsword'];b.resistances=['slashing'];resolveMastery2024({actor:a,target:b,weapon:'greatsword',attack:{abilityModifier:3},hit:false,damage:0,...f.context});expect(b.hp).toBe(99);
});
it('never grants a Cleave hit on the same duel opponent, but permits one distinct target even after the first target falls',()=>{
  const a=actor({masteries:['greataxe']}),b=opponent({hp:1}),f=battle(a,b,[10,6]);weaponAttack(a,b,f.context);expect(f.events.filter(e=>e.type==='attack')).toHaveLength(1);
  const c=opponent({slot:2,position:4});b.hp=0;f.context.actors.push(c);
  resolveMastery2024({actor:a,target:b,weapon:'greataxe',attack:{abilityModifier:3,weaponSpec:a.capabilities.weaponSpec(a,a.weapon)},hit:true,damage:9,...f.context});
  const cleave=f.events.find(e=>e.type==='attack'&&e.tag==='cleave');expect(cleave).toMatchObject({target:2,damageModifier:0});expect(a.cleaveTurn).toBe(1);
});
it('moves the Light attack to the action with Nick once per turn and leaves the bonus action unspent',()=>{
  const a=actor({weapon:'shortsword',offhand:'dagger',twoHanded:false,masteries:['dagger']}),b=opponent(),f=battle(a,b,[10,3,10,2]);
  weaponAttack(a,b,f.context);expect(lightAttack2024({actor:a,target:b,attacked:true,...f.context},{nick:true})).toBe(true);expect(a.bonus).toBe(1);
  expect(lightAttack2024({actor:a,target:b,attacked:true,...f.context},{nick:true})).toBe(false);
  expect(f.events.filter(e=>e.type==='attack')[1]).toMatchObject({tag:'nick',damageModifier:0});
});
it('consumes Luck before rolls and rerolls exactly one Inspiration die, keeping a worse replacement',()=>{
  const a=actor({feats:['lucky'],humanResourceful:true}),b=opponent(),f=battle(a,b,[2,3,1]);
  const result=rollD20Test(a,f.context,{kind:'save',dc:30,bonus:0});expect(result.rolls).toEqual([2,1]);expect(result.natural).toBe(2);expect(a.resources.luck).toBe(1);expect(a.resources['heroic-inspiration']).toBe(0);expect(f.queue).toEqual([]);
});
it('does not spend Heroic Inspiration rerolling a Champion critical, and adds Fighter level to Indomitable with one die rerolled',()=>{
  const a=actor({humanResourceful:true}),b=opponent({armor:'plate',shield:true}),f=battle(a,b,[19,4,4]);weaponAttack(a,b,f.context);expect(a.resources['heroic-inspiration']).toBe(1);
  const c=actor({classes:[cls('fighter',9,'champion')]}),g=battle(c,opponent(),[2,3,5]);expect(save(c,'wis',14,g.context,{advantage:true})).toBe(true);expect(g.events.find(e=>e.type==='indomitable')).toMatchObject({bonus:9,rolls:[2,5],total:14});expect(c.resources.indomitable).toBe(0);
});
it('uses 2024 exhaustion penalties without 2014 speed or maximum-HP reductions and Tactical Mind spends only on success',()=>{
  const a=actor({exhaustion:4}),b=opponent(),f=battle(a,b,[10,1,10,6]);expect(speed(a)).toBe(10);expect(effectiveMaxHp(a)).toBe(100);
  expect(abilityCheck(a,'str',15,f.context)).toBe(6);expect(a.resources['second-wind']).toBe(2);
  a.exhaustion=0;expect(abilityCheck(a,'str',15,f.context)).toBe(19);expect(a.resources['second-wind']).toBe(1);
});
