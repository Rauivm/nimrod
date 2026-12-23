import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {validateProfile} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {castSpell,activateSpiritualWeapon,applyMovementZones} from '../src/services/arena/v2/spells.js';
import {damage,weaponAttack} from '../src/services/arena/v2/combat.js';
import {turnUndead} from '../src/services/arena/v2/classes/cleric.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
const pair=level=>[createActor(buildNpcTemplate('cleric-life',level).profile,0,'balanced'),createActor(buildNpcTemplate('fighter-bulwark',level).profile,1,'balanced')];
function ctx(actors,values=[]){const events=[];return {actors,events,turnId:1,activeSlot:0,round:1,emit:e=>events.push(e),dice:{roll(s){const n=values.shift();if(!n||n>s)throw Error(`Unexpected d${s}: ${n}`);return n;}}};}
it('requires all always-prepared Life domain spells without counting them against ordinary preparation',()=>{
  for(let level=1;level<=20;level++)expect(()=>validateProfile(buildNpcTemplate('cleric-life',level).profile)).not.toThrow();
  const p=buildNpcTemplate('cleric-life',7).profile;expect(p.spells).toContain('death-ward');expect(()=>validateProfile({...p,spells:p.spells.filter(s=>s!=='bless')})).toThrow('sempre preparadas');
  expect(()=>validateProfile({...p,weapon:'longsword'})).toThrow('proficiência');
  expect(()=>validateProfile({...p,choices:{spellMastery:['shield','misty-step']}})).toThrow('incompatível');
});
it('Preserve Life consumes Channel Divinity and cannot heal beyond half maximum or through Chill Touch',()=>{
  const [a,b]=pair(6),c=ctx([a,b]);a.hp=1;const cap=Math.floor(a.maxHp/2);
  expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);expect(a.hp).toBe(cap);expect(a.resources['channel-divinity']).toBe(1);
  a.hp=1;a.effects.push({condition:'no-healing'});a.spellcasting.known=[];a.position=100;
  a.capabilities.action({actor:a,target:b,...c});expect(a.hp).toBe(1);expect(a.resources['channel-divinity']).toBe(1);
});
it('Disciple of Life adds 2 + spell level; Supreme Healing maximizes healing dice but not other dice',()=>{
  let [a,b]=pair(1),c=ctx([a,b],[2]);a.hp=1;
  expect(castSpell(a,'cure-wounds',a,c).healed).toBe(8); // 2 + Wisdom 3 + Disciple 3
  [a,b]=pair(17);c=ctx([a,b]);a.hp=1;
  expect(castSpell(a,'cure-wounds',a,c,{level:1}).healed).toBe(16); // 8 + Wisdom 5 + Disciple 3
  expect(c.events.find(e=>e.type==='spell-healing-dice').maximum).toBe(true);
});
it('Blessed Healer triggers only for another creature healed by a leveled spell',()=>{
  const [a,b]=pair(6),c=ctx([a,b],[1]);a.hp=1;b.hp=1;a.position=25;
  expect(castSpell(a,'cure-wounds',b,c).healed).toBe(8);expect(a.hp).toBe(4);
});
it('Divine Strike adds radiant dice once on the Cleric own turn, including critical scaling',()=>{
  const [a,b]=pair(14),c=ctx([a,b],[20,1,1,1,1,1,1,10,1]);a.position=25;
  weaponAttack(a,b,c);weaponAttack(a,b,c);expect(c.events.filter(e=>e.type==='divine-strike')).toHaveLength(1);
  expect(c.events.find(e=>e.type==='divine-strike').rolls).toHaveLength(4);
  c.activeSlot=1;c.turnId++;c.dice={roll:()=>10};weaponAttack(a,b,c,{reaction:true});expect(c.events.filter(e=>e.type==='divine-strike')).toHaveLength(1);
});
it('Divine Intervention makes the real percentile test once, becomes automatic at 20 and does not spend a spell slot',()=>{
  for(const [level,roll,success] of [[10,11,false],[10,10,true],[20,null,true]]){
    const [a,b]=pair(level),c=ctx([a,b],roll?[roll]:[]);a.resources['channel-divinity']=0;a.hp=1;const slots=[...a.spellcasting.slots];
    a.capabilities.action({actor:a,target:b,...c});expect(c.events.find(e=>e.type==='divine-intervention').success).toBe(success);expect(a.resources['divine-intervention']).toBe(0);expect(a.hp).toBe(success?Math.min(a.maxHp,71):1);expect(a.spellcasting.slots).toEqual(slots);
  }
});
it('Spiritual Weapon attacks on creation, moves up to 20 feet on a later bonus action and scales every two slot levels',()=>{
  const [a,b]=pair(7),c=ctx([a,b],[15,2,3,15,4,4]);a.spellcasting.known.push('spiritual-weapon');
  const before=b.hp;castSpell(a,'spiritual-weapon',b,c,{level:4});expect(b.hp).toBe(before-9);expect(a.bonus).toBe(0);expect(a.concentration).toBeNull();
  b.position=50;a.bonus=1;c.turnId++;a.otherSpellTurn=c.turnId;expect(activateSpiritualWeapon(a,b,c)).toBe(true);expect(a.effects.find(e=>e.id==='spiritual-weapon').position).toBe(50);expect(b.hp).toBe(before-21);
});
it('Guardian of Faith triggers on movement once per turn and expires after actually dealing 60 damage',()=>{
  const [a,b]=pair(7),c=ctx([a,b],[1,1,1]);b.resources.indomitable=0;castSpell(a,'guardian-of-faith',b,c);
  expect(a.effects.find(e=>e.id==='guardian-of-faith').position).toBe(20);
  for(let i=0;i<3;i++){c.turnId++;applyMovementZones(b,30,25,c);applyMovementZones(b,25,30,c);}
  expect(c.events.filter(e=>e.type==='damage').map(e=>e.damage)).toEqual([20,20,20]);expect(a.effects.some(e=>e.id==='guardian-of-faith')).toBe(false);
});
it('Death Ward prevents one damage knockout and then ends without becoming a permanent immunity',()=>{
  const [a,b]=pair(7),c=ctx([a,b]);a.hp=3;castSpell(a,'death-ward',a,c);damage(a,100,'force',c);expect(a.hp).toBe(1);expect(a.effects.some(e=>e.deathWard)).toBe(false);damage(a,1,'force',c);expect(a.hp).toBe(0);
});
it('Turn/Destroy Undead use Wisdom saves, true CR thresholds and the same finite Channel Divinity pool',()=>{
  const [a,b]=pair(8),c=ctx([a,b],[1]);b.creatureType='undead';b.challengeRating=1;b.resources.indomitable=0;
  expect(turnUndead(a,b,c)).toBe(true);expect(b.hp).toBe(0);expect(a.resources['channel-divinity']).toBe(1);
  b.hp=b.maxHp;b.challengeRating=2;c.dice={roll:()=>1};turnUndead(a,b,c);expect(b.effects.some(e=>e.turnedBy===0)).toBe(true);damage(b,1,'force',c);expect(b.effects.some(e=>e.turnedBy===0)).toBe(false);
});
it('simulates both Life loadouts at every level against Fighters and Wizards with identical replay',()=>{
  for(let level=1;level<=20;level++)for(const opponent of ['fighter-bulwark','wizard-evoker']){
    const input={snapshots:[{profile:buildNpcTemplate('cleric-life',level).profile,strategy:'balanced'},{profile:buildNpcTemplate(opponent,level).profile,strategy:'aggressive'}],seed:String(level).padStart(64,'0')};
    expect(simulateV2(input)).toEqual(simulateV2(input));
  }
});
