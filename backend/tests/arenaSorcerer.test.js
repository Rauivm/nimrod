import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {validateProfile,modifier,armorClass} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {weaponAttack,moveActor,canHarm,endConcentration} from '../src/services/arena/v2/combat.js';
import {flexibleCasting,dragonWings,draconicPresence} from '../src/services/arena/v2/classes/sorcerer.js';
import {castSpell} from '../src/services/arena/v2/spells.js';
import {endEffects} from '../src/services/arena/v2/effects.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
import {v2Character} from './arenaV2Fixtures.js';
import {adaptV2} from '../src/services/arena/v2/characterAdapter.js';
const pair=level=>[createActor(buildNpcTemplate('sorcerer-draconic',level).profile,0,'aggressive'),createActor(buildNpcTemplate('fighter-bulwark',level).profile,1,'balanced')];
function ctx(actors,values=[]){const events=[];return {actors,events,turnId:1,activeSlot:0,round:1,emit:e=>events.push(e),dice:{roll(s){const n=values.shift();if(!n||n>s)throw Error(`Unexpected d${s}: ${n}`);return n;}}};}
const next=(a,c)=>{a.action=1;a.bonus=1;a.reaction=1;a.objectInteraction=1;a.turns++;c.turnId++;};
it('validates Draconic HP/AC, ancestry, metamagic count and real synchronized choices at every level',()=>{
  for(let level=1;level<=20;level++){const f=v2Character('sorcerer-draconic',level);expect(adaptV2(f.character,f.selection).maxHp).toBe(f.profile.maxHp);expect(armorClass(f.profile)).toBe(13+modifier(f.profile.abilities.dex));}
  const p=buildNpcTemplate('sorcerer-draconic',3).profile;expect(()=>validateProfile({...p,choices:{...p.choices,metamagic:['quickened-spell']}})).toThrow('nível');
  const f=v2Character('sorcerer-draconic',3);f.character.arena_source.items=f.character.arena_source.items.filter(i=>i.system.identifier!=='quickened-spell');expect(()=>adaptV2(f.character,f.selection)).toThrow('ausente');
});
it('Flexible Casting spends the actual bonus action and correct creation cost without exceeding sorcery point maximum',()=>{
  const [a,b]=pair(5),c=ctx([a,b]),before=a.spellcasting.slots[2];expect(flexibleCasting(a,c,{createSlot:2})).toBe(true);expect(a.resources['sorcery-points']).toBe(2);expect(a.spellcasting.slots[2]).toBe(before+1);expect(a.bonus).toBe(0);
  a.bonus=1;expect(flexibleCasting(a,c,{consumeSlot:2})).toBe(true);expect(a.resources['sorcery-points']).toBe(4);a.bonus=1;expect(flexibleCasting(a,c,{createSlot:3})).toBe(false);
  a.bonus=1;flexibleCasting(a,c,{consumeSlot:2});expect(a.resources['sorcery-points']).toBe(5);
});
it('Quickened Spell pays two points and permits only an action cantrip in the same turn',()=>{
  const [a,b]=pair(3),c=ctx([a,b],[4,15,4]);a.choices.metamagic=['quickened-spell','subtle-spell'];a.spellcasting.known=['magic-missile','fire-bolt'];
  castSpell(a,'magic-missile',b,c,{level:1,metamagic:['quickened-spell']});expect(a.bonus).toBe(0);expect(a.action).toBe(1);expect(a.resources['sorcery-points']).toBe(1);
  expect(()=>castSpell(a,'magic-missile',b,c,{level:1})).toThrow('truque');expect(castSpell(a,'fire-bolt',b,c).damage).toBe(4);expect(a.action).toBe(0);
});
it('Empowered Spell rerolls only the permitted number of damage dice, keeps the new result and pays once',()=>{
  const [a,b]=pair(5),c=ctx([a,b],[1,1,6,6,6,6,6,6,6,1]);a.choices.metamagic=['empowered-spell','subtle-spell'];a.spellcasting.known=['fireball'];
  const result=castSpell(a,'fireball',b,c);expect(result.damage).toBe(43);expect(a.resources['sorcery-points']).toBe(4);expect(c.events.find(e=>e.type==='empowered-spell-reroll')).toMatchObject({initial:1,value:1});expect(c.events.filter(e=>e.type==='metamagic')).toHaveLength(1);
});
it('Elemental Affinity adds Charisma once to matching spell damage and buys resistance only with a point',()=>{
  const [a,b]=pair(6),c=ctx([a,b],[15,9,9]);a.strategy='defensive';a.spellcasting.known=['fire-bolt'];
  expect(castSpell(a,'fire-bolt',b,c).damage).toBe(18+modifier(a.abilities.cha));expect(a.resources['sorcery-points']).toBe(5);expect(a.effects.find(e=>e.id==='elemental-affinity').resistance).toBe('fire');
});
it('Heightened Spell imposes disadvantage only on the first saving throw, not every repeat',()=>{
  const [a,b]=pair(10),c=ctx([a,b],[20,1,20]);a.choices.metamagic=['heightened-spell','empowered-spell','subtle-spell'];a.spellcasting.known=['hold-person'];b.resources.indomitable=0;
  expect(castSpell(a,'hold-person',b,c,{level:2,metamagic:['heightened-spell']}).affected).toBe(true);endEffects(b,c);
  expect(c.events.filter(e=>e.type==='saving-throw').map(e=>e.rolls.length)).toEqual([2,1]);expect(a.resources['sorcery-points']).toBe(7);
});
it('Distant Spell changes touch to 30 feet; Extended Spell doubles a legal duration',()=>{
  const [a,b]=pair(3),c=ctx([a,b],[15,15,5]);a.choices.metamagic=['distant-spell','extended-spell'];a.spellcasting.known=['shocking-grasp','blur'];
  expect(castSpell(a,'shocking-grasp',b,c,{metamagic:['distant-spell']}).damage).toBe(5);next(a,c);castSpell(a,'blur',a,c,{metamagic:['extended-spell']});expect(a.effects.find(e=>e.id==='blur').expires).toBe(a.turns+20);expect(a.resources['sorcery-points']).toBe(1);
});
it('Subtle Spell without material components cannot be Counterspelled, while material components remain perceptible',()=>{
  const [a]=pair(5),b=createActor(buildNpcTemplate('wizard-evoker',5).profile,1,'balanced'),c=ctx([a,b],[15,6,6]);a.choices.metamagic=['subtle-spell','extended-spell'];a.spellcasting.known=['fire-bolt','fireball'];b.spellcasting.known=['counterspell'];
  expect(castSpell(a,'fire-bolt',b,c,{metamagic:['subtle-spell']}).damage).toBe(12);expect(b.reaction).toBe(1);next(a,c);expect(castSpell(a,'fireball',b,c,{metamagic:['subtle-spell']}).countered).toBe(true);expect(b.reaction).toBe(0);
});
it('Careful Spell makes selected saves succeed but still deals the spell half damage',()=>{
  const [a,b]=pair(5),c=ctx([a,b],Array(8).fill(6));a.choices.metamagic=['careful-spell','subtle-spell'];a.spellcasting.known=['fireball'];
  expect(castSpell(a,'fireball',b,c,{metamagic:['careful-spell'],carefulTargets:[1]}).damage).toBe(24);expect(c.events.find(e=>e.type==='saving-throw')).toMatchObject({automatic:true,reason:'careful-spell'});
});
it('Twinned Spell pays once, requires a different target and never duplicates a multi-beam spell against the same creature',()=>{
  const [a,b]=pair(3),other=createActor(buildNpcTemplate('wizard-evoker',3).profile,2,'balanced'),c=ctx([a,b,other],[15,4,15,4]);other.spellcasting.known=[];a.choices.metamagic=['twinned-spell','subtle-spell'];a.spellcasting.known=['ray-of-frost','scorching-ray'];
  castSpell(a,'ray-of-frost',b,c,{metamagic:['twinned-spell'],additionalTargets:[2]});expect(c.events.filter(e=>e.type==='spell-cast')).toHaveLength(1);expect(c.events.filter(e=>e.type==='spell-attack')).toHaveLength(2);expect(a.resources['sorcery-points']).toBe(2);
  next(a,c);expect(()=>castSpell(a,'scorching-ray',b,c,{metamagic:['twinned-spell'],additionalTargets:[1]})).toThrow('alvo único');
});
it('Dragon Wings consume a bonus action, confer real flight and cause a fall when dismissed aloft',()=>{
  const [a,b]=pair(14),c=ctx([a,b],[3,4]);a.movementRemaining=30;dragonWings(a,c);moveActor(a,a.position,c,{elevation:20});expect(a.elevation).toBe(20);expect(a.movementRemaining).toBe(10);expect(a.bonus).toBe(0);expect(weaponAttack(b,a,c)).toBe(false);
  const hp=a.hp;a.bonus=1;dragonWings(a,c);expect(a.elevation).toBe(0);expect(a.hp).toBe(hp-7);expect(a.conditions).toContain('prone');
});
it('Draconic Presence spends five points, uses concentration and gives 24-hour immunity after a successful save',()=>{
  const [a,b]=pair(18),c=ctx([a,b],[1,20]);b.resources.indomitable=0;draconicPresence(a,c,{condition:'charmed'});expect(a.resources['sorcery-points']).toBe(13);expect(a.action).toBe(0);
  a.capabilities.onOtherTurnStart({actor:a,target:b,...c});expect(canHarm(b,a)).toBe(false);expect(weaponAttack(b,a,c)).toBe(false);
  a.capabilities.onOtherTurnStart({actor:a,target:b,...c});expect(canHarm(b,a)).toBe(true);expect(b.effects.some(e=>e.id==='draconic-presence-immunity')).toBe(true);endConcentration(a,c);expect(a.effects.some(e=>e.id==='draconic-presence')).toBe(false);
});
it('replays Sorcerer levels 1–20 against ranged, melee and spellcasting opponents with finite resources',()=>{
  for(let level=1;level<=20;level++)for(const model of ['fighter-bulwark','ranger-hunter','wizard-evoker']){
    const input={snapshots:[{profile:buildNpcTemplate('sorcerer-draconic',level).profile,strategy:'aggressive'},{profile:buildNpcTemplate(model,level).profile,strategy:'balanced'}],seed:String(level).padStart(64,'4')};expect(simulateV2(input)).toEqual(simulateV2(input));
  }
});
