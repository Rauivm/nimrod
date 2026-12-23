import {describe,it,expect} from 'vitest';
import {buildNpcTemplate,previewNpcBatch,templateCatalog} from '../src/services/arena/npcTemplates.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {matchEngineVersion} from '../src/services/arena/profileValidation.js';
import {CLASS_RULES} from '../src/services/arena/v2/rules.js';

describe('NPC templates share validated player rules',()=>{
  it('builds every declared class/level/loadout with legal fixed HP, category and deterministic replay',()=>{
    for(const t of templateCatalog())for(const level of t.levels){
      const n=buildNpcTemplate(t.id,level),con=Math.floor((n.profile.abilities.con-10)/2),die=CLASS_RULES[t.class].hitDie;expect(n.profile.maxHp).toBe(die+con+(level-1)*(die/2+1+con)+(CLASS_RULES[t.class].extraHpPerLevel||0)*level);expect(n.categories).toEqual([Math.ceil(level/2)]);
      const snapshots=[{profile:n.profile,strategy:n.strategy},{profile:n.profile,strategy:'balanced'}];
      const input={snapshots,seed:'a'.repeat(64),engineVersion:matchEngineVersion(snapshots)};
      expect(simulate(input)).toEqual(simulate(input));
      if(level<=2&&['fighter','barbarian'].includes(t.class))expect(n.profile.abilities).toEqual({str:16,dex:14,con:15,int:9,wis:11,cha:13});
    }
  });
  it('rejects unavailable mechanics and duplicates rather than merely accepting levels',()=>{
    for(const args of [['fighter-bulwark',21],['wizard',1],['fighter-bulwark',1.5],['fighter-bulwark',1,{strategy:'cheat'}]])expect(()=>buildNpcTemplate(...args)).toThrow();
    for(const b of [{templateIds:[],levels:[1]},{templateIds:['fighter-bulwark'],levels:[1,1]},{templateIds:['fighter-bulwark','fighter-bulwark'],levels:[1]}])expect(()=>previewNpcBatch(b)).toThrow();
  });
  it('creates bounded previews independently of supplied profiles or magical advantages',()=>{
    const result=previewNpcBatch({templateIds:templateCatalog().map(t=>t.id),levels:[1,2]});expect(result).toHaveLength(templateCatalog().length*2);
    expect(new Set(result.map(n=>n.templateKey)).size).toBe(result.length);
    expect(result.every(n=>n.profile.unsupported.length===0)).toBe(true);
  });
});
