import {modifier} from '../rules.js';
import {has,incapacitated,save,distance,moveActor,checkFall,endConcentration,canHarm} from '../combat.js';
import {addEffect,removeEffects} from '../effects.js';
import {casterAction,casterRange,planSpell} from '../spellAi.js';
import {castSpell} from '../spells.js';
import {spellDc} from '../spellState.js';
import {metamagicOptions} from '../metamagic.js';
export const DRAGON_ANCESTRY={black:'acid',blue:'lightning',brass:'fire',bronze:'lightning',copper:'acid',gold:'fire',green:'poison',red:'fire',silver:'cold',white:'cold'};
const slotCosts=[0,2,3,5,6,7];
export function flexibleCasting(actor,context,{createSlot=null,consumeSlot=null}={}){
  if(actor.level<2||!actor.bonus||incapacitated(actor))return false;
  if(createSlot!=null){
    if(!Number.isInteger(createSlot)||createSlot<1||createSlot>5||actor.resources['sorcery-points']<slotCosts[createSlot])return false;
    actor.resources['sorcery-points']-=slotCosts[createSlot];actor.spellcasting.slots[createSlot]++;
  }else if(consumeSlot!=null){
    if(!Number.isInteger(consumeSlot)||consumeSlot<1||consumeSlot>9||!actor.spellcasting.slots[consumeSlot]||actor.resources['sorcery-points']>=actor.level)return false;
    actor.spellcasting.slots[consumeSlot]--;actor.resources['sorcery-points']=Math.min(actor.level,actor.resources['sorcery-points']+consumeSlot);
  }else return false;
  actor.bonus--;context.emit({type:'flexible-casting',actor:actor.slot,createSlot,consumeSlot,points:actor.resources['sorcery-points']});return true;
}
export function dragonWings(actor,context){
  if(actor.level<14||!actor.bonus||actor.armor!=='none'||incapacitated(actor))return false;
  actor.bonus--;if(actor.effects.some(e=>e.id==='dragon-wings'))removeEffects(actor,e=>e.id==='dragon-wings',context);
  else addEffect(actor,{id:'dragon-wings',source:actor.slot,flySpeed:actor.speed},context);
  context.emit({type:'dragon-wings',actor:actor.slot,active:actor.effects.some(e=>e.id==='dragon-wings')});checkFall(actor,context);return true;
}
export function draconicPresence(actor,context,{condition='frightened'}={}){
  if(actor.level<18||!actor.action||actor.resources['sorcery-points']<5||!['frightened','charmed'].includes(condition)||incapacitated(actor)||context.actors.some(a=>a.slot!==actor.slot&&!canHarm(actor,a)))return false;
  actor.action--;actor.resources['sorcery-points']-=5;endConcentration(actor,context,'draconic-presence');
  actor.presenceCount=(actor.presenceCount||0)+1;const key=`${actor.slot}:presence:${actor.presenceCount}`;actor.concentration={id:'draconic-presence',key};
  addEffect(actor,{id:'draconic-presence',source:actor.slot,presenceCondition:condition,concentrationKey:key,untilSourceStart:actor.slot,expires:actor.turns+10},context);return true;
}
export function sorcerer(p){
  const level=p.level;
  return {attacks:1,critical:20,initiative:0,resources:{'sorcery-points':level>=2?level:0},turnStart:[],
    castingOptions:metamagicOptions,
    beforeCast:({actor,cast,...context})=>{if(cast.cost){actor.resources['sorcery-points']-=cast.cost;context.emit({type:'metamagic',actor:actor.slot,spell:cast.spell,choices:cast.selected,points:actor.resources['sorcery-points']});}},
    alterSpellDice:({actor,rolls,cast,...context})=>{
      if(!actor.choices.metamagic.includes('empowered-spell')||cast.empoweredLeft===0)return;
      const choices=rolls.map((r,i)=>({i,value:r.value,sides:r.sides})).filter(r=>r.value<(r.sides+1)/2).sort((a,b)=>a.value/a.sides-b.value/b.sides);
      if(!choices.length||cast.empoweredLeft==null&&actor.resources['sorcery-points']<1)return;
      if(cast.empoweredLeft==null){actor.resources['sorcery-points']--;cast.empoweredLeft=Math.max(1,modifier(actor.abilities.cha));context.emit({type:'metamagic',actor:actor.slot,spell:cast.spell,choices:['empowered-spell'],points:actor.resources['sorcery-points']});}
      for(const r of choices.slice(0,cast.empoweredLeft)){const value=context.dice.roll(r.sides);rolls[r.i].reroll=value;rolls[r.i].value=value;cast.empoweredLeft--;context.emit({type:'empowered-spell-reroll',actor:actor.slot,initial:r.value,value,sides:r.sides});}
    },
    spellDamageBonus:({actor,part,cast,...context})=>{
      const type=DRAGON_ANCESTRY[actor.choices.dragonAncestry];
      if(level<6||part.type!==type||cast.elementalAffinity)return 0;
      cast.elementalAffinity=true;
      if(actor.strategy==='defensive'&&actor.resources['sorcery-points']>0&&!actor.effects.some(e=>e.id==='elemental-affinity')){actor.resources['sorcery-points']--;addEffect(actor,{id:'elemental-affinity',resistance:type,source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+600},context);}
      return Math.max(0,modifier(actor.abilities.cha));
    },
    onOtherTurnStart:({actor,target,...context})=>{
      const aura=actor.effects.find(e=>e.id==='draconic-presence');if(!aura||distance(actor,target)>60||target.effects.some(e=>e.id==='draconic-presence-immunity'&&e.source===actor.slot))return;
      if(save(target,'wis',spellDc(actor),context,{reason:'draconic-presence',condition:aura.presenceCondition,source:actor})){
        removeEffects(target,e=>e.id==='draconic-presence-condition'&&e.source===actor.slot,context);
        addEffect(target,{id:'draconic-presence-immunity',source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+14400},context);
      }else if(!target.effects.some(e=>e.id==='draconic-presence-condition'&&e.source===actor.slot))addEffect(target,{id:'draconic-presence-condition',condition:aura.presenceCondition,source:actor.slot,concentrationKey:aura.concentrationKey},context);
    },
    preferredRange:casterRange,
    beforeAction:({actor,target,...context})=>{
      if(level>=14&&!actor.effects.some(e=>e.id==='dragon-wings')&&actor.bonus){dragonWings(actor,context);moveActor(actor,actor.position,context,{elevation:20});return;}
      if(level>=14&&actor.effects.some(e=>e.id==='dragon-wings')&&!actor.elevation&&!has(actor,'prone'))moveActor(actor,actor.position,context,{elevation:20});
      const planned=planSpell(actor,target,context);
      if(actor.bonus&&planned&&actor.choices.metamagic.includes('quickened-spell')&&actor.resources['sorcery-points']>=2){try{castSpell(actor,planned.id,planned.target===actor.slot?actor:target,context,{level:planned.level,position:planned.position,metamagic:['quickened-spell']});}catch(error){if(!error.statusCode)throw error;}}
    },
    action:({actor,target,...context})=>{
      if(level>=18&&actor.strategy==='defensive'&&actor.resources['sorcery-points']>=5&&!actor.effects.some(e=>e.id==='draconic-presence')&&!target.effects.some(e=>e.id==='draconic-presence-immunity'&&e.source===actor.slot)&&!actor.concentration)return draconicPresence(actor,context);
      return casterAction({actor,target,...context});
    },
    bonusAction:({actor,...context})=>{
      if(actor.bonus&&actor.resources['sorcery-points']>=2&&!actor.spellcasting.slots.slice(1).some(Boolean))flexibleCasting(actor,context,{createSlot:1});
    },
  };
}
