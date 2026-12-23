import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {validateProfile,modifier,proficiency,armorClass} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {weaponAttack,save,abilityCheck,attackRoll} from '../src/services/arena/v2/combat.js';
import {bardicInspiration,countercharm} from '../src/services/arena/v2/classes/bard.js';
import {castSpell} from '../src/services/arena/v2/spells.js';
import {expireEffects} from '../src/services/arena/v2/effects.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
import {v2Character} from './arenaV2Fixtures.js';
import {adaptV2} from '../src/services/arena/v2/characterAdapter.js';
const pair=level=>[createActor(buildNpcTemplate('bard-lore',level).profile,0,'balanced'),createActor(buildNpcTemplate('fighter-bulwark',level).profile,1,'balanced')];
function ctx(actors,values=[]){const events=[];return {actors,events,turnId:1,activeSlot:0,round:1,emit:e=>events.push(e),dice:{roll(s){const n=values.shift();if(!n||n>s)throw Error(`Unexpected d${s}: ${n}`);return n;}}};}
it('validates Lore magical secrets at their original selection levels and adapts levels 1–20',()=>{
  for(let level=1;level<=20;level++){const f=v2Character('bard-lore',level);expect(adaptV2(f.character,f.selection).class).toBe('bard');}
  const p=buildNpcTemplate('bard-lore',18).profile;
  expect(()=>validateProfile({...p,choices:{magicalSecrets:{...p.choices.magicalSecrets,6:['meteor-swarm','counterspell'],18:['shield','power-word-stun']}}})).toThrow('círculo');
  expect(()=>validateProfile({...p,choices:{magicalSecrets:{...p.choices.magicalSecrets,10:['shield','fireball']}}})).toThrow('repetidos');
});
it('Jack of All Trades adds half proficiency only to untrained ability checks and initiative',()=>{
  const [a,b]=pair(9),c=ctx([a,b],[10,10]);const half=Math.floor(proficiency(a.level)/2);
  expect(a.capabilities.initiative).toBe(half);expect(abilityCheck(a,'int',1,c)).toBe(10+modifier(a.abilities.int)+half);
  a.skills.arc=1;expect(abilityCheck(a,'int',1,c,{skill:'arc'})).toBe(10+modifier(a.abilities.int)+proficiency(a.level));
});
it('Bardic Inspiration cannot target self, consumes a bonus action/use and is spent after a failed roll',()=>{
  const [a,b]=pair(1),c=ctx([a,b],[5,4]);expect(bardicInspiration(a,a,c)).toBe(false);
  const before=a.resources['bardic-inspiration'];expect(bardicInspiration(a,b,c)).toBe(true);expect(a.bonus).toBe(0);expect(a.resources['bardic-inspiration']).toBe(before-1);
  expect(save(b,'str',14,c)).toBe(true);expect(c.events.find(e=>e.type==='inspiration-roll')).toMatchObject({kind:'save',roll:4});expect(b.effects.some(e=>e.inspirationDie)).toBe(false);
});
it('an inspiration die is not spent on a natural-one attack or already successful check',()=>{
  const [a,b]=pair(1),c=ctx([a,b],[1,20]);bardicInspiration(a,b,c);attackRoll(b,a,c,{bonus:100});abilityCheck(b,'str',1,c);expect(b.effects.some(e=>e.inspirationDie)).toBe(true);
});
it('Cutting Words can turn a real incoming hit into a miss using one reaction and one inspiration use',()=>{
  const [a,b]=pair(5),c=ctx([a,b],[10,4]);a.position=25;const before=a.hp;weaponAttack(b,a,c);
  expect(c.events.find(e=>e.type==='attack')).toMatchObject({hit:false});expect(a.hp).toBe(before);expect(a.reaction).toBe(0);expect(c.events.find(e=>e.type==='cutting-words')).toMatchObject({kind:'attack',roll:4});
});
it('Cutting Words cannot cancel a natural critical but may reduce its damage roll',()=>{
  const [a,b]=pair(5),c=ctx([a,b],[20,1,1,3]);a.position=25;weaponAttack(b,a,c);
  expect(c.events.find(e=>e.type==='attack').critical).toBe(true);expect(c.events.find(e=>e.type==='cutting-words').kind).toBe('damage');
});
it('Cutting Words reduces the shared Magic Missile damage roll before multiplying the darts',()=>{
  const [a]=pair(6),b=createActor(buildNpcTemplate('wizard-evoker',6).profile,1,'balanced'),c=ctx([a,b],[4,3]);a.spellcasting.known=[];b.spellcasting.known=['magic-missile'];const before=a.hp;
  expect(castSpell(b,'magic-missile',a,c,{level:1}).damage).toBe(6);expect(a.hp).toBe(before-6);expect(c.events.find(e=>e.type==='cutting-words').roll).toBe(3);
});
it('Cutting Words fails against deafness, charm immunity and unavailable speech/reactions',()=>{
  const [a,b]=pair(7),c=ctx([a,b]);b.conditions.push('deafened');
  expect(a.capabilities.incomingAttackAdjustment({actor:a,attacker:b,total:armorClass(a)+1,ac:armorClass(a),...c})).toBe(0);
  b.conditions=[];a.effects.push({condition:'silenced'});expect(a.capabilities.damageRollReduction({actor:a,source:b,...c})).toBe(0);
  a.effects=[];const p=createActor(buildNpcTemplate('paladin-devotion',7).profile,1,'balanced');expect(a.capabilities.damageRollReduction({actor:a,source:p,...c})).toBe(0);
});
it('Peerless Skill spends an inspiration use on the Bard own ability check, while Cutting Words can oppose an enemy check',()=>{
  const [a,b]=pair(14),c=ctx([a,b],[1,10]);const before=a.resources['bardic-inspiration'];expect(abilityCheck(a,'int',12,c)).toBeGreaterThanOrEqual(12);expect(a.resources['bardic-inspiration']).toBe(before-1);
  c.dice={roll:()=>5};expect(a.capabilities.opposingCheckAdjustment({actor:a,creature:b,total:20,dc:18,...c})).toBe(5);expect(a.reaction).toBe(0);
});
it('Countercharm gives only hearing-dependent fear/charm save advantage until the next turn ends',()=>{
  const [a,b]=pair(6),c=ctx([a,b],[1,20]);countercharm(a,c);expect(a.action).toBe(0);expect(save(a,'wis',15,c,{condition:'frightened'})).toBe(true);expect(c.events.at(-1).rolls).toHaveLength(2);
  a.turns++;expireEffects(a,'untilSourceEnd',c);expect(a.effects.some(e=>e.id==='countercharm')).toBe(false);
});
it('Superior Inspiration restores exactly one use only if none remain at initiative',()=>{
  const [a,b]=pair(20),c=ctx([a,b]);a.resources['bardic-inspiration']=0;a.capabilities.onInitiative({actor:a,...c});expect(a.resources['bardic-inspiration']).toBe(1);a.capabilities.onInitiative({actor:a,...c});expect(a.resources['bardic-inspiration']).toBe(1);
});
it('replays every Bard level against martial and spellcasting opponents without mutating snapshots',()=>{
  for(let level=1;level<=20;level++)for(const model of ['fighter-bulwark','wizard-evoker']){
    const input={snapshots:[{profile:buildNpcTemplate('bard-lore',level).profile,strategy:'balanced'},{profile:buildNpcTemplate(model,level).profile,strategy:'aggressive'}],seed:String(level).padStart(64,'3')},original=JSON.stringify(input);expect(simulateV2(input)).toEqual(simulateV2(input));expect(JSON.stringify(input)).toBe(original);
  }
});
