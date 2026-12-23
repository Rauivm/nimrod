import {weaponAttack,approach,dash,has,heal,incapacitated,canReact,save,rollDamage,damageGroup,distance} from '../combat.js';
import {addEffect,removeEffects,temporaryHp} from '../effects.js';
import {modifier} from '../../catalog.js';
import {canSee} from '../../v2/visibility.js';
import {spendBudget,canUseBonus} from '../../v2/actions.js';
import {spendResource} from '../resources.js';
import {isMonkWeapon} from '../equipment.js';

export const unarmoredMovement2024=level=>level>=18?30:level>=14?25:level>=10?20:level>=6?15:level>=2?10:0;
export const martialArtsAvailable=actor=>!!actor.progression.levels.monk&&actor.armor==='none'&&!actor.shield&&[actor.weapon,actor.offhand].filter(Boolean).every(isMonkWeapon);
export function monk2024(profile){
  const level=profile.progression.levels.monk||0,open=profile.classes.some(c=>c.id==='monk'&&c.subclass==='open-hand');
  return {
    additionalSaves:level>=14?['str','dex','con','int','wis','cha']:[],saveRerollResource:level>=14?'focus':null,
    evasion:actor=>level>=7&&!incapacitated(actor),
    resistance:(actor,type)=>type!=='force'&&!incapacitated(actor)&&actor.effects.some(e=>e.id==='superior-defense'),
    speed:actor=>actor.armor==='none'&&!actor.shield?unarmoredMovement2024(level):0,
    onInitiative:({actor,...context})=>{
      if(level>=15&&!actor.resources['uncanny-metabolism']&&actor.resources.focus<4){actor.resources.focus=4;context.emit({type:'perfect-focus',actor:actor.slot,focus:4});}
      if(level<2||!actor.resources['uncanny-metabolism']||actor.resources.focus>=level&&actor.hp>=actor.maxHp)return;
      spendResource(actor,'uncanny-metabolism');actor.resources.focus=level;const roll=context.dice.roll(actor.progression.martialArtsDie);
      heal(actor,level+roll,'uncanny-metabolism',context.emit);context.emit({type:'uncanny-metabolism',actor:actor.slot,roll,focus:actor.resources.focus});
    },
    afterBudgetSpent:({actor,key,...context})=>{if(open&&level>=11&&key==='bonus'&&!actor.usingStepWind&&actor.fleetStepTurn!==context.turnId){actor.fleetStepTurn=context.turnId;dash(actor,context,{bonusAction:true});context.emit({type:'fleet-step',actor:actor.slot});}},
    beforeAction:({actor,...context})=>{
      actor.martialArts=martialArtsAvailable(actor);
      if(level>=18&&actor.resources.focus>=3&&!actor.effects.some(e=>e.id==='superior-defense')){spendResource(actor,'focus',3);addEffect(actor,{id:'superior-defense',source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10},context);}
      if(open&&level>=6&&canUseBonus(actor,context)&&actor.hp<actor.maxHp/2&&spendResource(actor,'wholeness-of-body')){spendBudget(actor,'bonus',context);heal(actor,Math.max(1,context.dice.roll(actor.progression.martialArtsDie)+modifier(actor.abilities.wis)),'wholeness-of-body',context.emit);return;}
      if(level<2||!canUseBonus(actor,context)||actor.strategy!=='defensive'||actor.hp>=actor.maxHp/2||!actor.resources.focus)return;
      spendBudget(actor,'bonus',context);spendResource(actor,'focus');actor.dodging=true;actor.disengaged=true;
      if(level>=10)temporaryHp(actor,context.dice.roll(actor.progression.martialArtsDie)+context.dice.roll(actor.progression.martialArtsDie),{id:'patient-defense'},context);
      context.emit({type:'patient-defense',actor:actor.slot,dodge:true,disengage:true,focus:actor.resources.focus});
    },
    closeRange:({actor,target,...context})=>{
      if(level<2||!canUseBonus(actor,context)||has(actor,'frightened'))return false;
      actor.usingStepWind=true;spendBudget(actor,'bonus',context);actor.usingStepWind=false;
      // A free bonus Dash is the 2024 base option. Focus is spent only for the
      // extra Disengage/jump benefit, never required merely to Dash.
      const enhanced=!!actor.resources.focus&&context.actors.some(a=>a!==actor&&Math.abs(a.position-actor.position)<=5);
      if(enhanced){spendResource(actor,'focus');actor.disengaged=true;actor.doubleJumpTurn=context.turnId;}
      dash(actor,context,{bonusAction:true});context.emit({type:'step-of-the-wind',actor:actor.slot,enhanced,focus:actor.resources.focus});return approach(actor,target,context);
    },
    bonusAction:({actor,target,...context})=>{
      if(!canUseBonus(actor,context)||!target.hp)return false;
      actor.martialArts=martialArtsAvailable(actor);
      const flurry=level>=2&&actor.resources.focus>0&&(actor.strategy==='aggressive'||actor.strategy==='balanced'&&actor.resources.focus>=2);
      if(!flurry&&!actor.martialArts)return false;
      spendBudget(actor,'bonus',context);if(flurry)spendResource(actor,'focus');
      context.emit({type:flurry?'flurry-of-blows':'martial-arts',actor:actor.slot,focus:actor.resources.focus||0});
      for(let n=0;n<(flurry?level>=10?3:2:1)&&actor.hp&&target.hp;n++)weaponAttack(actor,target,context,{weaponId:'unarmed',tag:flurry?'flurry':'martial-arts'});
      return true;
    },
    beforeDamage:({actor,source,amount,packets,attack,cause,...context})=>{
      if(!canReact(actor))return;
      if(cause==='fall'&&level>=4){actor.reaction--;return {reduction:5*level};}
      if(level<3||!attack||level<13&&!packets.some(p=>['bludgeoning','piercing','slashing'].includes(p.type)))return;
      actor.reaction--;const reduction=context.dice.roll(10)+modifier(actor.abilities.dex)+level;
      actor.deflection=amount<=reduction?{source,type:packets[0].type}:null;context.emit({type:'deflect-attacks',actor:actor.slot,reduction});return {reduction};
    },
    afterDamage:({actor,...context})=>{
      const deflection=actor.deflection;actor.deflection=null;
      if(!deflection||!actor.hp||!actor.resources.focus||!deflection.source?.hp||distance(actor,deflection.source)>(context.ranged?60:5)||!canSee(actor,deflection.source,context))return;
      spendResource(actor,'focus');const dc=8+actor.progression.proficiency+modifier(actor.abilities.wis);
      if(!save(deflection.source,'dex',dc,context,{reason:'deflect-attacks',source:actor})){const rolls=rollDamage(context.dice,2,actor.progression.martialArtsDie);damageGroup(deflection.source,[{raw:rolls.reduce((n,r)=>n+r.value,0)+modifier(actor.abilities.dex),type:deflection.type}],context,{source:actor.slot});}
    },
    afterSuccessfulAttack:({actor,target,attack,weapon,tag,...context})=>{
      if(!attack)return;
      const dc=8+actor.progression.proficiency+modifier(actor.abilities.wis);
      if(open&&tag==='flurry'||open&&attack.tag==='flurry'){
        if(!save(target,'dex',dc,context,{reason:'open-hand-topple',source:actor}))addEffect(target,{id:'open-hand-topple',condition:'prone',source:actor.slot},context);
      }
      if(level>=5&&isMonkWeapon(weapon)&&actor.stunningTurn!==context.turnId&&actor.resources.focus>0){
        actor.stunningTurn=context.turnId;spendResource(actor,'focus');
        if(!save(target,'con',dc,context,{reason:'stunning-strike',source:actor,condition:'stunned'}))addEffect(target,{id:'stunning-strike',condition:'stunned',source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+1},context);
        else {addEffect(target,{id:'stunning-strike-slow',speedFactor:.5,source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+1},context);addEffect(target,{id:'guiding-bolt',source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+1},context);}
      }
      if(open&&level>=17&&weapon==='unarmed'&&!actor.quiveringTarget&&actor.resources.focus>=4){spendResource(actor,'focus',4);actor.quiveringTarget=target.slot;context.emit({type:'quivering-palm-set',actor:actor.slot,target:target.slot});}
    },
    attackStep:({actor,target,...context})=>{
      if(actor.quiveringTarget!==target.slot)return undefined;
      actor.quiveringTarget=null;const dc=8+actor.progression.proficiency+modifier(actor.abilities.wis),saved=save(target,'con',dc,context,{reason:'quivering-palm',source:actor}),rolls=rollDamage(context.dice,10,12);
      damageGroup(target,[{raw:rolls.reduce((n,r)=>n+r.value,0),type:'force'}],context,{source:actor.slot,saved,saveHalf:true});context.emit({type:'quivering-palm',actor:actor.slot,target:target.slot,saved});return true;
    },
    turnEnd:[({actor,...context})=>{if(level>=10){const condition=['charmed','frightened','poisoned'].find(c=>has(actor,c));if(condition){actor.conditions=actor.conditions.filter(c=>c!==condition);removeEffects(actor,e=>e.condition===condition,context);context.emit({type:'self-restoration',actor:actor.slot,condition});}}}],
  };
}
