import { describe,it,expect } from 'vitest';
import { DiceRoller,secureSeed } from '../src/services/arena/dice.js';
import { simulate } from '../src/services/arena/engine.js';
import { armorClass,validateProfile } from '../src/services/arena/catalog.js';
import { applyDamage,resolveAttack,resolveTurn } from '../src/services/arena/turnResolver.js';
import { decideTurn } from '../src/services/arena/strategy.js';
import { profile,snapshots } from './arenaFixtures.js';
const scripted=(...values)=>({roll(sides){const value=values.shift();if(value===undefined || value<1 || value>sides)throw new Error(`Missing/invalid d${sides}: ${value}`);return value;}});
const actor=(p={})=>({...profile(p),slot:0,strategy:'aggressive',hp:12,secondWind:1,actionSurge:0,reaction:1,dodging:false});
const attack=(a,b,dice)=>{const events=[];resolveAttack(a,b,dice,e=>events.push(e));return events;};
describe('SRD 5.1 (2014) combat engine',()=>{
  it('uses secure independent seeds and a reproducible unbiased deterministic stream',()=>{
    const seed=secureSeed();expect(seed).toMatch(/^[a-f0-9]{64}$/);expect(secureSeed()).not.toBe(seed);
    const a=new DiceRoller(seed),b=new DiceRoller(seed);
    for(let i=0;i<1000;i++){const n=a.roll(20);expect(n).toBe(b.roll(20));expect(n).toBeGreaterThanOrEqual(1);expect(n).toBeLessThanOrEqual(20);}
    expect(()=>new DiceRoller('unsafe')).toThrow();expect(()=>a.roll(1)).toThrow();
  });
  it('resolves initiative with Dexterity, turn order and explicit tie rolls',()=>{
    const s=snapshots(); s[0].profile.abilities.dex=16;
    const result=simulate({snapshots:s,seed:'0'.repeat(64),maxRounds:1},scripted(10,11,1,1));
    expect(result.order).toEqual([0,1]);expect(result.events[0]).toMatchObject({roll:10,bonus:3,total:13});
    const tied=simulate({snapshots:snapshots(),maxRounds:1},scripted(10,10,5,15,1,1));
    expect(tied.order).toEqual([1,0]);expect(tied.events.some(e=>e.type==='initiative-tie')).toBe(true);
  });
  it('calculates armor, shield and Defense correctly, including negative Dexterity and heavy armor',()=>{
    expect(armorClass(profile())).toBe(19);
    expect(armorClass(profile({armor:'none',shield:false}))).toBe(11);
    expect(armorClass(profile({armor:'breastplate',abilities:{dex:20},shield:false,style:'dueling'}))).toBe(16);
    expect(armorClass(profile({armor:'leather',abilities:{dex:6},shield:false,style:'dueling'}))).toBe(9);
    expect(armorClass(profile({armor:'plate',abilities:{dex:1},shield:false,style:'dueling'}))).toBe(18);
  });
  it('hits at AC, misses below it and natural 1 always misses',()=>{
    expect(attack(actor(),actor(),scripted(14,5))[0]).toMatchObject({hit:true,total:19,damage:8});
    expect(attack(actor(),actor(),scripted(13))[0]).toMatchObject({hit:false,total:18,damage:0});
    expect(attack(actor(),actor({armor:'none'}),scripted(1))[0].hit).toBe(false);
  });
  it('natural 20 always hits and doubles only damage dice',()=>{
    const event=attack(actor({style:'dueling'}),actor(),scripted(20,4,5))[0];
    expect(event).toMatchObject({critical:true,hit:true,rawDamage:14,damage:14});expect(event.damageRolls).toHaveLength(2);
  });
  it('rerolls Great Weapon Fighting dice exactly once, including critical dice',()=>{
    const a=actor({weapon:'greatsword',style:'great-weapon-fighting',shield:false,twoHanded:true});
    const e=attack(a,actor(),scripted(20,1,1,2,6,3,4))[0];
    expect(e.damageRolls.map(r=>r.value)).toEqual([1,6,3,4]);expect(e.rawDamage).toBe(17);
  });
  it('applies resistance before vulnerability, rounds down, never stacks and handles immunity',()=>{
    const target=actor({resistances:['slashing','slashing'],vulnerabilities:['slashing']});
    expect(applyDamage(7,'slashing',target)).toBe(6);
    expect(applyDamage(7,'piercing',target)).toBe(7);
    expect(applyDamage(7,'slashing',{...target,immunities:['slashing']})).toBe(0);
    expect(applyDamage(-2,'piercing',target)).toBe(0);
  });
  it('ends immediately on knockout and never executes a defeated actor turn',()=>{
    const s=snapshots();const result=simulate({snapshots:s,maxRounds:5},scripted(20,1,20,8,8));
    expect(result.winner).toBe(0);expect(result.rounds).toBe(1);expect(result.remainingHp).toEqual([12,0]);
    expect(result.events.filter(e=>e.type==='turn')).toHaveLength(1);expect(result.events.at(-2).type).toBe('knockout');
  });
  it('draws safely at the configured round limit and rejects unsafe limits/versions/levels',()=>{
    const result=simulate({snapshots:snapshots(),maxRounds:1},scripted(20,1,1,1));
    expect(result.winner).toBeNull();expect(result.rounds).toBe(1);
    expect(()=>simulate({snapshots:snapshots(),maxRounds:201})).toThrow();
    expect(()=>simulate({snapshots:snapshots(),engineVersion:'future'})).toThrow();
    const s=snapshots();s[1].profile.level=2;s[1].profile.maxHp=20;
    expect(()=>simulate({snapshots:s})).toThrow('Exact level');
  });
  it('Second Wind consumes one bonus action and one use, caps healing, and cannot create an offhand action',()=>{
    const a=actor({weapon:'shortsword',offhand:'shortsword',shield:false,style:'two-weapon-fighting'});a.hp=1;
    const events=[];resolveTurn(a,actor(),scripted(10,1),e=>events.push(e));
    expect(a.hp).toBe(12);expect(a.secondWind).toBe(0);expect(events.filter(e=>e.type==='attack')).toHaveLength(1);
    expect(events.find(e=>e.type==='second-wind')).toMatchObject({roll:10,healed:11});
  });
  it('Action Surge adds exactly one action and is consumed once at fighter level 2',()=>{
    const a=actor({level:2,maxHp:20});a.actionSurge=1;
    const events=[];resolveTurn(a,actor(),scripted(1,1),e=>events.push(e));resolveTurn(a,actor(),scripted(1),e=>events.push(e));
    expect(a.actionSurge).toBe(0);expect(events.filter(e=>e.type==='attack')).toHaveLength(3);expect(events.filter(e=>e.type==='action-surge')).toHaveLength(1);
  });
  it('two-weapon fighting adds ability damage only with the fighting style (negative modifiers still apply)',()=>{
    const a=actor({weapon:'shortsword',offhand:'shortsword',shield:false,style:'defense'}),target=actor();const events=[];
    resolveAttack(a,target,scripted(14,4),e=>events.push(e),true);expect(events[0].damage).toBe(4);
    a.style='two-weapon-fighting';resolveAttack(a,target,scripted(14,4),e=>events.push(e),true);expect(events[1].damage).toBe(7);
    a.style='defense';a.abilities.str=1;a.abilities.dex=1;
    resolveAttack(a,target,scripted(20,1,1),e=>events.push(e),true);expect(events[2].damage).toBe(0);
  });
  it('poisoned/frightened and Dodge impose one disadvantage, expiring at start of the dodger next turn',()=>{
    const a=actor({conditions:['poisoned','frightened']}),b=actor();b.dodging=true;
    expect(attack(a,b,scripted(20,1))[0]).toMatchObject({rolls:[20,1],hit:false});
    const defensive=actor();defensive.strategy='defensive';defensive.hp=2;
    const events=[];resolveTurn(defensive,b,scripted(1),e=>events.push(e));expect(defensive.dodging).toBe(true);
    defensive.hp=12;resolveTurn(defensive,b,scripted(1,1),e=>events.push(e));expect(defensive.dodging).toBe(false);
  });
  it('strategies change legal resource decisions and never attributes or attack bonuses',()=>{
    const p=actor({level:2,maxHp:20});p.actionSurge=1;p.hp=10;
    expect(decideTurn(p,actor())).toMatchObject({heal:false,surge:true,action:'attack'});
    p.strategy='balanced';expect(decideTurn(p,actor()).heal).toBe(true);
    p.strategy='defensive';expect(decideTurn(p,actor())).toMatchObject({heal:true,surge:true,action:'dodge'});
  });
  it('replays identical full events without mutating input snapshots',()=>{
    const s=snapshots(profile({level:2,maxHp:20}));const before=JSON.stringify(s),args={snapshots:s,seed:'a'.repeat(64)};
    expect(simulate(args)).toEqual(simulate(args));expect(JSON.stringify(s)).toBe(before);
  });
  it('fails closed on unsupported conditions, equipment, class resources and illegal hands',()=>{
    for(const change of [{conditions:['stunned']},{unsupported:['feat']},{unsupported:'feat'},{name:' '},{class:'wizard'},{level:3},{weapon:'longbow'},{shield:true,twoHanded:true},{maxHp:90},{offhand:'greatsword'}])expect(()=>validateProfile(profile(change))).toThrow();
    expect(()=>simulate({snapshots:snapshots(),maxRounds:1}, {roll:()=>10})).toThrow('budget');
  });
});
