import {it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {validateCombatProfile,matchEngineVersion} from '../src/services/arena/profileValidation.js';
import {validateProfile2024} from '../src/services/arena/rules2024/profile.js';
import {createActor2024} from '../src/services/arena/rules2024/capabilities.js';
import {RULES_2024,ENGINE_2024} from '../src/services/arena/rules2024/progression.js';
import {profile2024} from './arena2024Fixtures.js';
import {speed} from '../src/services/arena/v2/combat.js';
const seed=value=>createHash('sha256').update(value).digest('hex');

it('runs the same shared turn engine deterministically for each implemented Fighter level 1–20, preserving inputs',()=>{
  for(let level=1;level<=20;level++){
    const p=profile2024(level),snapshots=[{profile:p,strategy:'aggressive'},{profile:p,strategy:'balanced'}],input={snapshots,seed:seed(`2024-${level}`),maxRounds:25,engineVersion:ENGINE_2024},before=structuredClone(input);
    const first=simulate(input);expect(first).toEqual(simulate(input));expect(first).toMatchObject({engineVersion:ENGINE_2024,rulesVersion:RULES_2024});expect(first.events.some(e=>e.type==='attack')).toBe(true);expect(input).toEqual(before);
    const actor=createActor2024(validateProfile2024(p),0,'balanced');expect(actor.capabilities.attacks).toBe(level>=20?4:level>=11?3:level>=5?2:1);
    expect(actor.capabilities.critical).toBe(level>=15?18:level>=3?19:20);
  }
});
it('preserves individual Fighter/Monk levels, first-class saves, class resources and martial restrictions in actual combat',()=>{
  const classes=[{id:'fighter',level:2,rules:'2024',hitPoints:{1:'max',2:'avg'}},{id:'monk',level:2,rules:'2024',hitPoints:{1:'avg',2:'avg'}}];
  const p=profile2024(4,{classes,primaryClassId:'fighter',armor:'none',acMode:'monk',sourceAc:14,weapon:'quarterstaff',twoHanded:true,arsenal:['quarterstaff','unarmed'],weaponQuantities:{quarterstaff:1,unarmed:1},weaponMagic:{quarterstaff:0},masteries:[]});
  const actor=createActor2024(validateCombatProfile(p),0,'aggressive');expect(actor.progression.levels).toEqual({fighter:2,monk:2});expect(actor.capabilities.saves).toEqual(['str','con']);expect(actor.resources).toMatchObject({'second-wind':2,'action-surge':1,focus:2});expect(speed(actor)).toBe(40);
  const input={snapshots:[{profile:p,strategy:'aggressive'},{profile:p,strategy:'balanced'}],seed:seed('multiclass-fighter-monk'),engineVersion:ENGINE_2024};
  const result=simulate(input);expect(result.events.some(e=>e.type==='flurry-of-blows')).toBe(true);expect(result.events.some(e=>e.type==='action-surge')).toBe(true);
  expect(result.events.filter(e=>e.type==='attack'&&e.weapon==='unarmed').every(e=>e.damageRolls.every(r=>r.sides===6))).toBe(true);
  const armored=createActor2024(validateCombatProfile({...p,armor:'splint',acMode:'ordinary',sourceAc:17}),0,'balanced');expect(armored.martialArts).toBe(false);expect(speed(armored)).toBe(30);
});
it('allows 2024 Monk bonus unarmed strikes without a preceding Attack and a free Step of the Wind Dash',()=>{
  const classes=[{id:'monk',level:2,rules:'2024',hitPoints:{1:'max',2:'avg'}}];
  const p=profile2024(2,{classes,primaryClassId:'monk',armor:'none',acMode:'monk',sourceAc:14,styles:[],weapon:'quarterstaff',twoHanded:true,arsenal:['quarterstaff','unarmed'],weaponQuantities:{quarterstaff:1,unarmed:1},weaponMagic:{quarterstaff:0},masteries:[]});
  const actor=createActor2024(validateCombatProfile(p),0,'defensive'),target=createActor2024(validateCombatProfile(p),1,'balanced'),events=[],context={actors:[actor,target],turnId:1,activeSlot:0,dice:{roll:n=>Math.min(10,n)},emit:e=>events.push(e)};
  target.position=5;expect(actor.capabilities.bonusAction({actor,target,attacked:false,...context})).toBe(true);expect(events.some(e=>e.type==='attack'&&e.tag==='martial-arts')).toBe(true);
  actor.bonus=1;actor.resources.focus=0;actor.movementRemaining=0;target.position=60;expect(actor.capabilities.closeRange({actor,target,...context})).toBe(false);expect(events.some(e=>e.type==='dash')).toBe(true);expect(actor.resources.focus).toBe(0);
});
it('rejects incomplete classes, wrong HP/AC, unknown mechanics, mixed editions and arbitrary capability injection',()=>{
  const p=profile2024();
  expect(()=>validateCombatProfile({...p,classes:[]})).toThrow();expect(()=>validateCombatProfile({...p,maxHp:999})).toThrow('PV');expect(()=>validateCombatProfile({...p,sourceAc:0})).toThrow('CA');
  expect(()=>validateCombatProfile({...p,feats:['invented-power']})).toThrow();expect(()=>validateCombatProfile({...p,effects:[{ac:99}]})).toThrow();expect(()=>validateCombatProfile({...p,classes:[{...p.classes[0],rules:'2014'}]})).toThrow();
  const result=validateCombatProfile({...p,capabilities:{attacks:99},resources:{'action-surge':999}});expect(result.capabilities).toBeUndefined();expect(result.resources).toBeUndefined();
  expect(()=>matchEngineVersion([{profile:p},{profile:{format:2}}])).toThrow('edições');expect(()=>validateCombatProfile({...p,format:99})).toThrow('desconhecido');
  expect(matchEngineVersion([{profile:p},{profile:p}])).toBe(ENGINE_2024);
});
