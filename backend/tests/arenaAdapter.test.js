import {it,expect} from 'vitest';
import { profileFromCharacter,eligibleProfile,sourceHash } from '../src/services/arena/characterAdapter.js';
import { profile,source,selection } from './arenaFixtures.js';
const character=()=>({id:'synthetic',name:'Test Fighter',level:1,arena_source:source(),active:true,dead:false,retired:false});
it.each(['5.3.0','5.3.2'])('adapts verified dnd5e %s 2014 fields and neutral FormulaField values, retaining 2024/magic rejection',version=>{
  const c=character();c.arena_source.systemVersion=version;
  c.arena_source.system.attributes={...c.arena_source.system.attributes,init:{ability:'',bonus:'0'},ac:{value:19},prof:2,exhaustion:0};
  c.arena_source.items[1].system.magicalBonus='0';
  c.arena_source.items[2].system.armor.magicalBonus='0';
  expect(profileFromCharacter(c,selection).profile).toEqual(profile());
  c.arena_source.items[0].system.source.rules='2024';expect(()=>profileFromCharacter(c,selection)).toThrow('2024');
  c.arena_source.items[0].system.source.rules='2014';c.arena_source.items[1].system.magicalBonus='1';expect(()=>profileFromCharacter(c,selection)).toThrow('Modificadores');
  c.arena_source.items[1].system.magicalBonus='0';c.arena_source.system.attributes.init.bonus='1';expect(()=>profileFromCharacter(c,selection)).toThrow('iniciativa');
});
it('adapts versioned dnd5e 4 damage.base, real IDs and SRD equipment',()=>{
  const c=character(),a=profileFromCharacter(c,selection);expect(a.profile).toEqual(profile());expect(a.sourceHash).toBe(sourceHash(c.arena_source));
  expect(eligibleProfile(c,{profile:a.profile,source_hash:a.sourceHash})).toEqual(a.profile);
});
it('supports the version 3 damage.parts contract without guessing a missing formula',()=>{
  const c=character();c.arena_source.systemVersion='3.3.1';c.arena_source.items[1].system.damage={parts:[['1d8','slashing']]};
  expect(profileFromCharacter(c,selection).profile.weapon).toBe('longsword');
  c.arena_source.items[1].system.damage.parts[0][0]='1d8 + 9';expect(()=>profileFromCharacter(c,selection)).toThrow('Dano');
});
it('blocks missing metadata, unknown versions, 2024, multiclass, feats, spells and active effects',()=>{
  const mutations=[c=>c.arena_source=null,c=>c.arena_source.systemVersion='5.0.0',c=>c.arena_source.items[0].system.source.rules='2024',c=>c.arena_source.items.push({...c.arena_source.items[0],_id:'other'}),c=>c.arena_source.items.push({_id:'feat',name:'Lucky',type:'feat'}),c=>c.arena_source.items.push({_id:'spell',name:'Shield',type:'spell'}),c=>c.arena_source.effects.push({disabled:false})];
  for(const mutate of mutations){const c=character();mutate(c);expect(()=>profileFromCharacter(c,selection)).toThrow();}
});
it('invalidates changed snapshots/levels, blocks wrong hands and never accepts invented items',()=>{
  const c=character(),a=profileFromCharacter(c,selection),approval={profile:a.profile,source_hash:a.sourceHash};
  c.arena_source.system.abilities.str.value=18;expect(()=>eligibleProfile(c,approval)).toThrow('revisão');
  expect(()=>profileFromCharacter(character(),{...selection,weaponItemId:'invented'})).toThrow();
  expect(()=>profileFromCharacter(character(),{...selection,armorItemId:'shield'})).toThrow();
  expect(()=>profileFromCharacter(character(),{...selection,twoHanded:true})).toThrow('Duas mãos');
});
it('recognizes the official plate-armor identifier and rejects altered activity, magical armor and custom damage',()=>{
  const c=character();c.arena_source.items[2].system.identifier='plate-armor';c.arena_source.items[2].system.armor.value=18;c.arena_source.items[2].system.armor.dex=0;
  expect(profileFromCharacter(c,selection).profile.armor).toBe('plate');
  c.arena_source.items[2].system.armor.magicalBonus=1;expect(()=>profileFromCharacter(c,selection)).toThrow('mágico');
  c.arena_source.items[2].system.armor.magicalBonus=0;c.arena_source.items[1].system.damage.base.bonus='1d6';expect(()=>profileFromCharacter(c,selection)).toThrow('Modificadores');
  c.arena_source.items[1].system.damage.base.bonus='';c.arena_source.items[1].system.activities={attack:{type:'attack',damage:{includeBase:true,parts:[{}]}}};expect(()=>profileFromCharacter(c,selection)).toThrow('Atividade');
});
it('supports official automatic versatile damage, while blocking missing properties or altered critical thresholds',()=>{
  const c=character(),sel={...selection,shieldItemId:null,twoHanded:true};c.arena_source.items=c.arena_source.items.filter(i=>i._id!=='shield');
  c.arena_source.items[1].system.damage.versatile={number:null,denomination:0,bonus:'',types:[],custom:{enabled:false},scaling:{mode:''}};
  expect(profileFromCharacter(c,sel).profile.twoHanded).toBe(true);
  c.arena_source.items[1].system.activities={attack:{type:'attack',attack:{critical:{threshold:19}}}};expect(()=>profileFromCharacter(c,sel)).toThrow('Atividade');
  c.arena_source.items[1].system.activities={};c.arena_source.items[1].system.properties=[];expect(()=>profileFromCharacter(c,sel)).toThrow('Propriedades');
});
