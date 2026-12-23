import {modifier} from '../../v2/rules.js';
import {distance,speed,moveActor} from '../../v2/combat.js';
import {MASTERIES} from '../equipment.js';

function freeHalfMove({actor,target,...context},source){
  const feet=speed(actor)/2,dist=distance(actor,target),reach=actor.capabilities.currentWeaponSpec(actor)[3].includes('reach')?10:5;
  // Choose a useful legal move. Declining movement is legal when already in
  // reach; this feature grants no extra attack or permanent movement budget.
  const move=Math.min(feet,Math.max(0,dist-reach));if(!move)return;
  const remaining=actor.movementRemaining,spent=actor.movementSpent,budgetSpeed=actor.movementSpeedAtBudget,from={position:actor.position,elevation:actor.elevation||0};
  actor.movementRemaining=feet;actor.movementSpeedAtBudget=speed(actor);
  moveActor(actor,actor.position+Math.sign(target.position-actor.position)*move,context,{disengage:true});
  actor.movementRemaining=remaining;actor.movementSpent=spent;actor.movementSpeedAtBudget=budgetSpeed;
  const travelled=distance(from,actor);if(travelled>0)context.emit({type:source,actor:actor.slot,feet:travelled});
}
export function fighter2024(profile){
  const level=profile.progression.levels.fighter||0,champion=profile.classes.some(c=>c.id==='fighter'&&c.subclass==='champion')&&level>=3;
  return {
    critical:champion?(level>=15?18:19):20,initiativeAdvantage:champion,
    secondWindModifier:()=>level,indomitableBonus:()=>level,
    selectMastery:({actor,attack,actors,emit})=>{
      if(level<9||!actor.masteries.includes(attack.weapon)||MASTERIES[attack.weapon]!=='cleave'||actors.length!==2)return undefined;
      emit({type:'tactical-master',actor:actor.slot,weapon:attack.weapon,mastery:'sap'});return 'sap';
    },
    checkAdvantage:(_actor,ability,skill)=>champion&&ability==='str'&&skill==='ath',
    checkAdjustment:({actor,total,dc,dice,emit})=>{
      if(level<2||total>=dc||!(actor.resources['second-wind']>0))return 0;
      const roll=dice.roll(10),success=total+roll>=dc;if(success)actor.resources['second-wind']--;
      emit({type:'tactical-mind',actor:actor.slot,roll,success,usesLeft:actor.resources['second-wind']});return roll;
    },
    afterSecondWind:level>=5?context=>freeHalfMove(context,'tactical-shift'):null,
    afterSuccessfulAttack:champion?context=>{if(context.critical)freeHalfMove(context,'remarkable-athlete');}:null,
    turnStart:[...champion&&level>=10?[({actor,emit})=>{if(!actor.resources['heroic-inspiration']){actor.resources['heroic-inspiration']=1;emit({type:'heroic-warrior',actor:actor.slot});}}]:[],...champion&&level>=18?[({actor,heal})=>{if(actor.hp>0&&actor.hp<=actor.maxHp/2)heal(actor,5+modifier(actor.abilities.con),'survivor');}]:[]],
  };
}
