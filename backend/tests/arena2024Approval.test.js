import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {automaticCharacterProfile} from '../src/services/arena/automaticApproval.js';
import {eligibleProfile,combatSourceHash} from '../src/services/arena/characterAdapter.js';
import {inspectCharacterMechanics} from '../src/services/arena/characterVerification.js';
import {ENGINE_2024,RULES_2024} from '../src/services/arena/rules2024/progression.js';
const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
function candidate(index=6){
  const character=structuredClone(corpus[index]),items=character.arena_source.items;
  const selection={rules:RULES_2024,engineVersion:ENGINE_2024,weaponItemId:items.find(i=>i.system.identifier===(index===6?'greataxe':'quarterstaff'))._id,twoHanded:true,
    ...(index===6?{masteries:['shortbow','javelin','greataxe'],alternativeItemIds:items.filter(i=>['shortbow','javelin'].includes(i.system.identifier)).map(i=>i._id)}:{})};
  return {character,selection};
}
it('automatically certifies only fully adapted sources with evidenced choices and a proof bound to source/profile/selection',()=>{
  for(const index of [6,37]){
    const {character,selection}=candidate(index),before=structuredClone(character),adapted=automaticCharacterProfile(character,null,{selection});
    expect(adapted.profile.format).toBe(3);expect(adapted.validation).toMatchObject({deterministic:true,inputUnchanged:true,runs:6,sourceHash:adapted.sourceHash});
    const approval={profile:adapted.profile,source_hash:adapted.sourceHash,selection:adapted.selection,validation:adapted.validation};
    expect(eligibleProfile(character,approval).weapon).toBe(adapted.profile.weapon);
    for(const mutate of [a=>a.profile.name='Different stored profile',a=>a.selection.twoHanded=false,a=>a.validation=null]){
      const invalid=structuredClone(approval);mutate(invalid);expect(()=>eligibleProfile(character,invalid)).toThrow('validação determinística');
    }
    expect(character).toEqual(before);
  }
});
it('keeps missing choices and unsupported editions/features blocked, with no manufactured approval',()=>{
  const {character,selection}=candidate();expect(()=>automaticCharacterProfile(character)).toThrow('arma inicial');
  character.arena_source.items.push({_id:'custom',name:'Custom power',type:'feat',system:{identifier:'custom-power',source:{rules:'2024',book:'Custom'}}});
  expect(()=>automaticCharacterProfile(character,null,{selection})).toThrow('Mecânicas pendentes');
  expect(inspectCharacterMechanics(character,{selection}).status).toBe('unsupported-mechanic');
});
it('preserves historic hashes for additive originalClass metadata, while v3 keeps consumable charges and first-class evidence significant',()=>{
  const {character}=candidate(),s=character.arena_source,before2=combatSourceHash(s,2),before3=combatSourceHash(s,3);
  s.system.details.originalClass='official-first-class';expect(combatSourceHash(s,2)).toBe(before2);expect(combatSourceHash(s,3)).not.toBe(before3);
  const baseline=combatSourceHash(s,3);s.items.find(i=>i.system.identifier==='second-wind').system.uses.spent=1;expect(combatSourceHash(s,3)).toBe(baseline);
  s.items.find(i=>i.system.identifier==='healers-kit').system.uses.spent++;expect(combatSourceHash(s,3)).not.toBe(baseline);
});
it('reports a character ready only after adaptation and six deterministic probes, without changing the input or reinterpreting its species',()=>{
  for(const index of [6,37]){
    const {character,selection}=candidate(index),before=structuredClone(character),report=inspectCharacterMechanics(character,{selection});
    expect(report.status).toBe('ready');expect(report.simulation.runs).toBe(6);expect(report.mechanics.every(m=>m.supported)).toBe(true);expect(character).toEqual(before);
  }
});
