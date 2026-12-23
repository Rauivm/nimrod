import {attackPolicies2024,lightAttack2024} from './attackMechanics.js';
import {featPolicies2024} from './feats.js';
import {fighter2024} from './classes/fighter.js';
import {monk2024,martialArtsAvailable} from './classes/monk.js';
import {basicArmorClass2024} from './equipment.js';
import {resourceDefinitions2024,createResources} from './resources.js';
import {canWield2024,grappleMovementCost2024,dragGrappled2024} from './unarmed.js';
import {gearBonusPolicy2024,escapeRope2024,coatedFirePackets2024} from './gear.js';
import {chooseWeapon2024,readyAttackWeapon2024} from './weaponChoice.js';
import {speciesCapabilities2024,speciesPrepareCombat2024} from './species.js';

export function createActor2024(profile,slot,strategy){
  const p=structuredClone(profile),fighter=p.progression.levels.fighter?fighter2024(p):null,monk=p.progression.levels.monk?monk2024(p):null;
  const c={...attackPolicies2024(),...featPolicies2024(p),canWieldWeapon:canWield2024,additionalMovementCost:grappleMovementCost2024,onMove:dragGrappled2024,attacks:p.progression.attacks,critical:20,saves:p.progression.saves,armorClass:basicArmorClass2024,
    turnStart:[],turnEnd:[],...(fighter||{})};
  // Hooks are composed per capability; multiclass never discards one class's
  // resources/levels or guesses a single-class substitute.
  if(monk){for(const key of ['speed','onInitiative','beforeAction','closeRange'])c[key]=monk[key];}
  Object.assign(c,speciesCapabilities2024(p));
  c.beforeAction=context=>{speciesPrepareCombat2024(context);chooseWeapon2024(context);monk?.beforeAction(context);};c.readyWeapon=readyAttackWeapon2024;
  c.incomingDamagePackets=coatedFirePackets2024;
  c.action=({actor,...context})=>escapeRope2024(actor,context);
  c.bonusAction=context=>gearBonusPolicy2024(context)||monk?.bonusAction(context)||lightAttack2024(context);
  const resourceDefinitions=resourceDefinitions2024(p.progression,{lucky:p.feats.includes('lucky'),humanResourceful:p.species.id==='human'&&p.species.rules==='2024'});
  const actor={...p,slot,strategy,capabilities:c,resourceDefinitions,resources:createResources(resourceDefinitions),
    hp:p.maxHp,temporaryHp:0,action:1,bonus:1,reaction:1,objectInteraction:1,position:slot===0?0:30,elevation:0,dodging:false,concentration:null,effects:[],turns:0,
    spellcasting:null,materials:{},choices:{},ammunition:0};
  actor.size=p.species.size;actor.martialArts=martialArtsAvailable(actor);return actor;
}
