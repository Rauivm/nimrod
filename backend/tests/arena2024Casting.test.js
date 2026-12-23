import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {allClassProfile} from './arena2024AllClassFixtures.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {cast2024,payment2024,spellDc2024} from '../src/services/arena/rules2024/casting.js';
import {SPELLS_2024} from '../src/services/arena/rules2024/spellCatalog.js';
import {damageGroup,weaponAttack,has} from '../src/services/arena/v2/combat.js';
const actor=(id,level,options={})=>createActor2024(validateProfile2024(allClassProfile(id,level,options)),0,'aggressive');
function context(a,b,{roll=2,activeSlot=a.slot,turnId=1}={}){a.slot=0;b.slot=1;a.team=0;b.team=1;a.position=0;b.position=5;a.objectInteraction=1;b.objectInteraction=1;const events=[];return {actors:[a,b],round:1,turnId,activeSlot,dice:{roll:n=>Math.min(n,roll)},events,emit:e=>events.push(e)};}
it('uses an independent 2024 catalog whose levels, class lists and components match official SRD metadata',()=>{
  const reference=JSON.parse(readFileSync(new URL('../src/services/arena/rules2024/data/spellMetadata.json',import.meta.url))).spells;
  expect(Object.keys(SPELLS_2024).sort()).toEqual(Object.keys(reference).sort());
  for(const [id,spec]of Object.entries(SPELLS_2024)){const r=reference[id];expect(spec.level,id).toBe(r.level);expect([...spec.classes].sort(),id).toEqual([...r.classes].sort());expect([...spec.components].sort(),id).toEqual([...r.components].sort());}
});
it('heals with 2024 Healing Word dice and Life bonuses, using a bonus action and one actual slot',()=>{
  const a=actor('cleric',3,{spells:[{id:'healing-word',classId:'cleric'}]}),b=actor('fighter',3),c=context(a,b);a.hp=1;
  const slots=a.spellcasting.slots[1];cast2024(a,a.spells[0],a,c);
  // 2d4 (2 + 2), WIS +3, Disciple of Life +3.
  expect(a.hp).toBe(11);expect(a.bonus).toBe(0);expect(a.action).toBe(1);expect(a.spellcasting.slots[1]).toBe(slots-1);
  expect(c.events.find(e=>e.type==='spell-healing-dice')).toMatchObject({rolls:[2,2],sides:4,bonus:3});
});
it('charges multiclass ordinary/pact slots once per turn, while retaining separate abilities and allowing cantrips',()=>{
  const classes=[{id:'wizard',level:1,rules:'2024',hitPoints:{1:'max'}},{id:'warlock',level:1,rules:'2024',hitPoints:{1:'avg'}}];
  const a=actor('wizard',2,{classes,spells:[{id:'magic-missile',classId:'wizard'},{id:'hex',classId:'warlock'},{id:'eldritch-blast',classId:'warlock'}]}),b=actor('fighter',2),c=context(a,b);
  a.abilities.int=18;a.abilities.cha=14;expect(spellDc2024(a,'wizard')).toBe(14);expect(spellDc2024(a,'warlock')).toBe(12);
  expect(a.spellcasting.slots[1]).toBe(2);expect(a.spellcasting.pact.uses).toBe(1);
  cast2024(a,a.spells[1],b,c);expect(a.spellcasting.pact.uses).toBe(0);expect(payment2024(a,a.spells[0],c)).toBeNull();
  expect(payment2024(a,a.spells[2],c)).toMatchObject({kind:'cantrip'});cast2024(a,a.spells[2],b,c);expect(a.spellcasting.slots[1]).toBe(2);
});
it('uses a Constitution Counterspell save and retains the interrupted slot while spending both actions correctly',()=>{
  const a=actor('wizard',5,{spells:[{id:'fireball',classId:'wizard'}]}),b=actor('wizard',5,{spells:[{id:'counterspell',classId:'wizard'}]}),c=context(a,b,{roll:1});
  const aSlots=[...a.spellcasting.slots],bSlots=[...b.spellcasting.slots];
  expect(cast2024(a,a.spells[0],b,c)).toMatchObject({cast:true,countered:true});expect(a.spellcasting.slots).toEqual(aSlots);expect(a.action).toBe(0);expect(b.reaction).toBe(0);expect(b.spellcasting.slots[3]).toBe(bSlots[3]-1);
  expect(c.events.find(e=>e.type==='saving-throw'&&e.reason==='counterspell')).toMatchObject({actor:0,ability:'con',success:false});expect(c.events.some(e=>e.type==='spell-damage-dice')).toBe(false);
});
it('requires a hit trigger and a bonus action for Divine Smite, including unarmed critical damage',()=>{
  const a=actor('paladin',2),b=actor('fighter',2),c=context(a,b,{roll:3});
  expect(()=>cast2024(a,{id:'divine-smite',classId:'paladin'},b,c,{feature:true,free:true})).toThrow('Gatilho');
  cast2024(a,{id:'divine-smite',classId:'paladin'},b,c,{feature:true,free:true,trigger:{attack:{weapon:'unarmed',ranged:false},critical:true}});
  expect(a.bonus).toBe(0);expect(c.events.find(e=>e.type==='divine-smite').rolls).toEqual([3,3,3,3]);
  expect(()=>cast2024(a,{id:'divine-smite',classId:'paladin'},b,c,{feature:true,free:true,trigger:{attack:{ranged:false}}})).toThrow('indisponíveis');
});
it('keeps Hunter’s Mark concentration through damage only at Ranger 13, with Force damage on hits',()=>{
  const a=actor('ranger',13),b=actor('fighter',13),c=context(a,b);
  cast2024(a,{id:'hunters-mark',classId:'ranger'},b,c,{feature:true,free:true});
  damageGroup(a,[{raw:5,type:'fire'}],c,{source:1});expect(a.concentration?.id).toBe('hunters-mark');expect(c.events.some(e=>e.reason==='concentration')).toBe(false);
  a.bonus=1;weaponAttack(a,b,{...c,dice:{roll:n=>n===20?19:2}});expect(c.events.some(e=>e.type==='mark-damage')).toBe(true);expect(c.events.some(e=>e.type==='damage'&&e.damageType==='force')).toBe(true);
});
it('does not let a free spell, invented spell, subclass, unknown class options or untrained armor bypass validation',()=>{
  expect(()=>validateProfile2024(allClassProfile('wizard',1,{spells:[{id:'fireball',classId:'wizard'}]}))).toThrow('Nível');
  expect(()=>validateProfile2024(allClassProfile('wizard',5,{spells:[{id:'fireball',classId:'wizard',free:true}]}))).toThrow('origem');
  expect(()=>validateProfile2024(allClassProfile('wizard',1,{classOptions:{wizard:{attackBonus:99}}}))).toThrow('origem');
  expect(()=>validateProfile2024(allClassProfile('wizard',1,{armor:'plate',sourceAc:18}))).toThrow('treinamento');
});
