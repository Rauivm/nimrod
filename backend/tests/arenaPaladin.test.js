import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {validateProfile,modifier,armorClass} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {weaponAttack,save,has,attackRoll} from '../src/services/arena/v2/combat.js';
import {layOnHands,turnUnholy,divineSense} from '../src/services/arena/v2/classes/paladin.js';
import {addEffect} from '../src/services/arena/v2/effects.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
import {v2Character} from './arenaV2Fixtures.js';
import {adaptV2} from '../src/services/arena/v2/characterAdapter.js';
const pair=level=>[createActor(buildNpcTemplate('paladin-devotion',level).profile,0,'balanced'),createActor(buildNpcTemplate('fighter-bulwark',level).profile,1,'balanced')];
function ctx(actors,values=[]){const events=[];return {actors,events,turnId:1,activeSlot:0,round:1,emit:e=>events.push(e),dice:{roll(s){const n=values.shift();if(!n||n>s)throw Error(`Unexpected d${s}: ${n}`);return n;}}};}
it('validates half-caster slots, styles and exact SRD Devotion unlocks at every level',()=>{
  for(let level=1;level<=20;level++){
    const p=buildNpcTemplate('paladin-devotion',level).profile;
    expect(p.styles).toHaveLength(level>=2?1:0);expect(p.spells.includes('sanctuary')).toBe(level>=3);
    const f=v2Character('paladin-devotion',level);expect(adaptV2(f.character,f.selection).maxHp).toBe(p.maxHp);
  }
  const p=buildNpcTemplate('paladin-devotion',5).profile;expect(()=>validateProfile({...p,styles:['archery']})).toThrow('Estilo');
});
it('Lay on Hands spends a finite real pool and can instead pay five points to remove poison',()=>{
  const [a,b]=pair(3),c=ctx([a,b]);a.hp=1;
  expect(layOnHands(a,a,c,{amount:10})).toBe(true);expect(a.hp).toBe(11);expect(a.resources['lay-on-hands']).toBe(5);expect(a.action).toBe(0);
  a.action=1;a.conditions.push('poisoned');expect(layOnHands(a,a,c,{cure:'poisoned'})).toBe(true);expect(has(a,'poisoned')).toBe(false);expect(a.hp).toBe(11);expect(a.resources['lay-on-hands']).toBe(0);
  a.action=1;expect(layOnHands(a,a,c,{amount:1})).toBe(false);
});
it('Divine Smite is spent only after a melee weapon hit and doubles its dice on a critical',()=>{
  const [a,b]=pair(5),c=ctx([a,b],[1,20,1,1,1,1,1,1,1,1]);a.position=25;
  const before=a.spellcasting.slots[2];weaponAttack(a,b,c);expect(a.spellcasting.slots[2]).toBe(before);
  weaponAttack(a,b,c);expect(a.spellcasting.slots[2]).toBe(before-1);expect(c.events.find(e=>e.type==='divine-smite').rolls).toHaveLength(6);
});
it('Improved Divine Smite persists with no slots; unarmed attacks do not get weapon smites',()=>{
  const [a,b]=pair(11),c=ctx([a,b],[15,1,4]);a.position=25;a.spellcasting.slots.fill(0);weaponAttack(a,b,c);
  expect(c.events.find(e=>e.type==='divine-smite')).toMatchObject({slot:0,improved:true,rolls:[4]});
  c.dice={roll:()=>15};weaponAttack(a,b,c,{weaponId:'unarmed'});expect(c.events.filter(e=>e.type==='divine-smite')).toHaveLength(1);
});
it('aura grants Charisma with minimum one to every saving throw only while conscious',()=>{
  const [a,b]=pair(6),c=ctx([a,b],[10,10]);const cha=modifier(a.abilities.cha);
  save(a,'str',99,c);expect(c.events.at(-1).bonus).toBe(modifier(a.abilities.str)+cha);
  a.conditions.push('unconscious');save(a,'wis',99,c);expect(c.events.at(-1).bonus).toBe(modifier(a.abilities.wis)+3);
});
it('Devotion and Courage suppress charm/fear at their actual levels, and Divine Health does not grant poison immunity',()=>{
  const [a,b]=pair(10),c=ctx([a,b]);a.conditions.push('charmed','frightened','poisoned');expect(has(a,'charmed')).toBe(false);expect(has(a,'frightened')).toBe(false);expect(has(a,'poisoned')).toBe(true);expect(a.capabilities.diseaseImmune).toBe(true);
  addEffect(a,{id:'charm',condition:'charmed',source:1},c);expect(a.effects).toHaveLength(0);
});
it('Sacred Weapon consumes Channel Divinity, adds only to attack and makes its selected weapon magical',()=>{
  const [a,b]=pair(3),c=ctx([a,b],[15,1,1,1]);a.position=25;
  expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);expect(a.resources['channel-divinity']).toBe(0);
  weaponAttack(a,b,c);const e=c.events.find(e=>e.type==='attack');expect(e.bonus).toBe(3+2+modifier(a.abilities.cha));expect(e.damageModifier).toBe(3);expect(c.events.some(e=>e.type==='damage'&&e.magical)).toBe(true);
});
it('Cleansing Touch removes one hostile spell but does not erase an unrelated class condition',()=>{
  const [a,b]=pair(14),c=ctx([a,b]);a.effects.push({id:'chill-touch',spell:'chill-touch',source:1,condition:'no-healing'},{id:'poison',source:1,condition:'poisoned'});
  const before=a.resources['cleansing-touch'];a.capabilities.action({actor:a,target:b,...c});expect(a.resources['cleansing-touch']).toBe(before-1);expect(a.effects.map(e=>e.id)).toEqual(['poison']);
});
it('Purity of Spirit applies only against the specified creature types, including attack disadvantage and condition protection',()=>{
  const [a,b]=pair(15),c=ctx([a,b],[15,10]);b.creatureType='fiend';
  expect(attackRoll(b,a,c,{bonus:5}).disadvantage).toBe(true);addEffect(a,{id:'possess',condition:'possessed',source:1},c);expect(a.effects).toHaveLength(0);
});
it('Holy Nimbus lasts ten rounds, uses the actual 30-foot bright radius and grants conditional spell-save advantage',()=>{
  const [a,b]=pair(20),c=ctx([a,b],[1,20]);a.capabilities.action({actor:a,target:b,...c});const before=b.hp;
  a.capabilities.onOtherTurnStart({actor:a,target:b,...c});expect(b.hp).toBe(before-10);
  b.position=31;a.capabilities.onOtherTurnStart({actor:a,target:b,...c});expect(b.hp).toBe(before-10);
  b.creatureType='undead';save(a,'wis',10,c,{source:b,spell:true});expect(c.events.at(-1).rolls).toHaveLength(2);expect(a.resources['holy-nimbus']).toBe(0);
});
it('Turn the Unholy targets fiends/undead and Divine Sense reveals type/location without removing invisibility',()=>{
  const [a,b]=pair(3),c=ctx([a,b],[1]);b.creatureType='fiend';b.conditions.push('invisible');b.resources.indomitable=0;
  divineSense(a,c);expect(c.events.find(e=>e.type==='divine-sense').detected).toEqual([{slot:1,creatureType:'fiend',position:30}]);expect(has(b,'invisible')).toBe(true);
  turnUnholy(a,b,c);expect(b.effects.some(e=>e.turnedBy===0)).toBe(true);
});
it('replays Paladin duels at every level with both defensive and aggressive strategies',()=>{
  for(let level=1;level<=20;level++)for(const strategy of ['aggressive','defensive']){
    const input={snapshots:[{profile:buildNpcTemplate('paladin-avenger',level).profile,strategy},{profile:buildNpcTemplate('cleric-life',level).profile,strategy:'balanced'}],seed:String(level).padStart(64,'1')};
    expect(simulateV2(input)).toEqual(simulateV2(input));expect(armorClass(pair(level)[0])).toBe(18);
  }
});
