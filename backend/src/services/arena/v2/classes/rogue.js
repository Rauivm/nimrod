import {canReact} from '../combat.js';
import {has,incapacitated,distance,approach,rollDamage,speed,moveActor,dash} from '../combat.js';
import {WEAPONS} from '../rules.js';

export function rogue(p){
  const level=p.level;
  return {
    attacks:1,critical:20,initiative:0,resources:{'stroke-of-luck':level>=20?1:0},
    initial:{sneakTurn:null},turnStart:[],extraFirstTurn:level>=17,elusive:level>=18,
    saveProficiencies:level>=15?['dex','int','wis']:['dex','int'],evasion:level>=7,
    minimumCheck:(actor,ability,factor)=>level>=11&&factor>=1?10:null,
    beforeAction:({actor,target,emit,...context})=>{
      if(level>=2&&WEAPONS[actor.weapon][3].includes('ranged')&&distance(actor,target)<=5&&actor.bonus&&!has(actor,'grappled')&&!has(actor,'restrained')){
        actor.bonus--;actor.disengaged=true;approach(actor,target,{...context,emit});const feet=actor.movementRemaining??speed(actor);
        emit({type:'disengage',actor:actor.slot,bonusAction:true});moveActor(actor,actor.position-Math.sign(target.position-actor.position)*feet,{...context,emit},{disengage:true});
      }
    },
    closeRange:({actor,target,emit,...context})=>{
      if(level>=2&&actor.bonus&&!has(actor,'frightened')){actor.bonus--;dash(actor,{...context,emit},{bonusAction:true});return approach(actor,target,{...context,emit});}return false;
    },
    missedAttack:({actor,emit})=>{
      if(actor.resources['stroke-of-luck']>0){actor.resources['stroke-of-luck']--;emit({type:'stroke-of-luck',actor:actor.slot,kind:'attack',usesLeft:0});return true;}return false;
    },
    hitDice:({actor,attack,critical,advantage,disadvantage,...context})=>{
      if(actor.sneakTurn===context.turnId||!attack.ranged&&!WEAPONS[attack.weapon][3].includes('finesse')||!advantage||disadvantage)return [];
      actor.sneakTurn=context.turnId;
      const count=Math.ceil(level/2),rolls=rollDamage(context.dice,count,6,{critical});
      context.emit({type:'sneak-attack',actor:actor.slot,count,critical,rolls:rolls.map(r=>r.value)});return rolls;
    },
    beforeDamage:({actor,source,amount,attack,emit})=>{
      if(level>=5&&attack&&amount>0&&canReact(actor)&&source&&!has(actor,'blinded')&&!has(source,'invisible')&&!incapacitated(actor)){
        actor.reaction--;emit({type:'uncanny-dodge',actor:actor.slot,originalDamage:amount});return {multiplier:.5};
      }return null;
    },
  };
}
