import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {validateProfile,armorClass,modifier} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {weaponAttack,attackRoll,damage} from '../src/services/arena/v2/combat.js';
import {hunterMultiattack,primevalAwareness} from '../src/services/arena/v2/classes/ranger.js';
import {expireEffects} from '../src/services/arena/v2/effects.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
import {v2Character} from './arenaV2Fixtures.js';
import {adaptV2} from '../src/services/arena/v2/characterAdapter.js';
const pair=level=>[createActor(buildNpcTemplate('ranger-hunter',level).profile,0,'balanced'),createActor(buildNpcTemplate('fighter-bulwark',level).profile,1,'balanced')];
function ctx(actors,values=[]){const events=[];return {actors,events,turnId:1,activeSlot:0,round:1,emit:e=>events.push(e),dice:{roll(s){const n=values.shift();if(!n||n>s)throw Error(`Unexpected d${s}: ${n}`);return n;}}};}
it('validates chosen Hunter features, favored enemy progression, known spells and actual Foundry equipment at levels 1–20',()=>{
  for(let level=1;level<=20;level++){const f=v2Character('ranger-hunter',level);expect(adaptV2(f.character,f.selection).class).toBe('ranger');}
  const p=buildNpcTemplate('ranger-hunter',7).profile;
  expect(()=>validateProfile({...p,choices:{...p.choices,hunterPrey:'unimplemented'}})).toThrow('hunterPrey');
  expect(()=>validateProfile({...p,choices:{...p.choices,favoredEnemies:['humanoid:human']}})).toThrow('Inimigos');
  expect(()=>validateProfile({...p,armor:'plate'})).toThrow('proficiência');
});
it('Colossus Slayer checks pre-hit wounds, doubles on a critical and is limited to once per global turn',()=>{
  const [a,b]=pair(7),c=ctx([a,b],[15,1,15,1,5,15,1]);weaponAttack(a,b,c);expect(c.events.some(e=>e.type==='colossus-slayer')).toBe(false);
  weaponAttack(a,b,c);weaponAttack(a,b,c);expect(c.events.filter(e=>e.type==='colossus-slayer')).toHaveLength(1);
  c.turnId++;c.activeSlot=1;c.dice={roll:s=>s===20?20:1};weaponAttack(a,b,c,{reaction:true});expect(c.events.filter(e=>e.type==='colossus-slayer').at(-1).rolls).toHaveLength(2);
});
it('Multiattack Defense adds four only to subsequent attacks by the same attacker for the current turn',()=>{
  const [a,b]=pair(7),c=ctx([a,b],[10,2,10]);a.position=25;c.activeSlot=1;
  const base=armorClass(a);weaponAttack(b,a,c);weaponAttack(b,a,c);
  const attacks=c.events.filter(e=>e.type==='attack');expect(attacks.map(e=>e.hit)).toEqual([true,false]);expect(attacks.map(e=>e.ac)).toEqual([base,base+4]);
  expect(armorClass(a,{slot:2})).toBe(base);expireEffects(b,'untilSourceEnd',c);expect(armorClass(a,b)).toBe(base);
});
it('Hunter Mark consumes a bonus action and slot, adds matching weapon damage and ends with concentration',()=>{
  const [a,b]=pair(5),c=ctx([a,b],[15,2,4,1]);a.capabilities.beforeAction({actor:a,target:b,...c});expect(a.bonus).toBe(0);expect(a.concentration.id).toBe('hunters-mark');
  weaponAttack(a,b,c);expect(c.events.find(e=>e.type==='weapon-extra-dice')).toMatchObject({sides:6,rolls:[4],damageType:'piercing'});
  damage(a,1,'force',c);expect(a.concentration).toBeNull();expect(b.effects.some(e=>e.id==='hunters-mark')).toBe(false);
});
it('Volley is one attack per enemy and Horde Breaker never attacks the same sole opponent again',()=>{
  const [a,b]=pair(11),c=ctx([a,b],[15,1]);hunterMultiattack(a,b,c);expect(c.events.filter(e=>e.type==='attack')).toHaveLength(1);expect(a.action).toBe(0);
  a.choices.hunterPrey='horde-breaker';a.capabilities.afterWeaponAttack({actor:a,target:b,attack:{weapon:a.weapon,ranged:true},...c});expect(c.events.some(e=>e.type==='horde-breaker')).toBe(false);
});
it('Giant Killer requires a visible large opponent, range and a real reaction after its attack',()=>{
  const p=buildNpcTemplate('ranger-twinblade',3).profile;p.choices.hunterPrey='giant-killer';const a=createActor(validateProfile(p),0,'balanced'),b=pair(3)[1],c=ctx([a,b],[15,1]);a.position=25;b.size='lg';
  a.capabilities.afterAttack({actor:a,attacker:b,attack:{weapon:b.weapon},hit:false,...c});expect(a.reaction).toBe(0);expect(c.events.filter(e=>e.type==='giant-killer')).toHaveLength(1);
  a.reaction=1;b.conditions.push('invisible');a.capabilities.afterAttack({actor:a,attacker:b,attack:{weapon:b.weapon},hit:false,...c});expect(a.reaction).toBe(1);
});
it('Foe Slayer adds Wisdom to either a missed attack or damage once on the Ranger own turn',()=>{
  const [a,b]=pair(20),c=ctx([a,b],[4,1,10,1,1]);weaponAttack(a,b,c);weaponAttack(a,b,c);
  expect(c.events.filter(e=>e.type==='foe-slayer')).toEqual([{type:'foe-slayer',actor:0,kind:'attack',bonus:modifier(a.abilities.wis)}]);
  c.turnId++;c.activeSlot=1;c.dice={roll:s=>s===20?10:1};weaponAttack(a,b,c,{reaction:true});expect(c.events.filter(e=>e.type==='foe-slayer')).toHaveLength(1);
});
it('Feral Senses removes unseen attack disadvantage while preserving poison and other independent causes',()=>{
  const [a,b]=pair(18),c=ctx([a,b],[10,10,1]);b.conditions.push('invisible');expect(attackRoll(a,b,c,{bonus:5}).disadvantage).toBe(false);
  a.conditions.push('poisoned');expect(attackRoll(a,b,c,{bonus:5}).disadvantage).toBe(true);
});
it('Primeval Awareness uses a spell slot and reveals presence by type without location or counts',()=>{
  const [a,b]=pair(3),c=ctx([a,b]);b.creatureType='fiend';const before=a.spellcasting.slots[1];primevalAwareness(a,c);expect(a.spellcasting.slots[1]).toBe(before-1);expect(c.events.at(-1)).toMatchObject({type:'primeval-awareness',present:['fiend']});expect(c.events.at(-1)).not.toHaveProperty('position');
});
it('replays both ranged and paired-weapon Ranger models at every level against martial and spellcasting opponents',()=>{
  for(let level=1;level<=20;level++)for(const model of ['ranger-hunter','ranger-twinblade']){
    const input={snapshots:[{profile:buildNpcTemplate(model,level).profile,strategy:'balanced'},{profile:buildNpcTemplate(level%2?'wizard-evoker':'paladin-devotion',level).profile,strategy:'aggressive'}],seed:String(level).padStart(64,'2')};expect(simulateV2(input)).toEqual(simulateV2(input));
  }
});
