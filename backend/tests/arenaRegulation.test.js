import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildRegulationProfile,regulationProfileFromCharacter,regulationProfileFromNpc,regulationSourceHash,validateRegulationProfile} from '../src/services/arena/regulation/profile.js';
import {REGULATION_CLASSES,REGULATION_ENGINE,REGULATION_RULES} from '../src/services/arena/regulation/constants.js';
import {createRegulationActor} from '../src/services/arena/regulation/engine.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {matchEngineVersion,compatibleEditions} from '../src/services/arena/profileValidation.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {heal,damageGroup,approach,moveActor} from '../src/services/arena/v2/combat.js';
import {addEffect} from '../src/services/arena/v2/effects.js';
const make=(id,level=6)=>buildRegulationProfile({name:id,level,classes:[{id,level,rules:'2024',book:'synthetic',subclass:'any official subclass'}],initialClassId:id,origin:{kind:'npc',id:`fixture-${id}`}});
const input=(a,b,seed='a'.repeat(64))=>({snapshots:[{profile:a,strategy:'balanced'},{profile:b,strategy:'aggressive'}],engineVersion:REGULATION_ENGINE,seed,maxRounds:50});
const corpus=()=>JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters.map((c,n)=>({...c,foundry_actor_id:`synthetic-actor-${n}`,foundry_world_id:'synthetic-world'}));
it('executes all twelve classes at all twenty levels under a distinct ruleset with reproducible immutable inputs',()=>{
  for(const id of REGULATION_CLASSES)for(let level=1;level<=20;level++){
    const profile=make(id,level),data=input(profile,make('fighter',level),createHash('sha256').update(`${id}:${level}`).digest('hex')),before=structuredClone(data),r=simulate(data);
    expect(r).toEqual(simulate(data));expect(data).toEqual(before);expect(r.rulesVersion).toBe(REGULATION_RULES);expect(r.engineVersion).toBe(REGULATION_ENGINE);expect(r.remainingHp.every(Number.isFinite)).toBe(true);expect(r.rounds).toBeLessThanOrEqual(50);
    expect(Object.values(profile.abilities).every(n=>n>=8&&n<=20)).toBe(true);
  }
});
it('uses explicit common HP, a 27-point attribute budget and published class equipment instead of sheet bonuses',()=>{
  expect(make('wizard',1)).toMatchObject({maxHp:26,sourceAc:15,abilities:{str:8,dex:15,con:16,int:17,wis:8,cha:8}});expect(make('fighter',5).maxHp).toBe(60);expect(make('barbarian',20).maxHp).toBe(178);
});
it('gives only a pure level 5–10 Fighter the visible HP bonus and uses its final HP at combat start',()=>{
  const rows=[[4,50,0,50],[5,58,2,60],[6,66,3,69],[7,74,3,77],[8,82,4,86],[9,90,4,94],[10,98,4,102],[11,106,0,106]];
  for(const [level,baseMaxHp,hpBonus,maxHp]of rows){
    const p=make('fighter',level),actor=createRegulationActor(p,0,'balanced');
    expect(p).toMatchObject({baseMaxHp,hpBonus,maxHp});expect(actor).toMatchObject({hp:maxHp,maxHp,arenaHealingRemaining:Math.floor(maxHp*.75)});
    for(const id of REGULATION_CLASSES.filter(id=>id!=='fighter'))expect(make(id,level)).toMatchObject({baseMaxHp,hpBonus:0,maxHp:baseMaxHp});
  }
  const npc=regulationProfileFromNpc({id:'pure-fighter-npc',name:'NPC Fighter',profile:make('fighter',5).combat});
  expect(npc).toMatchObject({baseMaxHp:58,hpBonus:2,maxHp:60});
  const forged=make('fighter',4);forged.hpBonus=5;forged.maxHp+=5;expect(()=>validateRegulationProfile(forged)).toThrow('diverge');
});
it('excludes every Fighter multiclass split at total levels 5–10 regardless of dominant or starting class',()=>{
  const baseHp=[58,66,74,82,90,98];let combinations=0;
  for(let level=5;level<=10;level++)for(const other of REGULATION_CLASSES.filter(id=>id!=='fighter'))for(let fighterLevel=1;fighterLevel<level;fighterLevel++)for(const initialClassId of ['fighter',other]){
    const p=buildRegulationProfile({name:'Mixed Fighter',level,classes:[{id:'fighter',level:fighterLevel,rules:'2014',book:'synthetic',subclass:''},{id:other,level:level-fighterLevel,rules:'2024',book:'synthetic',subclass:''}],initialClassId,origin:{kind:'npc',id:`hp-mixed-${level}-${other}-${fighterLevel}-${initialClassId}`}});
    expect(p).toMatchObject({baseMaxHp:baseHp[level-5],hpBonus:0,maxHp:baseHp[level-5]});
    const forged=structuredClone(p);forged.hpBonus=5;forged.maxHp+=5;expect(()=>validateRegulationProfile(forged)).toThrow('diverge');combinations++;
  }
  expect(combinations).toBe(858);
});
it('retains each level and edition in all sixty-six 10/10 multiclass combinations and executes a legal adapted package',()=>{
  for(let i=0;i<12;i++)for(let j=i+1;j<12;j++){
    const ids=[REGULATION_CLASSES[i],REGULATION_CLASSES[j]],p=buildRegulationProfile({name:ids.join('/'),level:20,classes:ids.map((id,n)=>({id,level:10,rules:n?'2014':'2024',book:'synthetic',subclass:'source-specific'})),initialClassId:ids[0],origin:{kind:'npc',id:`multi-${i}-${j}`}}),before=structuredClone(p);
    expect(p.classes.map(c=>c.level)).toEqual([10,10]);expect(new Set(p.classes.map(c=>c.rules)).size).toBe(2);expect(simulate(input(p,make('fighter',20)))).toEqual(simulate(input(p,make('fighter',20))));expect(p).toEqual(before);
  }
});
it('adapts the thirty-four complete regression sources, retains all eight multiclass identities and blocks the five missing/incomplete sources',()=>{
  let eligible=0,blocked=0,multiclass=0;
  for(const c of corpus()){
    const before=structuredClone(c);let profile;
    try{profile=regulationProfileFromCharacter(c);}catch(e){expect(e.statusCode).toBe(400);blocked++;continue;}
    eligible++;if(profile.classes.length>1)multiclass++;
    expect(profile.classes.map(c=>[c.id,c.level]).sort()).toEqual(c.arena_source.items.filter(i=>i.type==='class').map(i=>[i.system.identifier,i.system.levels]).sort());
    expect(c).toEqual(before);expect(simulate(input(profile,make('fighter',profile.level))).remainingHp.every(Number.isFinite)).toBe(true);
  }
  expect({eligible,blocked,multiclass}).toEqual({eligible:34,blocked:5,multiclass:8});
});
it('discards arbitrary official formulas/effects only in the explicit adapted mode, and never certifies that profile as SRD',()=>{
  const c=corpus()[6],before=regulationProfileFromCharacter(c),changed=structuredClone(c);changed.arena_source.system.abilities.str.value=99;changed.arena_source.effects.push({changes:[{key:'system.attributes.ac.value',value:9999}]});changed.arena_source.items.push({_id:'unknown',type:'spell',system:{identifier:'unknown-custom-spell',formula:'999d10000'}});
  expect(regulationProfileFromCharacter(changed)).toEqual(before);expect(()=>validateProfile2024(before)).toThrow();expect(before.adaptations.some(s=>s.includes('substituídos'))).toBe(true);
});
it('rejects invented levels, missing official identities, unknown classes and tampered normalized mechanics',()=>{
  const c=corpus()[6];for(const mutate of [c=>{c.level++;},c=>{c.foundry_actor_id=null;},c=>{c.arena_source.items.find(i=>i.type==='class').system.identifier='invented';},c=>{c.arena_projection_status='awaiting-sync';},c=>{c.dead=true;}]){const bad=structuredClone(c);mutate(bad);expect(()=>regulationProfileFromCharacter(bad)).toThrow();}
  const p=make('fighter');for(const change of [p=>{p.maxHp++;},p=>{p.damageScale=999;},p=>{p.combat.abilities.str=99;},p=>{p.extraAttack=99;},p=>{p.identity.extra=true;}]){const bad=structuredClone(p);change(bad);expect(()=>validateRegulationProfile(bad)).toThrow();}
});
it('separates rules families and keeps homonymous Actors distinct while ignoring inventory/counter changes excluded by the terms',()=>{
  const c=corpus()[6],clone=structuredClone(c),first=regulationSourceHash(c);clone.foundry_actor_id='another-actor';expect(regulationSourceHash(clone)).not.toBe(first);clone.foundry_actor_id=c.foundry_actor_id;clone.arena_source.system.currency={gp:999};clone.arena_source.items[0].system.uses={spent:99};expect(regulationSourceHash(clone)).toBe(first);
  const p=make('fighter');expect(matchEngineVersion(input(p,p).snapshots)).toBe(REGULATION_ENGINE);expect(compatibleEditions(p,p.combat)).toBe(false);expect(()=>matchEngineVersion([{profile:p},{profile:p.combat}])).toThrow('mesma versão');
});
it('keeps a Ranger with a caster dip using its stronger legal weapon action instead of replacing it with a weak cantrip every turn',()=>{
  const p=buildRegulationProfile({name:'Hybrid fixture',level:6,classes:[{id:'ranger',level:5,rules:'2024',book:'synthetic',subclass:'hunter'},{id:'warlock',level:1,rules:'2024',book:'synthetic',subclass:'fiend'}],initialClassId:'ranger',origin:{kind:'npc',id:'hybrid'}}),r=simulate(input(p,make('fighter',6)));
  expect(r.events.some(e=>e.type==='attack'&&e.actor===0&&e.weapon==='longbow')).toBe(true);expect(r.events.some(e=>e.type==='spell-cast'&&e.actor===0&&e.spell==='hunters-mark')).toBe(true);
});
it('caps actual healing and the adapted Relentless Rage without consuming official resources or invoking hard control',()=>{
  const a=createRegulationActor(make('barbarian',20),0,'balanced'),b=createRegulationActor(make('fighter',20),1,'balanced'),events=[],c={actors:[a,b],turnId:1,activeSlot:0,emit:e=>events.push(e),dice:{roll:n=>Math.min(n,19)}};
  a.hp=1;const cap=a.arenaHealingRemaining;expect(heal(a,10000,'test',c.emit)).toBe(cap);expect(heal(a,10000,'test',c.emit)).toBe(0);expect(a.arenaHealingRemaining).toBe(0);
  const barb=createRegulationActor(make('barbarian',20),0,'balanced');c.actors=[barb,b];barb.rage={started:0};barb.hp=1;damageGroup(barb,[{raw:10000,type:'force'}],c,{source:1});expect(barb.hp).toBe(18);expect(barb.regulationRallyUsed).toBe(true);damageGroup(barb,[{raw:10000,type:'force'}],c,{source:1});expect(barb.hp).toBe(0);
  for(const id of ['monk','warlock']){const result=simulate(input(make(id,20),make('fighter',20)));expect(result.events.some(e=>['hurl-through-hell','quivering-palm','quivering-palm-set'].includes(e.type)||e.condition==='stunned')).toBe(false);}
});
it('treats fear as movement restriction and disadvantage instead of silently skipping attacks already in range',()=>{
  const a=createRegulationActor(make('fighter'),0,'balanced'),b=createRegulationActor(make('barbarian'),1,'balanced'),c={actors:[a,b],turnId:1,activeSlot:0,emit:()=>{},dice:{roll:n=>Math.min(n,19)}};a.position=0;b.position=5;b.reaction=0;a.movementRemaining=30;
  addEffect(a,{id:'fear-fixture',source:1,condition:'frightened'},c);expect(approach(a,b,c)).toBe(true);expect(moveActor(a,1,c)).toBe(false);expect(a.position).toBe(0);expect(moveActor(a,-5,c)).toBe(true);expect(a.position).toBe(-5);
});
