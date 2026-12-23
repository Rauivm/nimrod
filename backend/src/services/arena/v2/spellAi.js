import {spellSpec,spellParts} from './spellCatalog.js';
import {spellPayment,spellModifier,spellRange} from './spellState.js';
import {has,incapacitated,distance,canHarm} from './combat.js';
import {castSpell,activateSpiritualWeapon} from './spells.js';
import {effectiveMaxHp} from './effects.js';
import {canSee,samePlane} from './visibility.js';
import {canUseBonus} from './actions.js';
import {WEAPONS} from './rules.js';
export function casterBeforeAction({actor,target,...context}){
  if(!canUseBonus(actor,context)||actor.bonusSpellTurn===context.turnId||actor.otherSpellTurn===context.turnId)return;
  const planned=planSpell(actor,target,context);
  if(distance(actor,target)<=5&&(actor.strategy==='defensive'||planned?.level===0)&&actor.spellcasting.known.includes('misty-step')&&spellPayment(actor,'misty-step')){
    try{castSpell(actor,'misty-step',actor,context);}catch(error){if(!error.statusCode)throw error;}
  }
}
export function casterBonusAction({actor,target,...context}){
  if(!canUseBonus(actor,context)||!actor.hp||!target.hp||incapacitated(actor))return;
  if(activateSpiritualWeapon(actor,target,context))return;
  for(const id of ['healing-word','spiritual-weapon','shield-of-faith']){
    if(!actor.spellcasting?.known.includes(id)||!spellPayment(actor,id)||actor.otherSpellTurn===context.turnId)continue;
    const self=id!=='spiritual-weapon',threshold={aggressive:.25,balanced:.55,defensive:.8}[actor.strategy];
    if(id==='healing-word'&&(actor.hp/effectiveMaxHp(actor)>threshold||has(actor,'no-healing'))||id==='shield-of-faith'&&(actor.strategy==='aggressive'||actor.effects.some(e=>e.id===id)))continue;
    if(!self&&distance(actor,target)>spellRange(spellSpec(id)))continue;
    try{castSpell(actor,id,self?actor:target,context);return;}catch(error){if(!error.statusCode)throw error;}
  }
}
const hostile=new Set(['attack','save','missile','control','debuff','instant-death']);
export function planSpell(actor,target,context){
  if(!actor.spellcasting||actor.rage||incapacitated(actor))return null;
  const threshold={aggressive:.25,balanced:.55,defensive:.8}[actor.strategy],options=[];
  for(const id of actor.spellcasting.known){
    const spec=spellSpec(id);if(spec.activation.type!=='action')continue;
    if(actor.concentration?.id===id)continue;
    if(actor.capabilities.canCastSpell?.(actor,spec)===false)continue;
    const payment=spellPayment(actor,id);if(!payment||actor.bonusSpellTurn===context.turnId&&spec.level>0)continue;
    if(has(actor,'silenced')&&spec.components.includes('vocal'))continue;
    if(spec.components.includes('material')&&((spec.materials.cost>0||spec.materials.consumed)?!(actor.materials[id]>0):!actor.hasFocus))continue;
    const recipient=['heal','buff','temporary-hp','restoration'].includes(spec.kind)?actor:target;
    if(!samePlane(actor,recipient)||spec.requiresSight&&!canSee(actor,recipient,context))continue;
    if(spec.humanoid&&(target.creatureType||'humanoid')!=='humanoid'||spec.hpLimit&&target.hp>spec.hpLimit)continue;
    const level=payment.level,parts=spellParts(spec,level,actor.level,spellModifier(actor));
    const average=parts.reduce((n,p)=>n+p.count*(p.sides+1)/2+p.bonus,0);
    if(spec.kind==='zone'&&(spec.spikes||spec.sleet)&&!actor.concentration&&canHarm(actor,target)){
      const radius=spec.terrain.radius,gap=distance(actor,target),height=target.elevation||0;
      const melee=!(WEAPONS[target.weapon]?.[3]||[]).includes('ranged')&&(!target.spellcasting||target.class==='paladin');
      if(spec.spikes&&height===0&&melee&&gap>radius+5)options.push({id,level,target:target.slot,range:spellRange(spec),score:actor.strategy==='defensive'?90:actor.strategy==='balanced'?40:8});
      if(spec.sleet&&height<=spec.obscurity.height&&(target.concentration||height>0)&&gap>radius/2+5){const range=spellRange(spec),direction=Math.sign(target.position-actor.position||1),wanted=Math.abs(target.position-actor.position)+radius/2,limit=Math.sqrt(Math.max(0,range**2-(actor.elevation||0)**2));options.push({id,level,target:target.slot,range,position:actor.position+direction*Math.min(wanted,limit),score:actor.strategy==='aggressive'?35:85});}
    }
    else if(spec.kind==='heal'&&actor.hp/effectiveMaxHp(actor)<=threshold&&!has(actor,'no-healing'))options.push({id,level,target:actor.slot,range:Infinity,score:1000+Math.min(effectiveMaxHp(actor)-actor.hp,spec.fixed||average)-level});
    else if(spec.kind==='buff'&&!actor.effects.some(e=>e.id===id)&&((id==='mage-armor'&&actor.armor==='none')||actor.strategy!=='aggressive'&&['blur','greater-invisibility'].includes(id)))options.push({id,level,target:actor.slot,range:Infinity,score:actor.turns<=1?{aggressive:30,balanced:80,defensive:100}[actor.strategy]:20});
    else if(spec.kind==='temporary-hp'&&!actor.temporaryHp&&actor.strategy==='defensive')options.push({id,level,target:actor.slot,range:Infinity,score:60});
    else if(hostile.has(spec.kind)){
      if(!canHarm(actor,target))continue;
      let score=average+(spec.kind==='missile'?(2+level)*3.5:0);
      if(spec.kind==='instant-death')score=2000;
      if(spec.beams)score*=spec.beams==='cantrip'?1+Number(actor.level>=5)+Number(actor.level>=11)+Number(actor.level>=17):level+1;
      if(['control','debuff'].includes(spec.kind)){if(spec.condition&&has(target,spec.condition))continue;score=actor.strategy==='defensive'?70:actor.strategy==='balanced'?25:5;}
      if(spec.level>0)score+=actor.strategy==='aggressive'?10:3;
      options.push({id,level,target:target.slot,range:actor.capabilities.spellRange?.(actor,spec)||spellRange(spec)||5,score});
    }
  }
  return options.sort((a,b)=>b.score-a.score||a.level-b.level||a.id.localeCompare(b.id))[0]||null;
}
export function casterAction({actor,target,...context}){
  const plan=planSpell(actor,target,context);if(!plan)return false;
  const recipient=plan.target===actor.slot?actor:target;
  if(recipient!==actor&&distance(actor,target)>plan.range)return false;
  castSpell(actor,plan.id,recipient,context,{level:plan.level,position:plan.position});return true;
}
export function casterRange(actor,target,context){return planSpell(actor,target,context)?.range;}
