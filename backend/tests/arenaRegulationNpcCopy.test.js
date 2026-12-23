import {describe,it,expect} from 'vitest';
import {buildRegulationProfile,regulationProfileFromNpc} from '../src/services/arena/regulation/profile.js';
import {REGULATION_CLASSES} from '../src/services/arena/regulation/constants.js';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';

const npc=(classes=[{id:'fighter',level:6,rules:'2024',book:'SRD',subclass:''}],initialClassId=classes[0].id)=>{
  const id='synthetic-test-npc',name='TESTE · Cópia';
  return {id,name,profile:buildRegulationProfile({name,level:classes.reduce((n,c)=>n+c.level,0),classes,initialClassId,origin:{kind:'npc',id}})};
};

describe('Strict NPC copies for regulation test brackets',()=>{
  it('accepts complete copies of each of the twelve classes at every level',()=>{
    for(const id of REGULATION_CLASSES)for(let level=1;level<=20;level++){
      const copy=npc([{id,level,rules:'2024',book:'SRD',subclass:''}]);
      expect(regulationProfileFromNpc(copy)).toEqual(copy.profile);
    }
  },30000);
  it('preserves mixed-edition multiclass identity, initial class and exclusion from the Fighter HP bonus',()=>{
    const copy=npc([{id:'fighter',level:5,rules:'2014',book:'SRD',subclass:''},{id:'wizard',level:1,rules:'2024',book:'SRD',subclass:''}],'wizard');
    const p=regulationProfileFromNpc(copy);
    expect(p.identity.initialClassId).toBe('wizard');
    expect(p.classes.map(c=>c.rules)).toEqual(['2014','2024']);
    expect(p.hpBonus).toBe(0);expect(p.maxHp).toBe(66);
    expect(regulationProfileFromNpc(npc()).hpBonus).toBe(3);
  });
  it('rejects edited stats and profiles bound to another NPC or name',()=>{
    const copy=npc(),edited=structuredClone(copy);edited.profile.maxHp++;
    expect(()=>regulationProfileFromNpc(edited)).toThrow('diverge');
    expect(()=>regulationProfileFromNpc({...copy,id:'another-npc'})).toThrow('identidade');
    expect(()=>regulationProfileFromNpc({...copy,name:'another-name'})).toThrow('identidade');
  });
  it('rejects a Foundry profile used directly as an NPC copy',()=>{
    const copy=npc();copy.profile=buildRegulationProfile({...copy.profile.identity,origin:{kind:'foundry',id:'character',actorId:'actor',worldId:'world'}});
    expect(()=>regulationProfileFromNpc(copy)).toThrow('identidade');
  });
  it('continues adapting existing official NPC templates',()=>{
    for(const id of ['fighter-bulwark','fighter-champion-2024']){
      const model=buildNpcTemplate(id,6),p=regulationProfileFromNpc({id,name:model.name,profile:model.profile});
      expect(p.level).toBe(6);expect(p.identity.origin).toEqual({kind:'npc',id});expect(p.hpBonus).toBe(3);
    }
  });
});
