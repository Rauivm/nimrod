import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {sourceSubclassId2024,sourceFeatureId2024} from '../src/services/arena/rules2024/classCatalog.js';
import {mechanicalManifest2024} from '../src/services/arena/rules2024/manifest.js';
import {adapt2024} from '../src/services/arena/rules2024/characterAdapter.js';
import {validateSourceItem2024} from '../src/services/arena/rules2024/sourceValidation.js';
const item=(identifier,rules='2024',book='PHB 2024')=>({system:{identifier,source:{rules,book}}});
it('binds the explicit same-edition source identifiers without aliasing another class, edition or book',()=>{
  expect(sourceSubclassId2024('barbarian',item('path-of-the-berserker'))).toBe('berserker');expect(sourceSubclassId2024('sorcerer',item('draconic-sorcery'))).toBe('draconic');
  expect(sourceSubclassId2024('warlock',item('fiend-patron'))).toBe('fiend');expect(sourceSubclassId2024('wizard',item('draconic-sorcery'))).toBe('draconic-sorcery');
  expect(sourceSubclassId2024('barbarian',item('path-of-the-berserker','2014'))).toBe('path-of-the-berserker');expect(sourceSubclassId2024('barbarian',item('path-of-the-berserker','2024','Other Book'))).toBe('path-of-the-berserker');
  expect(sourceFeatureId2024(item('divine-order-protector'))).toBe('protector');expect(sourceFeatureId2024(item('primal-order-magician'))).toBe('magician');expect(sourceFeatureId2024(item('primal-order-magician','2014'))).toBe('primal-order-magician');
});
it('recognizes the real imported identifiers while preserving the exact source and all structural admission gates',()=>{
  const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
  for(const [classId,raw,canonical]of [['barbarian','path-of-the-berserker','berserker'],['sorcerer','draconic-sorcery','draconic']]){
    const c=structuredClone(corpus.find(c=>c.arena_source?.items.some(i=>i.type==='subclass'&&i.system.identifier===raw))),before=structuredClone(c),manifest=mechanicalManifest2024(c);
    expect(manifest.classes.find(c=>c.id===classId)).toMatchObject({subclass:canonical,sourceSubclass:raw});expect(manifest.mechanics.find(m=>m.kind==='subclass'&&m.key===raw)).toMatchObject({supported:true,definitionRequiresValidation:true});
    const subclass=c.arena_source.items.find(i=>i.type==='subclass'&&i.system.identifier===raw);expect(()=>validateSourceItem2024(subclass,c.arena_source.items)).toThrow('Estrutura mecânica');expect(()=>adapt2024(c,{})).toThrow();expect(c).toEqual(before);
  }
});
it('leaves unknown subclass identifiers and unimplemented metamagic choices blocked',()=>{
  const c={level:3,arena_source:{items:[{_id:'class',type:'class',system:{identifier:'sorcerer',levels:3,source:{rules:'2024',book:'PHB 2024'}}},{_id:'subclass',type:'subclass',system:{identifier:'made-up-dragon',classIdentifier:'sorcerer',source:{rules:'2024',book:'PHB 2024'}}},{_id:'choice',type:'feat',system:{identifier:'metamagic-unknown',source:{rules:'2024',book:'PHB 2024'}}}]}};
  const m=mechanicalManifest2024(c);expect(m.mechanics.filter(m=>['class','subclass','feature'].includes(m.kind)).every(m=>!m.supported)).toBe(true);
});
