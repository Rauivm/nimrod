import {modifier} from '../../catalog.js';
import {incapacitated,rollDamage,damageGroup,save,distance,moveActor} from '../combat.js';
import {addEffect,temporaryHp} from '../effects.js';
import {canUseBonus,spendBudget} from '../../v2/actions.js';
import {spendResource} from '../resources.js';
import {cast2024,plannedSpell2024,canCast2024} from '../casting.js';
const sum=rolls=>rolls.reduce((n,r)=>n+r.value,0);
const sub=(p,id,name)=>p.classes.some(c=>c.id===id&&c.level>=3&&c.subclass===name);
export function flexibleCasting2024(actor,context,{consumeSlot=null,createSlot=null}={}){
  const level=actor.progression.levels.sorcerer;if(level<2||incapacitated(actor))return false;
  if(consumeSlot!==null){if(!Number.isInteger(consumeSlot)||consumeSlot<1||consumeSlot>9||!actor.spellcasting.slots[consumeSlot]||actor.resources['sorcery-points']>=level)return false;actor.spellcasting.slots[consumeSlot]--;actor.resources['sorcery-points']=Math.min(level,actor.resources['sorcery-points']+consumeSlot);}
  else if(createSlot!==null){const costs=[0,2,3,5,6,7],minimum=[0,2,3,5,7,9];if(!Number.isInteger(createSlot)||createSlot<1||createSlot>5||level<minimum[createSlot]||!canUseBonus(actor,context)||!spendResource(actor,'sorcery-points',costs[createSlot]))return false;spendBudget(actor,'bonus',context);actor.spellcasting.slots[createSlot]++;}
  else return false;
  context.emit({type:'flexible-casting',actor:actor.slot,consumeSlot,createSlot,points:actor.resources['sorcery-points']});return true;
}
export function sorcerer2024(p){
  const level=p.progression.levels.sorcerer,draconic=sub(p,'sorcerer','draconic');
  return {
    afterD20:({actor,kind,attack,rolled,bonus=0,getDc,dice,emit})=>{
      if(kind!=='attack'||!attack?.spell||!actor.classOptions.sorcerer.metamagic?.includes('seeking-spell')||actor.resources['sorcery-points']<1||rolled.natural+bonus>=getDc?.()&&rolled.natural!==1)return;
      spendResource(actor,'sorcery-points');const rolls=[...rolled.rolls],index=rolls.indexOf(rolled.natural);rolls[index]=dice.roll(20);emit({type:'seeking-spell',actor:actor.slot,before:rolled.natural,after:rolls[index]});return {rolls};
    },
    alterSpellDice:({actor,rolls,dice,emit,castId})=>{
      if(!actor.classOptions.sorcerer.metamagic?.includes('empowered-spell')||actor.empoweredCast===castId||!actor.resources['sorcery-points'])return;
      const lowest=rolls.map((r,i)=>({...r,index:i})).filter(r=>r.value<(r.sides+1)/2).sort((a,b)=>a.value/a.sides-b.value/b.sides).slice(0,Math.max(1,modifier(actor.abilities.cha)));
      if(!lowest.length)return;actor.empoweredCast=castId;spendResource(actor,'sorcery-points');
      for(const r of lowest){const next=dice.roll(r.sides);rolls[r.index].value=next;rolls[r.index].reroll=next;emit({type:'empowered-spell',actor:actor.slot,before:r.value,after:next,sides:r.sides});}
    },
    resistance:(actor,type)=>draconic&&level>=6&&actor.classOptions.sorcerer.element===type,
    beforeAction:({actor,...c})=>{
      if(canUseBonus(actor,c)&&!actor.effects.some(e=>e.id==='innate-sorcery')&&(actor.resources['innate-sorcery']>0||level>=7&&actor.resources['sorcery-points']>=2)){
        if(actor.resources['innate-sorcery']>0)spendResource(actor,'innate-sorcery');else spendResource(actor,'sorcery-points',2);
        spendBudget(actor,'bonus',c);addEffect(actor,{id:'innate-sorcery',source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+10},c);
      }
      if(draconic&&level>=14&&canUseBonus(actor,c)&&!actor.effects.some(e=>e.id==='dragon-wings')&&(actor.resources['dragon-wings']>0||actor.resources['sorcery-points']>=3)){
        if(actor.resources['dragon-wings']>0)spendResource(actor,'dragon-wings');else spendResource(actor,'sorcery-points',3);
        spendBudget(actor,'bonus',c);addEffect(actor,{id:'dragon-wings',source:actor.slot,flySpeed:60,untilSourceStart:actor.slot,expires:actor.turns+600},c);
      }
    },
    bonusAction:({actor,target,...c})=>{
      if(!canUseBonus(actor,c))return false;
      if(actor.classOptions.sorcerer.metamagic?.includes('quickened-spell')&&actor.resources['sorcery-points']>=2){const plan=plannedSpell2024(actor,target,c,'bonus',{quickened:true});if(plan){cast2024(actor,plan.entry,plan.target,c,{metamagic:['quickened-spell']});return true;}}
      if(!actor.spellcasting.slots.slice(1).some(Boolean)&&actor.resources['sorcery-points']>=2)return flexibleCasting2024(actor,c,{createSlot:1});return false;
    },
    action:({actor,...c})=>{
      if(!draconic||level<18||!actor.classOptions.sorcerer.dragonCompanion||c.actors.some(a=>a.companionOwner===actor.slot&&a.companionKind==='dragon'&&a.hp>0)||!canCast2024(actor,{id:'summon-dragon',classId:'sorcerer'},actor,c,{noMaterial:true}))return false;
      const free=actor.resources['dragon-companion']>0;
      try{cast2024(actor,{id:'summon-dragon',classId:'sorcerer'},actor,c,{feature:true,free,noMaterial:true,nonConcentration:true});if(free)spendResource(actor,'dragon-companion');return true;}catch(e){if(!e.statusCode)throw e;return false;}
    },
    spellDamageBonus:({actor,entry,spec,castId})=>{
      if(entry.classId!=='sorcerer'||!draconic||level<6||spec.type!==actor.classOptions.sorcerer.element||actor.affinityCast===castId)return 0;
      actor.affinityCast=castId;return modifier(actor.abilities.cha);
    },
  };
}
export function magicalCunning2024(actor,c){
  if(!actor.progression.levels.warlock||!actor.resources['magical-cunning']||!actor.spellcasting?.pact||incapacitated(actor)||!actor.action)return false;
  spendBudget(actor,'action',c);actor.cunningTurns=(actor.cunningTurns||0)+1;
  if(actor.cunningTurns>=10){const pact=actor.spellcasting.pact;spendResource(actor,'magical-cunning');pact.uses=Math.min(pact.max,pact.uses+(actor.progression.levels.warlock>=20?pact.max:Math.ceil(pact.max/2)));actor.cunningTurns=0;}
  c.emit({type:'magical-cunning',actor:actor.slot,turns:actor.cunningTurns,pactUses:actor.spellcasting.pact.uses});return true;
}
export function warlock2024(p){
  const level=p.progression.levels.warlock,fiend=sub(p,'warlock','fiend'),invoked=id=>p.classOptions?.warlock?.invocations?.includes(id);
  const luck=({actor,total,dc,dice,emit})=>{if(!fiend||level<6||total>=dc||!actor.resources['dark-ones-own-luck'])return 0;spendResource(actor,'dark-ones-own-luck');const roll=dice.roll(10);emit({type:'dark-ones-own-luck',actor:actor.slot,roll});return roll;};
  return {
    devilSight:invoked('devils-sight'),saveAdvantage:(_a,_ability,reason)=>reason==='concentration'&&invoked('eldritch-mind'),checkAdjustment:luck,saveAdjustment:luck,
    resistance:(actor,type)=>fiend&&level>=10&&actor.classOptions.warlock.resistance===type,
    spellDamageBonus:({actor,entry})=>entry.classId==='warlock'&&invoked('agonizing-blast')&&actor.classOptions.warlock.agonizing?.includes(entry.id)?modifier(actor.abilities.cha):0,
    onKnockoutTarget:({actor,...c})=>{if(fiend)temporaryHp(actor,Math.max(0,level+modifier(actor.abilities.cha)),{id:'dark-ones-blessing'},c);},
    afterSuccessfulAttack:({actor,target,spec,entry,...c})=>{
      if(invoked('repelling-blast')&&spec?.level===0&&spec.kind==='attack'&&entry.classId==='warlock'&&actor.classOptions.warlock.repelling?.includes(entry.id)&&!['huge','grg'].includes(target.size)){
        const dist=distance(actor,target)||1,dx=target.position-actor.position||1,dy=(target.elevation||0)-(actor.elevation||0);
        moveActor(target,target.position+10*dx/dist,c,{forced:true,elevation:Math.max(0,(target.elevation||0)+10*dy/dist)});c.emit({type:'repelling-blast',actor:actor.slot,target:target.slot});
      }
      if(!fiend||level<14||actor.hurlTurn===c.turnId||!target.hp||target.absent)return;
      if(!actor.resources['hurl-through-hell']&&actor.spellcasting.pact.uses>0){actor.spellcasting.pact.uses--;actor.resources['hurl-through-hell']=1;c.emit({type:'hurl-through-hell-recovered',actor:actor.slot,payment:'pact'});}
      if(!spendResource(actor,'hurl-through-hell'))return;actor.hurlTurn=c.turnId;
      if(save(target,'cha',8+actor.progression.proficiency+modifier(actor.abilities.cha),c,{reason:'hurl-through-hell',source:actor}))return;
      if(target.creatureType!=='fiend')damageGroup(target,[{raw:sum(rollDamage(c.dice,8,10)),type:'psychic'}],c,{source:actor.slot,magical:true});target.absent={owner:actor.slot,returnTurn:actor.turns+1,position:target.position,elevation:target.elevation||0};
      addEffect(target,{id:'hurl-through-hell',condition:'incapacitated',source:actor.slot,untilSourceEnd:actor.slot,expires:actor.turns+1},c);
      c.emit({type:'hurl-through-hell',actor:actor.slot,target:target.slot});
    },
    turnEnd:[({actor,...c})=>{for(const target of c.actors)if(target.absent?.owner===actor.slot&&target.absent.returnTurn<=actor.turns){target.absent=null;c.emit({type:'hurl-through-hell-return',actor:actor.slot,target:target.slot});}}],
    onIncapacitated:({actor})=>{actor.cunningTurns=0;},
    action:({actor,...c})=>{if(invoked('armor-of-shadows')&&actor.armor==='none'&&!actor.effects.some(e=>e.id==='mage-armor')){cast2024(actor,{id:'mage-armor',classId:'warlock'},actor,c,{feature:true});return true;}if(actor.spellcasting.pact.uses>0)return false;return magicalCunning2024(actor,c);},
  };
}
export function wizard2024(p){
  const level=p.progression.levels.wizard,evoker=sub(p,'wizard','evocation');
  return {
    spellDamageBonus:({actor,entry,spec,castId})=>{if(!evoker||level<10||entry.classId!=='wizard'||!spec.evocation||actor.empoweredEvocationCast===castId)return 0;actor.empoweredEvocationCast=castId;return modifier(actor.abilities.int);},
    alterSpellDice:({actor,entry,spec,slot,payment,rolls})=>{if(evoker&&level>=14&&actor.classOptions.wizard?.overchannel&&entry.classId==='wizard'&&['slot','pact'].includes(payment?.kind)&&slot>=1&&slot<=5&&['attack','save'].includes(spec.kind))for(const roll of rolls)roll.value=roll.sides;},
    afterCast:({actor,entry,spec,payment,...c})=>{
      if(!evoker||level<14||!actor.classOptions.wizard?.overchannel||entry.classId!=='wizard'||!['slot','pact'].includes(payment.kind)||payment.level>5||!['attack','save'].includes(spec.kind))return;
      actor.overchannels=(actor.overchannels||0)+1;if(actor.overchannels>1){const rolls=rollDamage(c.dice,actor.overchannels*payment.level,12);damageGroup(actor,[{raw:sum(rolls),type:'necrotic'}],c,{source:actor.slot,ignoreDefenses:true});}
      c.emit({type:'overchannel',actor:actor.slot,uses:actor.overchannels});
    },
  };
}
