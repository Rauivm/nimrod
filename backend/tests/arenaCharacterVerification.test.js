import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {inspectCharacterMechanics,verifyDeterministicProfile} from '../src/services/arena/characterVerification.js';
const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
it('inspects all 39 actual sources without writes and enumerates every pending mechanic rather than stopping at edition detection',()=>{
  const before=JSON.stringify(corpus),reports=corpus.map(c=>inspectCharacterMechanics({...c,active:true,dead:false,retired:false}));
  expect(reports).toHaveLength(39);expect(reports.filter(r=>r.status==='awaiting-sync')).toHaveLength(3);expect(reports.filter(r=>r.status==='incomplete')).toHaveLength(2);
  const fighter=reports[6];expect(fighter.classes).toMatchObject([{id:'fighter',level:3,subclass:'champion',rules:'2024'}]);
  expect(fighter.mechanics.find(m=>m.key==='savage-attacker')).toMatchObject({supported:true});expect(fighter.mechanics.find(m=>m.key==='caltrops')).toMatchObject({supported:false,kind:'combat-gear'});
  expect(fighter.status).not.toBe('ready');expect(fighter.simulation).toBeNull();expect(reports[38].classes).toMatchObject([{id:'warlock',level:1},{id:'ranger',level:5}]);
  expect(reports[38].problems.some(p=>p.code==='primary-class-missing')).toBe(true);expect(JSON.stringify(corpus)).toBe(before);
  expect(reports[38].problems.find(p=>p.code==='multiclass-prerequisite').message).toContain('CHA 10');
});
it('keeps duplicate names/IDs separate and blocks unknown transferred effects or classless templates explicitly',()=>{
  const c=structuredClone(corpus[6]);c.arena_source.items.push({_id:'unknown',name:'Unknown override',type:'feat',system:{identifier:'unknown',source:{rules:'2024'}},effects:[{_id:'override',transfer:true,system:{changes:[{key:'hp',value:9999}]}}]});
  const r=inspectCharacterMechanics(c);expect(r.mechanics.some(m=>m.key==='unknown'&&!m.supported)).toBe(true);expect(r.mechanics.some(m=>m.effectId==='override'&&!m.supported)).toBe(true);
  const a=inspectCharacterMechanics(corpus[26]),b=inspectCharacterMechanics(corpus[27]);expect(a.characterId).not.toBe(b.characterId);
  const incomplete=inspectCharacterMechanics(corpus[22]);expect(incomplete.problems.find(p=>p.code==='class-level-missing').action).toContain('não atribuirá valores fictícios');
});
