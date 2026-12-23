import {canReact,canHarm} from '../combat.js';
import {modifier,proficiency,WEAPONS} from '../rules.js';
import {has,incapacitated,distance,save,weaponAttack} from '../combat.js';
import {canSeePoint} from '../visibility.js';

const heavy=a=>['ring-mail','chain-mail','splint','plate'].includes(a.armor);
export function endRage(actor,emit,reason){
  if(!actor.rage)return;
  if(actor.rage.frenzy)actor.exhaustion++;
  emit({type:'rage-ended',actor:actor.slot,reason,exhaustion:actor.exhaustion});actor.rage=null;
  if(actor.exhaustion>=4)actor.hp=Math.min(actor.hp,Math.floor(actor.maxHp/2));
  if(actor.exhaustion>=6)actor.hp=0;
}
export function barbarian(p){
  const level=p.level;
  return {
    attacks:level>=5?2:1,critical:20,initiative:0,initiativeAdvantage:level>=7,resources:{rage:level===20?null:level>=17?6:level>=12?5:level>=6?4:level>=3?3:2},
    initial:{rage:null,reckless:false,exhaustion:0,attackedSinceLastTurn:false,damagedSinceLastTurn:false,relentlessDc:10,intimidationImmune:false},
    armorClass:a=>a.armor==='none'?10+modifier(a.abilities.dex)+modifier(a.abilities.con)+(a.shield?2+(a.magic.shield||0):0):null,
    speed:a=>!heavy(a)&&level>=5?10:0,
    minimumCheckTotal:(a,ability)=>level>=18&&ability==='str'?a.abilities.str:0,
    conditionSuppressed:(a,id)=>!!a.rage&&level>=6&&['charmed','frightened'].includes(id),
    saveAdvantage:(a,ability,reason,context)=>ability==='str'&&!!a.rage||ability==='dex'&&level>=2&&reason!=='unseen'&&!has(a,'blinded')&&!has(a,'deafened')&&!incapacitated(a)&&canSeePoint(a,a,context||{}),
    attackAdvantage:(a,attack)=>a.reckless&&attack.strength&&!attack.ranged,
    incomingAdvantage:a=>a.reckless,
    damageBonus:(a,attack)=>a.rage&&attack.strength&&!attack.ranged&&!heavy(a)?level>=16?4:level>=9?3:2:0,
    criticalDice:(a,attack)=>!attack.ranged&&attack.weapon!=='unarmed'&&level>=9?level>=17?3:level>=13?2:1:0,
    resistance:(a,type)=>!!a.rage&&!heavy(a)&&['slashing','piercing','bludgeoning'].includes(type),
    turnStart:[({actor})=>{actor.reckless=false;}],
    beforeAction:({actor,target,emit})=>{
      if(!actor.rage&&!heavy(actor)&&actor.bonus&&(actor.resources.rage===null||actor.resources.rage>0)){
        actor.bonus--;if(actor.resources.rage!==null)actor.resources.rage--;
        actor.rage={started:actor.turns,frenzy:level>=3&&actor.strategy!=='defensive'};
        emit({type:'rage',actor:actor.slot,frenzy:actor.rage.frenzy,usesLeft:actor.resources.rage});
      }
      const spec=WEAPONS[actor.weapon],strength=!spec[3].includes('ranged')&&(!spec[3].includes('finesse')||actor.abilities.str>=actor.abilities.dex);
      actor.reckless=level>=2&&strength&&(actor.strategy==='aggressive'||actor.strategy==='balanced'&&target.hp>target.maxHp/3);
      if(actor.reckless)emit({type:'reckless-attack',actor:actor.slot});
    },
    action:({actor,target,emit,...context})=>{
      if(!canHarm(actor,target))return false;
      if(level<10||actor.strategy!=='defensive'||actor.hp>actor.maxHp/3||target.intimidationImmune||distance(actor,target)>30||has(actor,'blinded')||has(target,'blinded')||has(target,'deafened')||incapacitated(target))return false;
      const existing=target.effects.find(e=>e.id==='intimidating-presence'&&e.source===actor.slot);
      if(existing){existing.sourceTurn=actor.turns+1;emit({type:'intimidating-presence-extended',actor:actor.slot,target:target.slot});return true;}
      const dc=8+proficiency(level)+modifier(actor.abilities.cha);
      if(save(target,'wis',dc,{...context,emit},{reason:'intimidating-presence'}))target.intimidationImmune=true;
      else target.effects.push({id:'intimidating-presence',condition:'frightened',source:actor.slot,sourceTurn:actor.turns+1});
      emit({type:'intimidating-presence',actor:actor.slot,target:target.slot,dc,success:target.intimidationImmune});return true;
    },
    bonusAction:({actor,target,...context})=>{
      if(actor.rage?.frenzy&&actor.turns>actor.rage.started&&actor.bonus&&target.hp&&!WEAPONS[actor.weapon][3].includes('ranged')){
        if(weaponAttack(actor,target,context)){actor.bonus--;context.emit({type:'frenzy-attack',actor:actor.slot});}
      }
    },
    preventKnockout:({actor,rawLoss,previousHp,...context})=>{
      if(level>=11&&actor.rage&&rawLoss<previousHp+actor.maxHp){
        const dc=actor.relentlessDc;actor.relentlessDc+=5;
        if(save(actor,'con',dc,context,{reason:'relentless-rage'})){actor.hp=1;context.emit({type:'relentless-rage',actor:actor.slot,dc,remainingHp:1});}
      }
    },
    afterDamage:({actor,source,amount,...context})=>{
      if(level>=14&&amount>0&&actor.hp>0&&source?.hp>0&&canReact(actor)&&!incapacitated(actor)&&distance(actor,source)<=5&&!WEAPONS[actor.weapon][3].includes('ranged')){
        actor.reaction--;context.emit({type:'retaliation',actor:actor.slot,target:source.slot});weaponAttack(actor,source,context,{reaction:true});
      }
    },
    turnEnd:[({actor,target,emit})=>{
      target.effects=target.effects.filter(e=>!(e.id==='intimidating-presence'&&e.source===actor.slot&&e.sourceTurn<=actor.turns));
      if(actor.rage&&(actor.turns-actor.rage.started>=9||incapacitated(actor)||!actor.hp||level<15&&!actor.attackedSinceLastTurn&&!actor.damagedSinceLastTurn))endRage(actor,emit,'duration-or-inactivity');
      actor.attackedSinceLastTurn=false;actor.damagedSinceLastTurn=false;
    }],
  };
}
