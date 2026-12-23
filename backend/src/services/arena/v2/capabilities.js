import {proficiency,modifier,CLASS_RULES} from './rules.js';
import {barbarian} from './classes/barbarian.js';
import {rogue} from './classes/rogue.js';
import {monk} from './classes/monk.js';
import {initializeSpellcasting} from './spellState.js';
import {wizard} from './classes/wizard.js';
import {cleric} from './classes/cleric.js';
import {paladin} from './classes/paladin.js';
import {ranger} from './classes/ranger.js';
import {bard} from './classes/bard.js';
import {sorcerer} from './classes/sorcerer.js';
import {warlock} from './classes/warlock.js';
import {druid} from './classes/druid.js';

// Progression constructs capabilities; the turn engine dispatches hooks, not
// class names. Resource counters belong to an isolated duel, never the Actor.
const fighter=p=>({
  attacks:p.level>=20?4:p.level>=11?3:p.level>=5?2:1,
  critical:p.level>=15?18:p.level>=3?19:20,
  initiative:p.level>=7?Math.ceil(proficiency(p.level)/2):0,
  checkBonus:(a,ability,factor)=>p.level>=7&&['str','dex','con'].includes(ability)&&factor===0?Math.ceil(proficiency(p.level)/2):0,
  resources:{'second-wind':1,'action-surge':p.level>=17?2:p.level>=2?1:0,indomitable:p.level>=17?3:p.level>=13?2:p.level>=9?1:0},
  turnStart:p.level>=18?[({actor,heal})=>{if(actor.hp>0&&actor.hp<=actor.maxHp/2)heal(actor,5+modifier(actor.abilities.con),'survivor');}]:[],
});
const registry={fighter,barbarian,rogue,monk,bard,cleric,druid,paladin,ranger,sorcerer,warlock,wizard};
export function capabilities(profile) {
  const factory=registry[profile.class];if(!factory)throw new Error('Missing class capability implementation');
  return factory(profile);
}
export function createActor(profile,slot,strategy) {
  const c=capabilities(profile);c.saves=c.saveProficiencies || CLASS_RULES[profile.class].saves;
  const actor={...profile,slot,strategy,hp:profile.maxHp,temporaryHp:0,capabilities:c,resources:{...c.resources},
    reaction:1,bonus:1,action:1,objectInteraction:1,position:slot===0?0:30,dodging:false,concentration:null,effects:[],turns:0,
    spellcasting:initializeSpellcasting(profile),materials:structuredClone(profile.materials||{}),choices:structuredClone(profile.choices||{}),...structuredClone(c.initial || {})};
  c.configureActor?.(actor);c.configureCasting?.(actor);return actor;
}
