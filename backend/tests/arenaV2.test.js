import {describe,it,expect} from 'vitest';
import {validateProfile,armorClass,proficiency,ENGINE_VERSION,coverage} from '../src/services/arena/v2/rules.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {simulate as legacy} from '../src/services/arena/engine.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {save,damage,weaponAttack,d20,approach} from '../src/services/arena/v2/combat.js';
import {snapshots} from './arenaFixtures.js';

const profile=(level=1,patch={})=>validateProfile({format:2,rules:'SRD-5.1-2014',class:'fighter',subclass:level>=3?'champion':null,level,name:'Champion',
  abilities:{str:16,dex:14,con:14,int:10,wis:10,cha:10},maxHp:12+(level-1)*8,styles:level>=10?['defense','dueling']:['defense'],weapon:'longsword',offhand:null,
  armor:'chain-mail',shield:true,twoHanded:false,resistances:[],immunities:[],vulnerabilities:[],conditions:[],unsupported:[],magic:{},speed:30,ammunition:40,...patch});
const scripted=(...values)=>({roll(sides){const v=values.shift();if(!Number.isInteger(v)||v<1||v>sides)throw Error(`Missing d${sides}: ${v}`);return v;}});
const actor=(level=1,p={},slot=0)=>createActor(profile(level,p),slot,'aggressive');
const ctx=(dice)=>{const events=[];return {dice,events,emit:e=>events.push(e)};};
describe('Arena 2 SRD 2014 capability engine',()=>{
  it('replays the untouched legacy engine and rejects unknown versions',()=>{
    const input={snapshots:snapshots(),seed:'b'.repeat(64),engineVersion:'arena-1.0.0'};
    expect(simulate(input)).toEqual(legacy(input));expect(()=>simulate({...input,engineVersion:'arena-99'})).toThrow();
  });
  it('derives proficiency, attacks, short/long rest resources and Champion thresholds at every level',()=>{
    for(let level=1;level<=20;level++){
      const a=actor(level),c=a.capabilities;
      expect(proficiency(level)).toBe(level<5?2:level<9?3:level<13?4:level<17?5:6);
      expect(c.attacks).toBe(level<5?1:level<11?2:level<20?3:4);
      expect(c.critical).toBe(level<3?20:level<15?19:18);
      expect(c.initiative).toBe(level<7?0:Math.ceil(proficiency(level)/2));
      expect(a.resources['action-surge']).toBe(level<2?0:level<17?1:2);
      expect(a.resources.indomitable).toBe(level<9?0:level<13?1:level<17?2:3);
      expect(c.turnStart).toHaveLength(level<18?0:1);
    }
  });
  it('validates subclass unlocks, known mechanics, legal hands, HP bounds and safe magic bonuses',()=>{
    for(const patch of [{subclass:'battle-master'},{level:2,subclass:'champion'},{spells:['wish']},{feats:['grappler']},{classes:[{id:'fighter',level:3}]},{maxHp:999},{abilities:{str:21}},{magic:{weapon:4}},{twoHanded:true},{styles:['defense','defense']},{weapon:'net'}])expect(()=>profile(3,patch)).toThrow();
    expect(coverage().filter(c=>c.levels.length).map(c=>c.id)).toContain('fighter');
    expect(()=>profile(3,{class:'wizard'})).toThrow('ainda');
    expect(armorClass(profile(1,{magic:{armor:1,shield:2}}))).toBe(22);
  });
  it('cancels all advantage/disadvantage sources and does not stack dice',()=>{
    expect(d20(scripted(5),true,true)).toEqual({rolls:[5],natural:5});
    expect(d20(scripted(5,18),true,false).natural).toBe(18);expect(d20(scripted(5,18),false,true).natural).toBe(5);
    const a=actor(1,{conditions:['poisoned','blinded']}),b=actor(1,{},1);a.position=25;b.conditions=['restrained'];
    const c=ctx(scripted(14,4));weaponAttack(a,b,c);expect(c.events.find(e=>e.type==='attack').rolls).toEqual([14]);
  });
  it('implements Champion criticals, extra attack per action and Action Surge once per turn',()=>{
    const a=actor(3),b=actor(3,{armor:'plate',magic:{armor:3,shield:3}},1);a.position=25;
    const c=ctx(scripted(19,3,4));weaponAttack(a,b,c);expect(c.events.find(e=>e.type==='attack')).toMatchObject({critical:true,hit:true,rawDamage:10});
    const p=profile(20,{maxHp:200}),input={snapshots:[{profile:p,strategy:'aggressive'},{profile:p,strategy:'aggressive'}],seed:'c'.repeat(64),maxRounds:1};
    const result=simulateV2(input);expect(result.events.filter(e=>e.type==='attack'&&e.actor===result.order[0])).toHaveLength(8);
    expect(result.events.filter(e=>e.type==='action-surge'&&e.actor===result.order[0])).toHaveLength(1);
  });
  it('Survivor heals at start of turn only while conscious at or below half HP',()=>{
    const a=actor(18),events=[],hook=a.capabilities.turnStart[0],test=()=>hook({actor:a,heal:(target,amount,source)=>{events.push({amount,source});target.hp=Math.min(target.maxHp,target.hp+amount);}});
    a.hp=0;test();expect(events).toHaveLength(0);a.hp=a.maxHp/2+1;test();expect(events).toHaveLength(0);
    a.hp=10;test();expect(a.hp).toBe(17);expect(events).toEqual([{amount:7,source:'survivor'}]);
  });
  it('uses proficiency on class saves, no automatic natural 1/20 and finite Indomitable rerolls',()=>{
    const a=actor(9);a.capabilities.saves=['str','con'];let c=ctx(scripted(1));expect(save(a,'con',7,c)).toBe(true);
    c=ctx(scripted(20,1));expect(save(a,'wis',25,c)).toBe(false);expect(a.resources.indomitable).toBe(0);
    c=ctx(scripted(1));expect(save(a,'wis',15,c)).toBe(false);expect(c.events).toHaveLength(1);
    a.conditions=['stunned'];c=ctx(scripted());expect(save(a,'dex',1,c)).toBe(false);expect(c.events[0].automatic).toBe(true);
  });
  it('tracks concentration per damage packet, temporary HP, type resistance and immunity',()=>{
    const a=actor(1);a.resistances=['fire'];a.vulnerabilities=['fire'];a.capabilities.saves=['con'];a.concentration={id:'test'};a.temporaryHp=2;
    const c=ctx(scripted(1));expect(damage(a,7,'fire',c)).toBe(6);expect(a.hp).toBe(8);expect(a.temporaryHp).toBe(0);expect(a.concentration).toBeNull();
    a.immunities=['fire'];a.concentration={id:'new'};expect(damage(a,10,'fire',ctx(scripted()))).toBe(0);expect(a.concentration).not.toBeNull();
  });
  it('respects ranged disadvantage, Archery, ammunition, reach, heavy armor speed and standing costs',()=>{
    const a=actor(5,{weapon:'longbow',styles:['archery'],twoHanded:true,shield:false,ammunition:1}),b=actor(5,{},1);b.position=200;
    let c=ctx(scripted(14,1));weaponAttack(a,b,c);expect(c.events.find(e=>e.type==='attack')).toMatchObject({disadvantage:true,bonus:7,hit:false});expect(a.ammunition).toBe(0);
    expect(weaponAttack(a,b,ctx(scripted()))).toBe(false);
    const p=actor(1,{armor:'plate',abilities:{str:10,dex:14,con:14,int:10,wis:10,cha:10},conditions:['prone']});b.position=30;c=ctx(scripted());
    expect(approach(p,b,c)).toBe(false);expect(p.position).toBe(10);expect(p.conditions).not.toContain('prone');
    const reach=actor(1,{weapon:'glaive',twoHanded:true,shield:false});b.position=10;expect(weaponAttack(reach,b,ctx(scripted(1)))).toBe(true);
  });
  it('applies Loading once per attack action, including an additional surged action',()=>{
    const p=profile(20,{weapon:'heavy-crossbow',twoHanded:true,shield:false,maxHp:200});
    const result=simulateV2({snapshots:[{profile:p,strategy:'aggressive'},{profile:p,strategy:'aggressive'}],maxRounds:1,seed:'d'.repeat(64)});
    expect(result.events.filter(e=>e.type==='attack')).toHaveLength(4);
  });
  it('replays deterministic whole events across all 20 levels and strategies without changing snapshots',()=>{
    for(let level=1;level<=20;level++)for(const strategy of ['aggressive','balanced','defensive']){
      const p=profile(level),input={snapshots:[{profile:p,strategy},{profile:p,strategy:'balanced'}],seed:level.toString(16).padStart(64,'0'),engineVersion:ENGINE_VERSION};
      const original=JSON.stringify(input);expect(simulate(input)).toEqual(simulate(input));expect(JSON.stringify(input)).toBe(original);
    }
  });
});

it('keeps an already rolled Inspiration modifier when Indomitable rerolls only the d20',()=>{
  const a=actor(9),c=ctx(scripted(1,4,10));c.actors=[a];a.effects.push({id:'inspiration',inspirationDie:6});expect(save(a,'wis',14,c)).toBe(true);expect(c.events.find(e=>e.type==='indomitable')).toMatchObject({total:14,bonus:4,success:true});
});

it('bounds manual Human attributes by initial rolls, racial adjustment and available ASI without changing legacy replay',()=>{
  const abilities={str:20,dex:20,con:20,int:20,wis:20,cha:20};expect(()=>profile(1,{abilities})).toThrow('aumentos');expect(()=>profile(4,{abilities})).toThrow('aumentos');expect(()=>profile(12,{abilities})).not.toThrow();expect(()=>profile(3,{speed:120})).toThrow('30 pés');
});
