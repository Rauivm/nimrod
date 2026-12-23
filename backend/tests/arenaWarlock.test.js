import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {validateProfile,modifier,fromLegacy} from '../src/services/arena/v2/rules.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {weaponAttack,attackRoll,damage,save} from '../src/services/arena/v2/combat.js';
import {castSpell} from '../src/services/arena/v2/spells.js';
import {spellPayment} from '../src/services/arena/v2/spellState.js';
import {canSee} from '../src/services/arena/v2/visibility.js';
import {eldritchMaster} from '../src/services/arena/v2/classes/warlock.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
import {v2Character} from './arenaV2Fixtures.js';
import {adaptV2} from '../src/services/arena/v2/characterAdapter.js';
const pair=(level,model='warlock-fiend')=>{const target=buildNpcTemplate('fighter-bulwark',level).profile;return [createActor(buildNpcTemplate(model,level).profile,0,'balanced'),createActor(target.format===2?target:fromLegacy(target),1,'balanced')];};
function ctx(actors,values=[]){const events=[];return {actors,events,turnId:1,activeSlot:0,round:1,emit:e=>events.push(e),dice:{roll(s){const n=values.shift();if(!n||n>s)throw Error(`Unexpected d${s}: ${n}`);return n;}}};}
const next=(a,c)=>{a.action=1;a.bonus=1;a.reaction=1;a.turns++;c.turnId++;};
it('validates both pact models and every level from actual Foundry fields with finite pact/arcanum resources',()=>{
  for(const model of ['warlock-fiend','warlock-blade'])for(let level=1;level<=20;level++){const f=v2Character(model,level);expect(adaptV2(f.character,f.selection).class).toBe('warlock');}
  const p=buildNpcTemplate('warlock-fiend',5).profile;expect(()=>validateProfile({...p,choices:{...p.choices,pact:'chain'}})).toThrow('pact');
  expect(()=>validateProfile({...p,choices:{...p.choices,invocations:['agonizing-blast','lifedrinker','devils-sight']}})).toThrow('pré-requisito');
  const blade=buildNpcTemplate('warlock-blade',5).profile;expect(()=>validateProfile({...blade,weapon:'unarmed',twoHanded:false,choices:{...blade.choices,pactWeapon:'unarmed'}})).toThrow('ataque desarmado');
  const f=v2Character('warlock-fiend',5);f.character.arena_source.system.spells.pact.max=9;expect(()=>adaptV2(f.character,f.selection)).toThrow('pacto');
});
it('Pact Magic casts at the real pact level and consumes pact uses rather than fabricated ordinary slots',()=>{
  const [a,b]=pair(5),c=ctx([a,b],[1,...Array(8).fill(3)]);a.spellcasting.known=['fireball'];const before=a.spellcasting.pact.uses;
  expect(castSpell(a,'fireball',b,c).damage).toBe(24);expect(a.spellcasting.pact.uses).toBe(before-1);expect(a.spellcasting.slots.every(n=>n===0)).toBe(true);expect(c.events.find(e=>e.type==='spell-cast')).toMatchObject({level:3,payment:'pact'});
});
it('Armor of Shadows and Fiendish Vigor cast at their granted base level without consuming pact uses',()=>{
  const [a,b]=pair(9),c=ctx([a,b],[3]),before=a.spellcasting.pact.uses;
  castSpell(a,'mage-armor',a,c);next(a,c);castSpell(a,'false-life',a,c);expect(a.temporaryHp).toBe(7);expect(a.spellcasting.pact.uses).toBe(before);expect(spellPayment(a,'false-life',2)).toBeNull();expect(spellPayment(a,'false-life',5).kind).toBe('pact');
});
it('Agonizing Blast adds Charisma to each beam and Repelling Blast pushes ten feet on each successful hit',()=>{
  const [a,b]=pair(10),c=ctx([a,b],[15,7,15,8]);a.spellcasting.known=['eldritch-blast'];
  expect(castSpell(a,'eldritch-blast',b,c).damage).toBe(15+2*modifier(a.abilities.cha));expect(b.position).toBe(50);expect(c.events.filter(e=>e.type==='spell-attack')).toHaveLength(2);
});
it('Thirsting Blade grants two attacks only with the pact weapon and Lifedrinker adds flat necrotic damage',()=>{
  const [a,b]=pair(12,'warlock-blade'),c=ctx([a,b],[15,3,4]);a.position=25;
  expect(a.capabilities.attacks(a)).toBe(2);weaponAttack(a,b,c);expect(c.events.filter(e=>e.type==='damage').find(e=>e.damageType==='necrotic').damage).toBe(Math.max(1,modifier(a.abilities.cha)));expect(c.events.filter(e=>e.type==='damage').every(e=>e.magical)).toBe(true);
  a.weaponStowed=true;a.objectInteraction=0;expect(a.capabilities.attacks(a)).toBe(1);
});
it('Dark One Own Luck adds a real d10 once to a failed save/check without turning automatic failures into rolls',()=>{
  const [a,b]=pair(6),c=ctx([a,b],[10,7]);expect(save(a,'wis',20,c)).toBe(true);expect(a.resources['dark-ones-own-luck']).toBe(0);expect(c.events.find(e=>e.type==='dark-ones-own-luck').roll).toBe(7);
});
it('Fiendish Resilience applies to magical spells but is bypassed by magical weapon damage',()=>{
  const [a,b]=pair(10),c=ctx([a,b]);a.spellcasting.known=[];const hp=a.hp;
  expect(damage(a,10,'fire',c,{source:1,magical:true})).toBe(5);expect(damage(a,10,'fire',c,{source:1,magical:true,weapon:'longsword'})).toBe(10);expect(damage(a,10,'fire',c,{source:1,weapon:'longsword'})).toBe(5);expect(a.hp).toBe(hp-20);
});
it('Dark One Blessing grants non-stacking temporary HP only when the Warlock actually reduces the opponent to zero',()=>{
  const [a,b]=pair(1),c=ctx([a,b],[20,1,1]);a.spellcasting.known=['eldritch-blast'];b.hp=1;castSpell(a,'eldritch-blast',b,c);expect(a.temporaryHp).toBe(1+modifier(a.abilities.cha));a.capabilities.onKnockoutTarget({actor:a,target:b,...c});expect(a.temporaryHp).toBe(1+modifier(a.abilities.cha));
});
it('Hurl Through Hell removes the victim from further beams and returns it at the end of the Warlock next turn for 10d10',()=>{
  const [a,b]=pair(14),c=ctx([a,b],[15,5]);a.spellcasting.known=['eldritch-blast'];castSpell(a,'eldritch-blast',b,c);
  expect(c.events.filter(e=>e.type==='spell-attack')).toHaveLength(1);expect(b.absent.owner).toBe(0);expect(weaponAttack(b,a,c)).toBe(false);expect(a.resources['hurl-through-hell']).toBe(0);
  a.capabilities.turnEnd[0]({actor:a,...c});expect(b.absent).not.toBeNull();a.turns++;c.dice={roll:()=>1};a.capabilities.turnEnd[0]({actor:a,...c});expect(b.absent).toBeNull();expect(c.events.find(e=>e.type==='hurl-through-hell-dice').rolls).toHaveLength(10);
});
it('Mystic Arcanum is a separate single use and Power Word Kill respects its HP limit and Death Ward',()=>{
  for(const ward of [false,true]){
    const [a,b]=pair(17),c=ctx([a,b]);b.hp=100;if(ward)b.effects.push({id:'death-ward',deathWard:true});
    castSpell(a,'power-word-kill',b,c);expect(a.spellcasting.arcanum[9]).toBe(0);expect(b.hp).toBe(ward?100:0);expect(c.events.some(e=>e.type==='damage')).toBe(false);
  }
});
it('Darkness blocks sight and Counterspell while Devil Sight grants the correct asymmetric attack modifiers',()=>{
  const [a,b]=pair(7),c=ctx([a,b],[15,10,5,15,10,5]);castSpell(a,'darkness',a,c);expect(canSee(a,b,c)).toBe(true);expect(canSee(b,a,c)).toBe(false);
  next(a,c);castSpell(a,'eldritch-blast',b,c);expect(c.events.filter(e=>e.type==='spell-attack').every(e=>e.advantage&&!e.disadvantage)).toBe(true);
  a.capabilities.devilSight=false;c.dice={roll:()=>10};const blind=attackRoll(a,b,c,{bonus:5});expect(blind.advantage).toBe(true);expect(blind.disadvantage).toBe(true);expect(blind.rolls).toHaveLength(1);
});
it('Eldritch Master takes ten whole actions and grants no instantaneous recovery',()=>{
  const [a,b]=pair(20),c=ctx([a,b]);a.spellcasting.pact.uses=0;
  for(let i=0;i<10;i++){a.action=1;eldritchMaster(a,c);expect(a.action).toBe(0);expect(a.spellcasting.pact.uses).toBe(i===9?4:0);}
  expect(a.resources['eldritch-master']).toBe(0);
});
it('Hellish Rebuke requires real damage, visibility, a reaction and a pact slot',()=>{
  const [a,b]=pair(1),c=ctx([a,b],[1,3,4]);a.spellcasting.known=['hellish-rebuke'];expect(()=>castSpell(a,'hellish-rebuke',b,c,{reaction:true})).toThrow('sofrido dano');
  const before=b.hp;damage(a,2,'bludgeoning',c,{source:1});expect(a.reaction).toBe(0);expect(a.spellcasting.pact.uses).toBe(0);expect(b.hp).toBe(before-7);
});
it('replays every Warlock level against martial and spellcasting opponents using both pact loadouts',()=>{
  for(let level=1;level<=20;level++)for(const model of ['warlock-fiend','warlock-blade']){
    const input={snapshots:[{profile:buildNpcTemplate(model,level).profile,strategy:'balanced'},{profile:buildNpcTemplate(level%2?'monk-staff':'sorcerer-draconic',level).profile,strategy:'aggressive'}],seed:String(level).padStart(64,'5')};expect(simulateV2(input)).toEqual(simulateV2(input));
  }
});

it('Beguiling Influence grants only the two specified skill proficiencies',()=>{
  const p=buildNpcTemplate('warlock-fiend',2).profile;p.choices.invocations=['beguiling-influence','devils-sight'];const a=createActor(validateProfile(p),0,'balanced');expect(a.skills.dec).toBe(1);expect(a.skills.per).toBe(1);expect(a.skills.ath).toBe(1);
  const f=v2Character('warlock-fiend',2);f.selection.classChoices.invocations=['beguiling-influence','devils-sight'];f.character.arena_source.items.push({_id:'beguiling',type:'feat',name:'Beguiling',system:{identifier:'beguiling-influence',source:{rules:'2014'}}});expect(()=>adaptV2(f.character,f.selection)).toThrow();
});

it('chooses an action cantrip instead of Darkness after a bonus-action spell in the same turn',()=>{
  const [a,b]=pair(5),c=ctx([a,b],[15,3,15,3]);a.bonusSpellTurn=c.turnId;a.spellcasting.known=['darkness','eldritch-blast'];expect(a.capabilities.action({actor:a,target:b,...c})).toBe(true);expect(c.events.find(e=>e.type==='spell-cast').spell).toBe('eldritch-blast');
});
