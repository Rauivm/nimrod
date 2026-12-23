import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {hitPoints2024,classProgression2024} from '../src/services/arena/rules2024/progression.js';
const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
const classes=c=>(c.arena_source?.items||[]).filter(i=>i.type==='class').map(i=>({id:i.system.identifier,level:i.system.levels,rules:i.system.source?.rules}));
describe('Sanitized regression corpus of the 39 actual projections',()=>{
  it('retains edition, class levels, missing projections, duplicate names as separate IDs and incomplete characters',()=>{
    expect(corpus).toHaveLength(39);expect(new Set(corpus.map(c=>c.id)).size).toBe(39);
    expect(corpus.filter(c=>c.arena_source?.combatSchema===2)).toHaveLength(36);
    expect(corpus.filter(c=>classes(c).some(x=>x.rules==='2024'))).toHaveLength(35);
    expect(corpus.filter(c=>classes(c).length>1)).toHaveLength(8);
    expect(corpus.filter(c=>c.level===0&&classes(c).length===0)).toHaveLength(2);
    expect(corpus[26].id).not.toBe(corpus[27].id);expect(corpus[35].id).not.toBe(corpus[36].id);
  });
  it('verifies actual Fighter HP from the official advancement and Tough without changing any projection',()=>{
    const c=corpus[6],before=structuredClone(c),item=c.arena_source.items.find(i=>i.type==='class');
    const advancement=Object.values(item.system.advancement).find(a=>a.type==='HitPoints');
    const hp=hitPoints2024([{...classes(c)[0],hitPoints:advancement.value}],Math.floor((c.arena_source.system.abilities.con.value-10)/2),{bonusPerLevel:2});
    expect(hp).toBe(c.arena_source.system.attributes.hp.max);expect(hp).toBe(37);expect(c).toEqual(before);
  });
  it('does not invent a first class or raise actual ability scores to make a multiclass eligible',()=>{
    for(const c of corpus.filter(c=>classes(c).length>1))expect(()=>classProgression2024(classes(c))).toThrow('primeira classe');
    const c=corpus[38],before=structuredClone(c),abilities=Object.fromEntries(Object.entries(c.arena_source.system.abilities).map(([k,a])=>[k,a.value]));
    expect(abilities.cha).toBe(10);expect(()=>classProgression2024(classes(c),{primaryClassId:'ranger',abilities})).toThrow('CHA 13');expect(c).toEqual(before);
  });
  it('contains no original character IDs, document owners, book descriptions or external image URLs',()=>{
    const violations=[];
    // Literal ActiveEffect change values are kept, including an invalid short
    // HTML override. Removing them would hide an unsupported mechanic.
    const inspect=v=>{if(Array.isArray(v))return v.forEach(inspect);if(v&&typeof v==='object'){for(const[k,x]of Object.entries(v)){if(['description','biography','ownership','_stats','img','hint'].includes(k))violations.push(k);inspect(x);}}else if(typeof v==='string'&&/^https?:\/\//i.test(v))violations.push('external URL');};
    inspect(corpus);expect(violations).toEqual([]);
  });
});
