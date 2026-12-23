import {describe,it,expect} from 'vitest';
import {automaticCharacterProfile} from '../src/services/arena/automaticApproval.js';
import {profileFromCharacter} from '../src/services/arena/characterAdapter.js';
import {templateCatalog} from '../src/services/arena/npcTemplates.js';
import {v2Character} from './arenaV2Fixtures.js';

export function automaticFixture(model='fighter-bulwark',level=5){
  const f=v2Character(model,level);
  for(const style of f.profile.styles||[])f.character.arena_source.items.push({_id:'style-'+style,type:'feat',name:style,system:{identifier:'fighting-style-'+style,source:{rules:'2014'}}});
  return f;
}
describe('Automatic Arena approval with the same strict manual adapter',()=>{
  it('approves explicit martial and caster loadouts without inventing choices',()=>{
    for(const [model,level] of [['fighter-bulwark',20],['fighter-greatweapon',5],['barbarian-berserker',20],['rogue-duelist',20],['monk-openhand',20],['cleric-life',20],['wizard-guardian',7],['paladin-devotion',20],['bard-satirist',5]]){
      const f=automaticFixture(model,level),actual=automaticCharacterProfile(f.character);
      expect(actual.profile).toEqual(profileFromCharacter(f.character,actual.selection).profile);
      expect(actual.profile.class).toBe(f.profile.class);expect(actual.profile.level).toBe(level);
    }
  });
  it('reuses actual previous GM choices across all 520 validated template/level combinations',()=>{
    let checked=0;
    for(const model of templateCatalog())for(let level=1;level<=20;level++){
      const f=v2Character(model.id,level),manual=profileFromCharacter(f.character,f.selection);
      const a=automaticCharacterProfile(f.character,{profile:manual.profile,selection:f.selection,approved_by:'gm',approval_mode:'manual'});
      expect(a.profile).toEqual(manual.profile);expect(a.sourceHash).toBe(manual.sourceHash);checked++;
    }
    expect(checked).toBe(520);
  });
  it('never certifies missing v2 metadata, unidentified rules, inactive actors or unsupported mechanics',()=>{
    const changes=[f=>delete f.character.arena_source.combatSchema,f=>delete f.character.arena_source.items[0].system.source.rules,f=>f.character.active=false,
      f=>f.character.arena_source.items[0].system.source.rules='2024',f=>f.character.arena_source.system.attributes.ac.value=99,
      f=>f.character.arena_source.system.attributes.prof=9,f=>f.character.arena_source.items.push({type:'feat',name:'Lucky',system:{identifier:'lucky'}}),
      f=>f.character.arena_source.items.push({...f.character.arena_source.items[0],_id:'other-class'})];
    for(const change of changes){const f=automaticFixture();change(f);expect(()=>automaticCharacterProfile(f.character)).toThrow();}
  });
  it('identifies explicit 2024 content without relabeling it or allowing previous GM choices to bypass it',()=>{
    for(const target of ['class','weapon']){
      const f=automaticFixture(),manual=profileFromCharacter(f.character,f.selection);
      f.character.arena_source.items.find(i=>i._id===target).system.source={rules:'2024',book:'PHB 2024'};
      const before=structuredClone(f.character);
      for(const approval of [null,{profile:manual.profile,selection:f.selection,approved_by:'gm',approval_mode:'manual'}]){
        if(target==='class')expect(()=>automaticCharacterProfile(f.character,approval)).toThrow('Mecânicas pendentes');
        else expect(()=>automaticCharacterProfile(f.character,approval)).toThrow('contém regras D&D 2024');
      }
      expect(f.character).toEqual(before);
    }
  });
  it('distinguishes a missing class, unsupported multiclass and genuinely unidentified rule provenance',()=>{
    const empty=automaticFixture();empty.character.arena_source.items=empty.character.arena_source.items.filter(i=>i.type!=='class');
    expect(()=>automaticCharacterProfile(empty.character)).toThrow('não contém uma classe');
    const multi=automaticFixture();multi.character.arena_source.items.push({...structuredClone(multi.character.arena_source.items[0]),_id:'other-class'});
    expect(()=>automaticCharacterProfile(multi.character)).toThrow('Multiclasse ainda não implementada');
    const unknown=automaticFixture();delete unknown.character.arena_source.items[0].system.source.rules;
    expect(()=>automaticCharacterProfile(unknown.character)).toThrow('origem das regras 2014 não está identificada');
  });
  it('leaves missing styles, hands, duplicate armor and unmapped class choices to GM review',()=>{
    for(const model of ['fighter-bulwark','fighter-twinblade','monk-staff','wizard-evoker','ranger-hunter','sorcerer-warder','druid-arctic','warlock-fiend']){
      const f=v2Character(model,7);expect(()=>automaticCharacterProfile(f.character)).toThrow();
    }
    const f=automaticFixture();f.character.arena_source.items.push({...structuredClone(f.character.arena_source.items.find(i=>i._id==='armor')),_id:'other-armor'});
    expect(()=>automaticCharacterProfile(f.character)).toThrow('ambíguo');
  });
  it('does not carry previous choices into a different class or accept a newly incompatible item',()=>{
    const f=automaticFixture(),previous=profileFromCharacter(f.character,f.selection);
    f.character.arena_source.items.find(i=>i._id==='weapon').system.damage.base.denomination=20;
    expect(()=>automaticCharacterProfile(f.character,{profile:previous.profile,selection:f.selection,approved_by:'gm'})).toThrow('Dano');
    const other=v2Character('sorcerer-warder',5);
    expect(()=>automaticCharacterProfile(other.character,{profile:previous.profile,selection:f.selection,approved_by:'gm'})).toThrow();
  });
});
