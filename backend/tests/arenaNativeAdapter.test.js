import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {templateCatalog} from '../src/services/arena/npcTemplates.js';
import {adaptV2,CLASS_FEATURES} from '../src/services/arena/v2/characterAdapter.js';
import {v2Character} from './arenaV2Fixtures.js';
const data=JSON.parse(readFileSync(new URL('./fixtures/arenaNativeFeatures.json',import.meta.url),'utf8'));
function withNativeFeatures(model,level){
  const f=v2Character(model,level),s=f.character.arena_source;
  for(const ref of data.features){
    const at=CLASS_FEATURES[f.profile.class][ref.id];if(!at||at>level||ref.classId!==f.profile.class&&ref.classId!=='shared-features')continue;
    if(ref.classId==='shared-features'&&!f.profile.styles.includes(ref.id))continue;
    if(f.profile.class==='warlock'&&Object.hasOwn(f.profile.choices,'invocations')&&!f.profile.choices.invocations.includes(ref.id)&&!['fiendish-resilience'].includes(ref.id))continue;
    const item=structuredClone(ref.item);item._id=`native-${ref.id}`;s.items=s.items.filter(i=>i.system?.identifier!==ref.id);s.items.push(item);
    for(const effect of item.effects.filter(e=>e.transfer&&!e.disabled)){
      s.effects.push({...structuredClone(effect),origin:`Actor.synthetic.Item.${item._id}`});
      for(const c of effect.changes){
        if(c.key.startsWith('flags.dnd5e.'))s.combatFlags[c.key.slice(12)]=c.value==='true'?true:c.value==='false'?false:Number(c.value);
        if(c.key.startsWith('system.bonuses.')){const [, ,kind,field]=c.key.split('.');s.system.bonuses[kind]||={};s.system.bonuses[kind][field]=[s.system.bonuses[kind][field],c.value].filter(Boolean).join('+');}
        if(c.key==='system.traits.dr.custom'){s.system.traits.dr||={value:[]};s.system.traits.dr.custom=c.value;}
        if(c.key==='system.traits.ci.value'){s.system.traits.ci||={value:[]};s.system.traits.ci.value.push(c.value);}
      }
    }
  }
  return f;
}
it('accepts actual canonical dnd5e 5.3.2 transferred effects, aliases and prepared bonuses for all 26 models and levels',()=>{
  expect(data.commit).toBe('8e67021c812a60327731dbb6df8c529484c3a3a9');
  for(const model of templateCatalog())for(let level=1;level<=20;level++){
    const f=withNativeFeatures(model.id,level);expect(()=>adaptV2(f.character,f.selection),`${model.id} ${level}`).not.toThrow();
  }
});
it('rejects changed native bonus values and missing/altered transferred effects rather than treating arbitrary formulas as native',()=>{
  for(const mutate of [f=>f.character.arena_source.system.bonuses.mwak.damage='+200',f=>f.character.arena_source.items.find(i=>i.system.identifier==='dueling').effects[0].changes[0].value='+200']){
    const f=withNativeFeatures('paladin-devotion',12);mutate(f);expect(()=>adaptV2(f.character,f.selection)).toThrow();
  }
});
