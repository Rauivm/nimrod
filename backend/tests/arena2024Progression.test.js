import {describe,it,expect} from 'vitest';
import {classProgression2024,spellProgression2024,hitPoints2024,CLASS_2024} from '../src/services/arena/rules2024/progression.js';
import {spellResources,multiclassSlots} from '../src/services/arena/v2/spellProgression.js';
const c=(id,level,extra={})=>({id,level,rules:'2024',...extra});
const abilities={str:16,dex:16,con:16,int:16,wis:16,cha:16};
describe('2024 class progression without changing 2014',()=>{
  it('preserves individual levels, total proficiency, primary saves and non-stacking extra attacks for all eight real combinations',()=>{
    const cases=[[[c('rogue',11),c('sorcerer',5)],1,6],[[c('fighter',8),c('barbarian',2)],2,0],[[c('barbarian',3),c('fighter',9)],2,0],[[c('monk',3),c('ranger',1)],1,0],[[c('rogue',4),c('barbarian',3)],1,2],[[c('barbarian',6),c('fighter',10)],2,0],[[c('rogue',14),c('fighter',1)],1,7],[[c('warlock',1),c('ranger',5)],2,0]];
    for(const [classes,attacks,sneak] of cases){const original=structuredClone(classes),p=classProgression2024(classes,{primaryClassId:classes[0].id,abilities});expect(p.level).toBe(classes.reduce((n,c)=>n+c.level,0));expect(p.classes).toEqual(original);expect(p.attacks).toBe(attacks);expect(p.sneakAttackDice).toBe(sneak);expect(p.saves).toEqual(CLASS_2024[classes[0].id].saves);expect(classes).toEqual(original);}
    const f=classProgression2024([c('barbarian',6),c('fighter',10)],{primaryClassId:'barbarian',abilities});expect(f.armorTraining).not.toContain('heavy');expect(f.resources['second-wind']).toBe(4);expect(f.resources.rage).toBe(4);
  });
  it('uses total level for proficiency and class level for resources, hit dice and martial arts at every level 1–20',()=>{
    for(const id of Object.keys(CLASS_2024))for(let level=1;level<=20;level++){const p=classProgression2024([c(id,level)]);expect(p.proficiency).toBe(2+Math.floor((level-1)/4));expect(p.levels[id]).toBe(level);}
    expect(classProgression2024([c('fighter',8),c('barbarian',2)],{primaryClassId:'fighter',abilities}).resources['second-wind']).toBe(3);
    expect(classProgression2024([c('monk',3),c('ranger',1)],{primaryClassId:'monk',abilities}).martialArtsDie).toBe(6);
  });
  it('requires an evidenced primary class and all multiclass prerequisites instead of guessing from item order',()=>{
    expect(()=>classProgression2024([c('fighter',2),c('barbarian',1)],{abilities})).toThrow('primeira classe');
    expect(()=>classProgression2024([c('monk',3),c('ranger',1)],{primaryClassId:'monk',abilities:{...abilities,wis:12}})).toThrow('WIS 13');
    expect(()=>classProgression2024([c('fighter',1),c('rogue',1)],{primaryClassId:'fighter',abilities:{...abilities,str:8,dex:16}})).not.toThrow();
    for(const classes of [[c('fighter',20),c('rogue',1)],[c('fighter',1),c('fighter',1)],[c('fighter',0)],[{id:'fighter',level:2,rules:'2014'},c('rogue',1)]])expect(()=>classProgression2024(classes,{primaryClassId:'fighter',abilities})).toThrow();
  });
  it('rounds 2024 half casters up, keeps pact slots separate and leaves the 2014 functions unchanged',()=>{
    expect(spellProgression2024([c('paladin',1)]).slots[1]).toBe(2);expect(spellResources('paladin',1).slots[1]).toBe(0);
    const p=spellProgression2024([c('warlock',1),c('ranger',5)]);expect(p.casterLevel).toBe(3);expect(p.slots.slice(1,4)).toEqual([4,2,0]);expect(p.pact).toEqual({level:1,max:1});
    expect(spellProgression2024([c('rogue',11),c('sorcerer',5)]).slots).toEqual(spellResources('sorcerer',5).slots);
    expect(spellProgression2024([c('paladin',3),c('wizard',1)]).slots.slice(1,3)).toEqual([4,2]);expect(multiclassSlots([{id:'paladin',level:3},{id:'wizard',level:1}]).slice(1,3)).toEqual([3,0]);
    expect(spellProgression2024([c('fighter',5,{subclass:'eldritch-knight'}),c('barbarian',1)]).slots[1]).toBe(3);
    expect(spellProgression2024([c('fighter',5,{subclass:'eldritch-knight'}),c('rogue',5,{subclass:'arcane-trickster'})]).slots[1]).toBe(3);
  });
  it('derives HP from actual hit-point advancements and explicit bonuses, including the real level-3 Fighter',()=>{
    expect(hitPoints2024([c('fighter',3,{hitPoints:{1:'max',2:'avg',3:'avg'}})],3,{bonusPerLevel:2})).toBe(37);
    expect(hitPoints2024([c('fighter',2,{hitPoints:{1:'max',2:4}}),c('barbarian',1,{hitPoints:{1:7}})],2)).toBe(27);
    expect(()=>hitPoints2024([c('fighter',3,{hitPoints:{1:'max',2:'avg'}})],3)).toThrow('nível 3');
    expect(()=>hitPoints2024([c('fighter',1,{hitPoints:{1:11}})],3)).toThrow('fora do dado');
    expect(()=>hitPoints2024([],3)).toThrow('Classe e nível');
    expect(()=>spellProgression2024([{id:'__proto__',level:1,rules:'2024'}])).toThrow('Classe ou nível');
  });
});
