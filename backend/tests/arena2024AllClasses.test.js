import {it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {allClassProfile} from './arena2024AllClassFixtures.js';
import {CLASS_SUBCLASSES_2024} from '../src/services/arena/rules2024/classCatalog.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {ENGINE_2024} from '../src/services/arena/rules2024/progression.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
const seed=text=>createHash('sha256').update(text).digest('hex');
for(const id of Object.keys(CLASS_SUBCLASSES_2024))it(`executes ${id} at all twenty class levels reproducibly, without modifying the official profile`,()=>{
  for(let level=1;level<=20;level++){
    const profile=allClassProfile(id,level),before=structuredClone(profile),input={engineVersion:ENGINE_2024,seed:seed(`${id}-${level}`),maxRounds:15,snapshots:[{profile,strategy:'aggressive'},{profile:allClassProfile('fighter',level),strategy:'balanced'}]};
    const result=simulate(input);expect(result).toEqual(simulate(input));expect(profile).toEqual(before);
    expect(result.events.some(e=>e.type==='attack'||e.type==='spell-cast')).toBe(true);expect(result.remainingHp.every(Number.isFinite)).toBe(true);
    for(const e of result.events)if(e.type==='initiative')expect(Number.isFinite(e.total)).toBe(true);
  }
});
it('composes all legal two-class pairs, using their own levels and first-class saves',()=>{
  const ids=Object.keys(CLASS_SUBCLASSES_2024);
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
    const classes=[{id:ids[i],level:1,rules:'2024',hitPoints:{1:'max'}},{id:ids[j],level:1,rules:'2024',hitPoints:{1:'avg'}}];
    const profile=allClassProfile(ids[i],2,{classes}),actor=createActor2024(validateProfile2024(profile),0,'balanced');
    expect(actor.progression.levels).toEqual({[ids[i]]:1,[ids[j]]:1});
    const result=simulate({engineVersion:ENGINE_2024,seed:seed(ids[i]+ids[j]),maxRounds:10,snapshots:[{profile,strategy:'balanced'},{profile:allClassProfile('fighter',2),strategy:'aggressive'}]});expect(result.remainingHp.every(Number.isFinite)).toBe(true);
  }
});
it('does not accept an arbitrary subclass as a supported class package',()=>{for(const id of Object.keys(CLASS_SUBCLASSES_2024)){const p=allClassProfile(id);p.classes[0].subclass='invented';expect(()=>validateProfile2024(p)).toThrow('Subclasse');}});
it('composes all sixty-six two-class pairs at 10/10 with class features, spells and finite resources',()=>{
  const ids=Object.keys(CLASS_SUBCLASSES_2024);
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
    const classes=[ids[i],ids[j]].map((id,n)=>({id,level:10,rules:'2024',subclass:CLASS_SUBCLASSES_2024[id][0],hitPoints:Object.fromEntries(Array.from({length:10},(_,level)=>[level+1,n===0&&level===0?'max':'avg']))}));
    const profile=allClassProfile(ids[i],20,{classes}),before=structuredClone(profile),input={engineVersion:ENGINE_2024,seed:seed(`high-${ids[i]}-${ids[j]}`),maxRounds:20,snapshots:[{profile,strategy:'balanced'},{profile:allClassProfile('fighter',20),strategy:'aggressive'}]};
    const result=simulate(input);expect(result).toEqual(simulate(input));expect(result.remainingHp.every(Number.isFinite)).toBe(true);expect(profile).toEqual(before);
  }
});
it('requires explicit subclass choices instead of silently inventing land, prey, defense, element or resistance',()=>{
  for(const [id,level,key]of [['druid',3,'land'],['ranger',7,'prey'],['ranger',7,'defense'],['sorcerer',6,'element'],['warlock',10,'resistance']]){
    const p=allClassProfile(id,level);expect(()=>validateProfile2024(p)).not.toThrow();delete p.classOptions[id][key];expect(()=>validateProfile2024(p)).toThrow(`${id}/${key}`);
  }
});
