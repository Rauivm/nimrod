import {it,expect} from 'vitest';
import {profileFromCharacter,eligibleProfile,sourceHash,combatSourceHash} from '../src/services/arena/characterAdapter.js';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {source,selection} from './arenaFixtures.js';
import {adaptV2} from '../src/services/arena/v2/characterAdapter.js';
import {armorClass} from '../src/services/arena/v2/rules.js';
import {v2Character} from './arenaV2Fixtures.js';

function character(level=20){
  const p=buildNpcTemplate('fighter-bulwark',level).profile,s=source(p);
  s.combatSchema=2;s.system.attributes.movement={walk:30,units:'ft'};
  s.system.attributes.prof=2+Math.floor((level-1)/4);
  s.system.attributes.ac={value:level<=2?19:armorClass(p)};
  if(level>=3)s.items.push({_id:'champion',type:'subclass',name:'Champion',system:{identifier:'champion',classIdentifier:'fighter',source:{rules:'2014'}}});
  return {id:'test',name:'Champion',level,arena_source:s,active:true,dead:false,retired:false};
}
const select=level=>({...selection,engineVersion:'arena-2.0.0',secondaryStyle:level>=10?'dueling':null});
it('adapts explicit 2014 Champion classes 1–20 from synchronized schema v2 with exact proficiency and HP',()=>{
  for(let level=1;level<=20;level++){
    const c=character(level),a=profileFromCharacter(c,select(level));expect(a.profile.level).toBe(level);expect(a.profile.format).toBe(2);
    expect(a.sourceHash).toBe(sourceHash(c.arena_source));expect(eligibleProfile(c,{profile:a.profile,source_hash:a.sourceHash})).toEqual(a.profile);
  }
});
it('fails closed on unsynchronized movement, subclasses, 2024, feats, spells, effects and unaccounted bonuses',()=>{
  const mutations=[c=>delete c.arena_source.combatSchema,c=>c.arena_source.system.attributes.movement.walk=60,c=>c.arena_source.items[0].system.source.rules='2024',c=>c.arena_source.items.find(i=>i.type==='subclass').system.identifier='battle-master',c=>c.arena_source.items.push({type:'feat',name:'Lucky',system:{identifier:'lucky'}}),c=>c.arena_source.items.push({type:'spell',name:'Fireball'}),c=>c.arena_source.effects=[{disabled:false}],c=>c.arena_source.system.attributes.prof=2];
  for(const mutate of mutations){const c=character();mutate(c);expect(()=>profileFromCharacter(c,select(20))).toThrow();}
});
it('preserves legacy source hashes across additive sync metadata while v2 detects new combat changes',()=>{
  const old=source(),hash=sourceHash(old),next=structuredClone(old);next.combatSchema=2;next.system.attributes.movement={walk:30};next.system.spells={};next.system.resources={};next.system.details={race:'Human'};
  expect(combatSourceHash(next)).toBe(hash);expect(combatSourceHash(next,2)).not.toBe(hash);
  const c={id:'test',name:'Test Fighter',level:1,arena_source:next,active:true},approved=profileFromCharacter({...c,arena_source:old},selection);
  expect(()=>eligibleProfile(c,{profile:approved.profile,source_hash:hash})).not.toThrow();
  next.system.abilities.str.value=18;expect(combatSourceHash(next)).not.toBe(hash);
});
it('keeps fully-rested v2 approvals across spent campaign resources while detecting preparation, maxima and components',()=>{
  const f=v2Character('wizard-evoker',7),s=f.character.arena_source;
  s.items[0].system.uses={max:1,spent:0};
  const a=profileFromCharacter(f.character,f.selection);
  s.system.spells.spell1.value=0;s.items[0].system.uses.spent=1;
  expect(combatSourceHash(s,2)).toBe(a.sourceHash);
  expect(eligibleProfile(f.character,{profile:a.profile,source_hash:a.sourceHash})).toEqual(a.profile);
  s.system.spells.spell1.max=99;expect(combatSourceHash(s,2)).not.toBe(a.sourceHash);
});
it('adapts every implemented class, level and canonical loadout using current Foundry fields',()=>{
  for(const model of ['fighter-bulwark','fighter-twinblade','barbarian-berserker','barbarian-warden','rogue-duelist','rogue-archer','monk-openhand','monk-staff','wizard-evoker','cleric-life'])for(let level=1;level<=20;level++){
    const f=v2Character(model,level),a=profileFromCharacter(f.character,f.selection);
    expect(a.profile.class).toBe(f.profile.class);expect(a.profile.maxHp).toBe(f.profile.maxHp);expect(a.profile.abilities).toEqual(f.profile.abilities);
  }
});
it('recognizes exact official transferred effects and rejects altered values, provenance and extra changes',()=>{
  const f=v2Character('barbarian-berserker',5),effect={transfer:true,disabled:false,changes:[{key:'system.attributes.movement.walk',mode:2,value:'10'}]};
  f.character.arena_source.items.push({_id:'fast',name:'Fast Movement',type:'feat',system:{identifier:'fast-movement',source:{rules:'2014'}},effects:[effect]});
  expect(()=>profileFromCharacter(f.character,f.selection)).not.toThrow();effect.changes[0].value='99';expect(()=>profileFromCharacter(f.character,f.selection)).toThrow('efeito ativo');
});

it('rejects condition immunities and permanent damage traits without a validated origin',()=>{
  for(const key of ['ci','dr','di','dv']){const f=v2Character('fighter-bulwark',5);f.character.arena_source.system.traits||={};f.character.arena_source.system.traits[key]={value:[key==='ci'?'stunned':'fire']};expect(()=>adaptV2(f.character,f.selection)).toThrow();}
});
