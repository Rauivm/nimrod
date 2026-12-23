import {attackPolicies2024,lightAttack2024} from './attackMechanics.js';
import {featPolicies2024} from './feats.js';
import {fighter2024} from './classes/fighter.js';
import {monk2024,martialArtsAvailable} from './classes/monk.js';
import {basicArmorClass2024} from './equipment.js';
import {resourceDefinitions2024,classResourceDefinitions2024,createResources} from './resources.js';
import {canWield2024,grappleMovementCost2024,dragGrappled2024} from './unarmed.js';
import {gearBonusPolicy2024,escapeRope2024,coatedFirePackets2024} from './gear.js';
import {chooseWeapon2024,readyAttackWeapon2024} from './weaponChoice.js';
import {speciesCapabilities2024,speciesPrepareCombat2024} from './species.js';
import {has,moveActor,speed,incapacitated,distance,currentWeaponSpec} from './combat.js';
import {removeEffects} from './effects.js';
import {auraPolicies2024} from './auras.js';
import {barbarian2024} from './classes/barbarian.js';
import {rogue2024} from './classes/rogue.js';
import {cleric2024,paladin2024,ranger2024,bard2024} from './classes/divine.js';
import {sorcerer2024,warlock2024,wizard2024} from './classes/arcane.js';
import {druid2024} from './classes/druid.js';
import {composeCapabilities2024} from './composeCapabilities.js';
import {initializeCasting2024,castingAction2024,castingBonus2024,castingRange2024,markPackets2024} from './casting.js';

const factories={fighter:fighter2024,monk:monk2024,barbarian:barbarian2024,rogue:rogue2024,bard:bard2024,cleric:cleric2024,paladin:paladin2024,ranger:ranger2024,sorcerer:sorcerer2024,warlock:warlock2024,wizard:wizard2024,druid:druid2024};
function endTurningFromIncapacitated({actor,...context}){
  if(actor.hp>0&&!incapacitated(actor))return;
  for(const target of context.actors)removeEffects(target,e=>e.turnedBy===actor.slot,context);
}

export function createActor2024(profile,slot,strategy,{classPackPolicy=null}={}){
  const p=structuredClone(profile),packs=p.classes.map(cls=>{const pack=factories[cls.id](p);return classPackPolicy?classPackPolicy(cls.id,pack,p):pack;});
  const base={...attackPolicies2024(),canWieldWeapon:canWield2024,additionalMovementCost:grappleMovementCost2024,onMove:dragGrappled2024,attacks:p.progression.attacks,critical:20,initiative:0,saves:p.progression.saves,turnStart:[],turnEnd:[],
    canMoveIncapacitated:actor=>!['stunned','paralyzed','petrified','unconscious'].some(c=>has(actor,c)),
    ...auraPolicies2024(),
    attackAdvantage:(actor,_attack,{target})=>actor.effects.some(e=>e.helped2024&&e.target===target.slot),
    onAttackRollResolved:({actor,...c})=>removeEffects(actor,e=>e.helped2024,c),
    afterDamage:endTurningFromIncapacitated,afterEffectAdded:endTurningFromIncapacitated,
    onIncapacitated:({actor,...c})=>{endTurningFromIncapacitated({actor,...c});const source=c.actors.find(a=>actor.effects.some(e=>e.turnedBy===a.slot));if(source)moveActor(actor,actor.position+Math.sign(actor.position-source.position||1)*speed(actor),c);},
    beforeAction:context=>{speciesPrepareCombat2024(context);if(!context.actor.form)chooseWeapon2024(context);},readyWeapon:readyAttackWeapon2024,incomingDamagePackets:coatedFirePackets2024,
    attackActionTarget:({actor,...context})=>{
      if(actor.strategy==='aggressive')return;
      const spec=currentWeaponSpec(actor),range=spec[3].includes('ranged')?spec[6]:spec[3].includes('reach')?10:5;
      return context.actors.find(a=>a.companionKind&&a.team!==actor.team&&a.hp>0&&distance(actor,a)<=range);
    },action:({actor,...context})=>escapeRope2024(actor,context),extraDamagePackets:markPackets2024};
  const c=composeCapabilities2024([base,featPolicies2024(p),...packs,speciesCapabilities2024(p),{action:castingAction2024,bonusAction:context=>gearBonusPolicy2024(context)||castingBonus2024(context)||lightAttack2024(context)}]);
  c.saves=[...new Set([...p.progression.saves,...c.additionalSaves||[]])];
  c.armorClass=actor=>actor.form?.ac??basicArmorClass2024(actor);
  c.preferredRange=(actor,target,context)=>actor.form?5:castingRange2024(actor,target,context);
  const resourceDefinitions={...resourceDefinitions2024(p.progression,{lucky:p.feats.includes('lucky'),humanResourceful:p.species.id==='human'&&p.species.rules==='2024'}),...classResourceDefinitions2024(p)};
  const actor={...p,slot,team:slot,strategy,capabilities:c,resourceDefinitions,resources:createResources(resourceDefinitions),
    hp:p.maxHp,temporaryHp:0,action:1,bonus:1,reaction:1,objectInteraction:1,position:slot===0?0:30,elevation:0,dodging:false,concentration:null,effects:[],turns:0,
    spellcasting:initializeCasting2024(p),materials:{},choices:{},ammunition:0};
  actor.unarmedType=p.classOptions?.monk?.unarmedType||'bludgeoning';
  actor.size=p.species.size;actor.martialArts=martialArtsAvailable(actor);return actor;
}
