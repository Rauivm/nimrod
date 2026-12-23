import {it,expect} from 'vitest';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {createActor} from '../src/services/arena/v2/capabilities.js';
import {castSpell,completePendingSpell,discardPendingSpell} from '../src/services/arena/v2/spells.js';
import {weaponAttack,canReact,speed,save} from '../src/services/arena/v2/combat.js';
import {armorClass} from '../src/services/arena/v2/rules.js';
import {endEffects} from '../src/services/arena/v2/effects.js';
const actor=(id='wizard-evoker',slot=0)=>createActor(buildNpcTemplate(id,5).profile,slot,'balanced');
function ctx(actors,values=[]){const events=[];return {actors,events,turnId:1,activeSlot:0,emit:e=>events.push(e),dice:{roll(s){const n=values.shift();if(!n||n>s)throw Error(`Unexpected d${s}: ${n}`);return n;}}};}
const slowed=a=>a.effects.push({id:'slow',slow:true,noReactions:true,speedFactor:.5,ac:-2,savePenalty:{dex:2}});
it('Slow applies movement, AC and Dexterity penalties; reactions return when the effect ends without spending a reaction',()=>{
  const a=actor(),b=actor('fighter-bulwark',1),c=ctx([a,b],[1,11,20]);a.spellcasting.known=['slow'];const ac=armorClass(b);castSpell(a,'slow',b,c);
  expect(speed(b)).toBe(15);expect(armorClass(b)).toBe(ac-2);expect(canReact(b)).toBe(false);expect(save(b,'dex',11,c)).toBe(true);endEffects(b,c);expect(canReact(b)).toBe(true);expect(b.reaction).toBe(1);
});
it('Slow permits only one melee/ranged attack even if Extra Attack or a multi-beam spell would grant more',()=>{
  const a=actor('fighter-bulwark'),b=actor('wizard-evoker',1),c=ctx([a,b],[15,4]);b.spellcasting.known=[];a.position=25;slowed(a);weaponAttack(a,b,c);expect(weaponAttack(a,b,c)).toBe(false);expect(c.events.filter(e=>e.type==='attack')).toHaveLength(1);
  const w=actor('warlock-fiend'),t=actor('fighter-bulwark',1),d=ctx([w,t],[5,15,5]);slowed(w);w.spellcasting.known=['eldritch-blast'];castSpell(w,'eldritch-blast',t,d);expect(d.events.filter(e=>e.type==='spell-attack')).toHaveLength(1);
});
it('an action spell delayed by Slow finishes on the next action with one slot/material payment',()=>{
  const a=actor(),b=actor('fighter-bulwark',1),c=ctx([a,b],[15,4]);a.spellcasting.known=['magic-missile'];slowed(a);const slots=a.spellcasting.slots[1],hp=b.hp;
  expect(castSpell(a,'magic-missile',b,c).delayed).toBe(true);expect(b.hp).toBe(hp);expect(a.spellcasting.slots[1]).toBe(slots-1);
  a.action=1;a.turns++;c.turnId++;completePendingSpell(a,c);expect(b.hp).toBe(hp-15);expect(a.action).toBe(0);expect(a.spellcasting.slots[1]).toBe(slots-1);expect(a.pendingSpell).toBeNull();
});
it('interrupted delayed spells are wasted without refunds and Slow forbids action plus bonus action in either order',()=>{
  const a=actor(),b=actor('fighter-bulwark',1),c=ctx([a,b],[15]);a.spellcasting.known=['magic-missile'];slowed(a);castSpell(a,'magic-missile',b,c);const slots=a.spellcasting.slots[1];discardPendingSpell(a,c,'incapacitated');expect(a.spellcasting.slots[1]).toBe(slots);expect(c.events.at(-1)).toMatchObject({type:'spell-wasted'});
  const s=actor('sorcerer-draconic'),t=actor('fighter-bulwark',1),d=ctx([s,t],[4]);slowed(s);s.choices.metamagic=['quickened-spell','subtle-spell'];s.spellcasting.known=['magic-missile','fire-bolt'];castSpell(s,'magic-missile',t,d,{metamagic:['quickened-spell']});expect(()=>castSpell(s,'fire-bolt',t,d)).toThrow('Ação');
});

it('Slow delays an action spell on exactly 11 and resolves it normally on exactly 10',()=>{
  for(const roll of [10,11]){const a=actor(),b=actor('fighter-bulwark',1),c=ctx([a,b],[roll,4]);a.spellcasting.known=['magic-missile'];slowed(a);const result=castSpell(a,'magic-missile',b,c);expect(!!result.delayed).toBe(roll===11);}
});
