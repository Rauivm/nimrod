import {it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {buildNpcTemplate,templateCatalog,previewNpcBatch} from '../src/services/arena/npcTemplates.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {ENGINE_2024,RULES_2024} from '../src/services/arena/rules2024/progression.js';
import {matchRulesVersion,compatibleEditions,matchEngineVersion,validateCombatProfile} from '../src/services/arena/profileValidation.js';
import {verifyDeterministicProfile} from '../src/services/arena/profileVerification.js';
import {canonical} from '../src/services/arena/canonical.js';
it('adds explicit 2024 templates without altering the 26 historical templates or their version keys',()=>{
  expect(templateCatalog()).toHaveLength(26);expect(templateCatalog({include2024:true})).toHaveLength(38);
  const template=templateCatalog({include2024:true}).find(t=>t.id==='fighter-champion-2024');expect(template.rules).toBe(RULES_2024);expect(template.levels).toHaveLength(20);
  for(let level=1;level<=20;level++){
    const npc=buildNpcTemplate(template.id,level);expect(npc.profile.format).toBe(3);expect(npc.templateKey).toBe(`srd-2024-v1:${template.id}:${level}`);
    const snapshots=[{profile:npc.profile,strategy:'aggressive'},{profile:npc.profile,strategy:'defensive'}];expect(matchEngineVersion(snapshots)).toBe(ENGINE_2024);expect(matchRulesVersion(snapshots)).toBe(RULES_2024);
    const input={snapshots,engineVersion:ENGINE_2024,seed:createHash('sha256').update(`2024-npc-${level}`).digest('hex'),maxRounds:20};const result=simulate(input);expect(result).toEqual(simulate(input));
    const old=buildNpcTemplate('fighter-bulwark',level);expect(compatibleEditions(npc.profile,old.profile)).toBe(false);expect(old.templateKey).toContain('srd-2014-v1:');
  }
});
it('keeps exact levels and edition boundaries explicit while preserving explicit legacy format1',()=>{
  const old=buildNpcTemplate('fighter-bulwark',2).profile,modern=buildNpcTemplate('fighter-champion-2024',2).profile;
  expect(validateCombatProfile({...old,format:1})).toEqual(old);expect(matchEngineVersion([{profile:{...old,format:1}},{profile:old}])).toBe('arena-1.0.0');
  expect(()=>matchRulesVersion([{profile:old},{profile:modern}])).toThrow('edições');expect(()=>simulate({snapshots:[{profile:modern,strategy:'balanced'},{profile:buildNpcTemplate('fighter-champion-2024',3).profile,strategy:'balanced'}],engineVersion:ENGINE_2024,seed:'a'.repeat(64)})).toThrow('Exact level');
  expect(previewNpcBatch({templateIds:['fighter-champion-2024'],levels:[2,3]}).map(n=>n.profile.level)).toEqual([2,3]);
});
it('keeps validation probes stable after JSONB-like key reordering',()=>{
  const p=buildNpcTemplate('fighter-champion-2024',3).profile;expect(verifyDeterministicProfile(p)).toEqual(verifyDeterministicProfile(canonical(p)));
});
it('accepts the full catalog selected by the GM generator without exceeding its explicit batch bounds',()=>{
  const templateIds=templateCatalog({include2024:true}).map(t=>t.id),levels=Array.from({length:20},(_,n)=>n+1),batch=previewNpcBatch({templateIds,levels});expect(batch).toHaveLength(760);expect(new Set(batch.map(n=>n.templateKey)).size).toBe(760);
});
it('builds and actually executes every new class template at all twenty levels without editing the template profile',()=>{
  const templates=templateCatalog({include2024:true}).filter(t=>t.rules===RULES_2024);
  expect(new Set(templates.map(t=>t.class)).size).toBe(12);
  for(const t of templates)for(let level=1;level<=20;level++){
    const npc=buildNpcTemplate(t.id,level),before=structuredClone(npc.profile),opponent=buildNpcTemplate('fighter-champion-2024',level);
    const result=simulate({snapshots:[{profile:npc.profile,strategy:npc.strategy},{profile:opponent.profile,strategy:'aggressive'}],engineVersion:ENGINE_2024,seed:createHash('sha256').update(`class-template:${t.id}:${level}`).digest('hex'),maxRounds:25});
    expect(result.remainingHp.every(Number.isFinite),`${t.id}/${level}`).toBe(true);expect(npc.profile).toEqual(before);
  }
});
