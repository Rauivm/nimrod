import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {adapt2024} from '../src/services/arena/rules2024/characterAdapter.js';
import {verifyDeterministicProfile} from '../src/services/arena/characterVerification.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {sourceItemSignature} from '../src/services/arena/rules2024/sourceSignature.js';
import {chooseWeapon2024} from '../src/services/arena/rules2024/weaponChoice.js';
import {weaponAttack} from '../src/services/arena/v2/combat.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
const character=()=>structuredClone(corpus[6]);
const select=c=>({weaponItemId:c.arena_source.items.find(i=>i.system.identifier==='greataxe')._id,twoHanded:true,alternativeItemIds:c.arena_source.items.filter(i=>['shortbow','javelin'].includes(i.system.identifier)).map(i=>i._id),masteries:['shortbow','javelin','greataxe']});
it('adapts the actual Fighter 3 projection with independently verified HP37, AC17, confirmed choices and finite inventory',()=>{
  const c=character(),before=structuredClone(c),p=adapt2024(c,select(c));
  expect(p).toMatchObject({format:3,maxHp:37,sourceAc:17,level:3,weapon:'greataxe',twoHanded:true,masteries:['shortbow','javelin','greataxe'],ammunitionPools:{arrow:16,'weapon:javelin':5},consumables:{'potion-of-healing':3,'healers-kit':9,caltrops:1,oil:1,rope:1,torch:10}});
  expect(p.feats).toEqual(['savage-attacker','tough']);expect(p.styles).toEqual(['great-weapon-fighting']);expect(verifyDeterministicProfile(p)).toMatchObject({runs:6,deterministic:true,inputUnchanged:true});expect(c).toEqual(before);
});
it('blocks missing GM choices, wrong HP/AC/proficiency, custom activities and modified permanent effects under known identifiers',()=>{
  const base=character();expect(()=>adapt2024(base,{})).toThrow('arma inicial');expect(()=>adapt2024(base,{...select(base),masteries:undefined})).toThrow('maestria');expect(()=>adapt2024(base,{...select(base),masteries:[]})).toThrow('lista parcial');
  for(const mutate of [
    s=>s.system.attributes.hp.max++,s=>s.system.attributes.ac.value++,s=>s.system.attributes.prof=9,
    s=>{s.items.find(i=>i.system.identifier==='second-wind').system.activities.extra={type:'attack',attack:{bonus:100}};},
    s=>{s.items.find(i=>i.system.identifier==='tough').effects[0].system.changes[0].value=99;},
    s=>{s.items.find(i=>i.system.identifier==='greataxe').system.damage.base.custom.formula='100d12 + @mod';},
    s=>{s.combatFlags.customMacro=true;},
  ]){const c=character();mutate(c.arena_source);expect(()=>adapt2024(c,select(c))).toThrow();}
});
it('does not interpret an intrinsic mastery tag as training and does not turn 2024 data into the historical edition',()=>{
  const c=character();c.arena_source.items.find(i=>i.type==='class').system.source.rules='2014';expect(()=>adapt2024(c,select(c))).toThrow('edições diferentes');
  const other=structuredClone(corpus[37]),p=adapt2024(other,{weaponItemId:other.arena_source.items.find(i=>i.system.identifier==='quarterstaff')._id,twoHanded:true});
  expect(p.classes[0].rules).toBe('2024');expect(p.species).toMatchObject({id:'aarakocra',rules:'2014',book:'MPMM'});expect(p.masteries).toEqual([]);
});
it('ignores cosmetic labels and resource spending in signatures, while retaining uses maxima, activities and effects',()=>{
  const c=character(),item=c.arena_source.items.find(i=>i.system.identifier==='second-wind'),before=sourceItemSignature(item,c.arena_source.items);item.name='A translated label';item.system.uses.spent=1;
  expect(sourceItemSignature(item,c.arena_source.items)).toEqual(before);item.system.uses.max='999';expect(sourceItemSignature(item,c.arena_source.items)).not.toEqual(before);
});
it('matches mechanical definitions independently of Actor and embedded document identifiers',()=>{
  const ids=new Map();let count=0;
  const renamed=JSON.stringify(character()).replace(/document-7-\d+/g,id=>{if(!ids.has(id))ids.set(id,`replaced${String(++count).padStart(8,'0')}`);return ids.get(id);}).replaceAll('regression7','OfficialActor16x');
  const c=JSON.parse(renamed),p=adapt2024(c,select(c));expect(p).toMatchObject({maxHp:37,sourceAc:17,weapon:'greataxe'});
});
it('selects only confirmed ranged alternatives when melee cannot reach, equips within the Attack action and consumes actual arrows',()=>{
  const c=character(),p=adapt2024(c,select(c)),a=createActor2024(p,0,'balanced'),b=createActor2024(p,1,'balanced');b.position=200;
  const events=[],context={actors:[a,b],activeSlot:0,turnId:1,emit:e=>events.push(e),dice:{roll:n=>Math.min(n,15)}};a.resources['heroic-inspiration']=0;b.resources['heroic-inspiration']=0;
  chooseWeapon2024({actor:a,target:b,...context});expect(a.weapon).toBe('shortbow');expect(a.weaponStowed).toBe(true);expect(a.objectInteraction).toBe(0);
  expect(weaponAttack(a,b,context,{reaction:true})).toBe(false);expect(weaponAttack(a,b,{...context,attackAction:true})).toBe(true);expect(a.ammunitionPools.arrow).toBe(15);
  expect(events.find(e=>e.type==='weapon-readied')).toMatchObject({asPartOf:'attack-action'});expect(c).toEqual(character());
});
it('preserves Healer Kit charges and ends at knockout without inventing healing or post-duel stabilization actions',()=>{
  const c=character(),p=adapt2024(c,select(c)),before=structuredClone(p);
  const result=simulate({snapshots:[{profile:p,strategy:'aggressive'},{profile:p,strategy:'balanced'}],engineVersion:'arena-3.0.0',seed:'f'.repeat(64),maxRounds:100});
  expect(result.winner).not.toBeNull();expect(result.events.some(e=>e.item==='healers-kit')).toBe(false);expect(p.consumables['healers-kit']).toBe(9);expect(p).toEqual(before);
});
