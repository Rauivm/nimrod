import {endConcentration,incapacitated,save,checkFall} from './combat.js';
import {modifier} from './rules.js';

export function addEffect(target,effect,context){
  const source=context.actors.find(a=>a.slot===effect.source);
  const protectedType=target.effects.some(e=>e.protectionCreatureTypes?.includes(source?.creatureType))||target.capabilities.protectionCreatureTypes?.(target)?.includes(source?.creatureType);
  if(effect.condition&&(target.capabilities.conditionSuppressed?.(target,effect.condition)||target.capabilities.conditionImmune?.(target,effect.condition,source)||protectedType&&['charmed','frightened','possessed'].includes(effect.condition)||effect.spell&&target.effects.some(e=>e.freedomOfMovement)&&['paralyzed','restrained'].includes(effect.condition))){
    context.emit({type:'condition-immune',actor:target.slot,condition:effect.condition,source:effect.id});return;
  }
  target.effects.push(structuredClone(effect));
  context.emit({type:'effect',actor:effect.source,target:target.slot,effect:effect.id,condition:effect.condition||null,expires:effect.expires??null});
  target.capabilities.afterEffectAdded?.({actor:target,effect,...context});
  if(incapacitated(target))endConcentration(target,context,'incapacitated');
  checkFall(target,context);
}
export function removeEffects(actor,predicate,context){
  const removed=actor.effects.filter(predicate);actor.effects=actor.effects.filter(e=>!predicate(e));
  for(const effect of removed)context.emit({type:'effect-ended',actor:actor.slot,effect:effect.id});
  for(const effect of removed)if(effect.concentrationKey&&!context.actors.some(a=>a.effects.some(e=>e.concentrationKey===effect.concentrationKey))){
    const owner=context.actors.find(a=>a.concentration?.key===effect.concentrationKey);if(owner)endConcentration(owner,context,'effect-ended');
  }
  actor.hp=Math.min(actor.hp,effectiveMaxHp(actor));
  if(removed.length)checkFall(actor,context);
  return removed;
}
export function effectiveMaxHp(actor){
  const reduction=Math.max(0,...actor.effects.map(e=>e.maximumHpReduction||0)),increase=Math.max(0,...actor.effects.map(e=>e.maximumHpIncrease||0));
  const maximum=Math.max(1,actor.maxHp+increase-reduction);return actor.capabilities.exhaustionMode!=='2024'&&actor.exhaustion>=4?Math.floor(maximum/2):maximum;
}
export function temporaryHp(actor,amount,source,context){
  if(amount<=actor.temporaryHp)return;
  actor.temporaryHp=amount;actor.temporaryHpSource=source;context.emit({type:'temporary-hp',actor:actor.slot,amount,source:source.id});
}
export function rollEffectBonus(actor,kind,context){
  let value=0;
  // Same named spells do not stack. Different effects do, e.g. Bless and Bane.
  const active=new Map();for(const e of actor.effects)if(e.rollBonus?.kinds.includes(kind))active.set(e.id,e);
  for(const e of active.values()){
    const roll=context.dice.roll(e.rollBonus.die);value+=roll*e.rollBonus.sign;context.emit({type:'effect-roll',actor:actor.slot,effect:e.id,roll,sign:e.rollBonus.sign,kind});
    if(e.rollBonus.singleUse){removeEffects(actor,x=>x===e,context);const owner=context.actors?.find(a=>a.concentration?.key===e.concentrationKey);if(owner)endConcentration(owner,context,'consumed');}
  }
  return value;
}
export function useInspiration(actor,kind,total,dc,context){
  const effect=actor.effects.find(e=>e.inspirationDie);
  if(!effect||total>=dc)return 0;
  const roll=context.dice.roll(effect.inspirationDie);removeEffects(actor,e=>e===effect,context);context.emit({type:'inspiration-roll',actor:actor.slot,kind,roll});return roll;
}
export function expireEffects(actor,phase,context){
  for(const target of context.actors){
    const removed=removeEffects(target,e=>e[phase]===actor.slot&&e.expires<=actor.turns,context);
    if(removed.some(e=>e.concentrationKey===actor.concentration?.key))endConcentration(actor,context,'duration');
  }
}
export function startEffects(actor,context){
  for(const owner of context.actors)for(const e of owner.effects.filter(e=>e.truthZone)){
    if(Math.abs(actor.position-e.position)>e.radius||e.failedSlots.includes(actor.slot))continue;
    if(!save(actor,'cha',e.dc,context,{reason:'zone-of-truth'})){e.failedSlots.push(actor.slot);context.emit({type:'truth-zone-bound',actor:actor.slot,source:owner.slot});}
  }
  for(const e of actor.effects){
    if(e.temporaryHpEachTurn){const source=context.actors.find(a=>a.slot===e.source);if(source)temporaryHp(actor,Math.max(0,modifier(source.abilities[source.spellcasting.ability])),e,context);}
  }
}
export function endEffects(actor,context){
  for(const e of [...actor.effects])if(e.repeat){
    const disadvantage=!!e.firstSaveDisadvantage||!!e.repeatDisadvantage;e.firstSaveDisadvantage=false;
    if(save(actor,e.repeat,e.dc,context,{reason:e.id,source:context.actors.find(a=>a.slot===e.source),spell:!!e.spell,condition:e.condition,disadvantage})){
      removeEffects(actor,x=>x===e,context);
      const owner=context.actors.find(a=>a.concentration?.key===e.concentrationKey);
      if(owner&&!context.actors.some(a=>a.effects.some(x=>x.concentrationKey===e.concentrationKey)))endConcentration(owner,context,'saving-throw');
    }
  }
}
