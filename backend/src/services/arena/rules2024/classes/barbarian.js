import {modifier} from '../../catalog.js';
import {has,incapacitated,canReact,canHarm,save,rollDamage,distance,speed,moveActor,weaponAttack,endConcentration,currentWeaponSpec} from '../combat.js';
import {addEffect,removeEffects} from '../effects.js';
import {canUseBonus,spendBudget} from '../../v2/actions.js';
import {spendResource} from '../resources.js';
const heavy=a=>['ring-mail','chain-mail','splint','plate'].includes(a.armor);
export const rageDamage2024=level=>level>=16?4:level>=9?3:2;
export function barbarian2024(p){
  const level=p.progression.levels.barbarian,berserker=p.classes.some(c=>c.id==='barbarian'&&c.subclass==='berserker'),rageBonus=rageDamage2024(level);
  return {
    initiativeAdvantage:level>=7,
    speed:a=>level>=5&&!heavy(a)?10:0,
    minimumCheckTotal:(a,ability)=>level>=18&&ability==='str'?a.abilities.str:0,
    abilityForCheck:(a,ability,skill)=>level>=3&&a.rage&&['acr','itm','prc','ste','sur'].includes(skill)?'str':ability,
    saveAdvantage:(a,ability)=>ability==='str'&&!!a.rage||ability==='dex'&&level>=2&&!incapacitated(a),
    resistance:(a,type)=>!!a.rage&&(level>=15?!has(a,'unconscious'):!incapacitated(a))&&['bludgeoning','piercing','slashing'].includes(type),
    attackAdvantage:(a,attack)=>!!a.reckless&&attack.strength,
    incomingAdvantage:a=>!!a.reckless,
    damageBonus:(a,attack)=>a.rage&&attack.strength?rageBonus:0,
    conditionSuppressed:(a,id)=>berserker&&level>=6&&!!a.rage&&['charmed','frightened'].includes(id),
    onInitiative:({actor,emit})=>{if(level>=15&&actor.resources['persistent-rage']){actor.resources.rage=actor.resourceDefinitions.rage.max;actor.resources['persistent-rage']--;emit({type:'persistent-rage',actor:actor.slot});}},
    beforeD20:({actor,kind,attack,advantage,disadvantage,turnId,activeSlot,emit})=>{
      if(level<9||kind!=='attack'||activeSlot!==actor.slot||!attack?.strength||!actor.reckless||!advantage||disadvantage||actor.brutalTurn===turnId)return;
      actor.brutalTurn=turnId;actor.brutalAttack=true;emit({type:'brutal-strike-chosen',actor:actor.slot});return {suppressAdvantage:true};
    },
    onAttackRollResolved:({actor,hit})=>{if(!hit)actor.brutalAttack=false;},
    hitDice:({actor,attack,critical,turnId,activeSlot,dice,emit})=>{
      const rolls=[];
      if(actor.brutalAttack){rolls.push(...rollDamage(dice,level>=17?2:1,10,{critical}));actor.brutalHit=true;actor.brutalAttack=false;}
      if(berserker&&level>=3&&actor.rage&&actor.reckless&&attack.strength&&activeSlot===actor.slot&&actor.frenzyTurn!==turnId){actor.frenzyTurn=turnId;const frenzy=rollDamage(dice,rageBonus,6,{critical});rolls.push(...frenzy);emit({type:'frenzy',actor:actor.slot,rolls:frenzy.map(r=>r.value)});}
      return rolls;
    },
    afterSuccessfulAttack:({actor,target,...c})=>{
      if(!actor.brutalHit)return;actor.brutalHit=false;
      const options=actor.classOptions?.barbarian?.brutal||['hamstring'];
      for(const option of options.slice(0,level>=17?2:1)){
        if(option==='hamstring')addEffect(target,{id:'hamstring-blow',source:actor.slot,speedPenalty:15,untilSourceStart:actor.slot,expires:actor.turns+1},c);
        if(option==='forceful'){moveActor(target,target.position+Math.sign(target.position-actor.position||1)*15,c,{forced:true});const old=actor.movementRemaining,spent=actor.movementSpent,budgetSpeed=actor.movementSpeedAtBudget;actor.movementRemaining=speed(actor)/2;actor.movementSpeedAtBudget=speed(actor);moveActor(actor,actor.position+Math.sign(target.position-actor.position)*Math.min(speed(actor)/2,Math.max(0,distance(actor,target)-5)),c,{disengage:true});actor.movementRemaining=old;actor.movementSpent=spent;actor.movementSpeedAtBudget=budgetSpeed;}
        // Additional options remain gated until the next-save/other-creature
        // targeting policies are implemented; they cannot be selected by name.
      }
    },
    turnStart:[({actor})=>{actor.reckless=false;}],
    onForcedSave:({actor})=>{if(actor.rage)actor.rage.until=actor.turns+1;},
    beforeAction:({actor,target,...c})=>{
      if(!actor.rage&&!heavy(actor)&&canUseBonus(actor,c)&&spendResource(actor,'rage')){
        spendBudget(actor,'bonus',c);endConcentration(actor,c,'rage');actor.rage={started:actor.turns,until:actor.turns+1};
        if(berserker&&level>=6){actor.conditions=actor.conditions.filter(id=>!['charmed','frightened'].includes(id));removeEffects(actor,e=>['charmed','frightened'].includes(e.condition),c);}
        c.emit({type:'rage',actor:actor.slot,usesLeft:actor.resources.rage});
        if(level>=7){const old=actor.movementRemaining,spent=actor.movementSpent,budgetSpeed=actor.movementSpeedAtBudget;actor.movementRemaining=speed(actor)/2;actor.movementSpeedAtBudget=speed(actor);moveActor(actor,actor.position+Math.sign(target.position-actor.position)*Math.min(speed(actor)/2,Math.max(0,distance(actor,target)-5)),c);actor.movementRemaining=old;actor.movementSpent=spent;actor.movementSpeedAtBudget=budgetSpeed;}
      }
      actor.reckless=level>=2&&(actor.strategy!=='defensive'||actor.hp<actor.maxHp/2);
      if(actor.reckless)c.emit({type:'reckless-attack',actor:actor.slot});
    },
    bonusAction:({actor,target,...c})=>{
      if(actor.rage&&level<15&&!actor.attackedSinceLastTurn&&actor.rage.until<=actor.turns&&canUseBonus(actor,c)){spendBudget(actor,'bonus',c);actor.rage.until=actor.turns+1;c.emit({type:'rage-extended',actor:actor.slot});return true;}
      if(!berserker||level<14||!canUseBonus(actor,c)||distance(actor,target)>30||has(target,'frightened')||!canHarm(actor,target))return false;
      if(!actor.resources['intimidating-presence']&&actor.resources.rage>0){spendResource(actor,'rage');actor.resources['intimidating-presence']=1;}
      if(!spendResource(actor,'intimidating-presence'))return false;spendBudget(actor,'bonus',c);
      const dc=8+actor.progression.proficiency+modifier(actor.abilities.str);if(!save(target,'wis',dc,c,{reason:'intimidating-presence',source:actor,condition:'frightened'}))addEffect(target,{id:'intimidating-presence',source:actor.slot,condition:'frightened',repeat:'wis',dc,untilSourceStart:actor.slot,expires:actor.turns+10},c);return true;
    },
    onIncapacitated:({actor,emit})=>{if(actor.rage&&(level<15||has(actor,'unconscious'))){actor.rage=null;emit({type:'rage-ended',actor:actor.slot,reason:'incapacitated'});}},
    preventKnockout:({actor,rawLoss,previousHp,...c})=>{
      if(level<11||!actor.rage||rawLoss>=previousHp+actor.maxHp)return;
      const dc=actor.relentlessDc||10;actor.relentlessDc=dc+5;
      if(save(actor,'con',dc,c,{reason:'relentless-rage'})){actor.hp=Math.min(actor.maxHp,2*level);c.emit({type:'relentless-rage',actor:actor.slot,dc,remainingHp:actor.hp});}
    },
    afterDamage:({actor,source,amount,attack:_attack,ranged:_ranged,packets:_packets,resolved:_resolved,...c})=>{if(berserker&&level>=10&&amount>0&&source?.hp&&actor.hp&&canReact(actor)&&distance(actor,source)<=5){actor.reaction--;c.emit({type:'retaliation',actor:actor.slot,target:source.slot});weaponAttack(actor,source,c,{weaponId:currentWeaponSpec(actor)[3].includes('ranged')?'unarmed':actor.weapon,reaction:true});}},
    turnEnd:[({actor,emit})=>{
      if(!actor.rage)return;
      if(actor.attackedSinceLastTurn)actor.rage.until=actor.turns+1;
      const reason=heavy(actor)||level<15&&incapacitated(actor)||has(actor,'unconscious')||actor.turns-actor.rage.started>=100||level<15&&actor.turns>=actor.rage.until;
      if(reason){actor.rage=null;emit({type:'rage-ended',actor:actor.slot});}actor.attackedSinceLastTurn=false;
    }],
  };
}
