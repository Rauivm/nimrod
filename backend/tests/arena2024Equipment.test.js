import {it,expect} from 'vitest';
import {WEAPONS} from '../src/services/arena/v2/rules.js';
import {WEAPONS_2024,MASTERIES,validateMasteries,weaponSpecification2024,isMonkWeapon} from '../src/services/arena/rules2024/equipment.js';
import {classProgression2024} from '../src/services/arena/rules2024/progression.js';
import {resourceDefinitions2024,createResources,spendResource,recoverResources} from '../src/services/arena/rules2024/resources.js';
const c=(id,level)=>({id,level,rules:'2024'});
it('represents 2024 weapon changes and throwing without mutating the 2014 catalog',()=>{
  const old=structuredClone(WEAPONS);
  expect(WEAPONS_2024.trident.slice(0,3)).toEqual([1,8,'piercing']);expect(WEAPONS.trident.slice(0,3)).toEqual([1,6,'piercing']);
  expect(WEAPONS_2024['war-pick'][4]).toBe(10);expect(MASTERIES.greataxe).toBe('cleave');expect(MASTERIES.halberd).toBe('cleave');
  const spec=weaponSpecification2024({weapon:'javelin'} ,'javelin',{thrownAttack:true});expect(spec[3]).toContain('ranged');expect(spec.slice(5,7)).toEqual([30,120]);expect(WEAPONS_2024.javelin[3]).not.toContain('ranged');
  expect(isMonkWeapon('shortbow')).toBe(false);expect(isMonkWeapon('dagger')).toBe(true);expect(isMonkWeapon('scimitar')).toBe(true);expect(WEAPONS).toEqual(old);
});
it('validates confirmed mastery choices against distinct class grants and does not infer training from a weapon property',()=>{
  expect(validateMasteries(['shortbow','javelin','greataxe'],[c('fighter',3)])).toEqual(['shortbow','javelin','greataxe']);
  expect(()=>validateMasteries(['shortbow'],[c('monk',2)])).toThrow();expect(()=>validateMasteries(['shortbow'],[c('barbarian',2)])).toThrow();
  expect(()=>validateMasteries(['shortbow','greataxe','dagger','rapier'],[c('fighter',3)])).toThrow();
  expect(validateMasteries(['shortbow','longbow','rapier','greataxe','dagger'],[c('fighter',1),c('barbarian',1)],{primaryClassId:'fighter'})).toHaveLength(5);
  expect(()=>validateMasteries(['greataxe'],[c('rogue',4)])).toThrow('proficiência');
});
it('consumes finite resources and applies the different 2024 short/long-rest rules in isolated combat state',()=>{
  const p=classProgression2024([c('fighter',8),c('barbarian',2)],{primaryClassId:'fighter',abilities:{str:16,dex:14,con:14,int:10,wis:10,cha:10}});
  const resourceDefinitions=resourceDefinitions2024(p,{lucky:true,humanResourceful:true}),actor={resourceDefinitions,resources:createResources(resourceDefinitions)};
  expect(actor.resources['second-wind']).toBe(3);expect(actor.resources.rage).toBe(2);expect(actor.resources.luck).toBe(4);
  actor.resources['second-wind']=0;actor.resources.rage=0;actor.resources['action-surge']=0;actor.resources.luck=0;actor.resources['heroic-inspiration']=0;
  recoverResources(actor,'short');expect(actor.resources['second-wind']).toBe(1);expect(actor.resources.rage).toBe(1);expect(actor.resources['action-surge']).toBe(1);expect(actor.resources.luck).toBe(0);expect(actor.resources['heroic-inspiration']).toBe(0);
  recoverResources(actor,'long');expect(actor.resources['second-wind']).toBe(3);expect(actor.resources.luck).toBe(4);expect(actor.resources['heroic-inspiration']).toBe(1);
  expect(spendResource(actor,'luck',4)).toBe(true);expect(spendResource(actor,'luck')).toBe(false);expect(actor.resources.luck).toBe(0);
  expect(p.resources['second-wind']).toBe(3);
});
