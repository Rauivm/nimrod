import {arenaError} from '../catalog.js';
import {armorClass,modifier} from './rules.js';
import {spellSpec,spellParts} from './spellCatalog.js';
import {spellPayment,payForSpell,consumeSpellMaterial,spellModifier,spellDc,spellAttackBonus,spellRange,spellDuration} from './spellState.js';
import {has,incapacitated,distance,save,abilityCheck,attackRoll,rollDamage,damageGroup,heal,endConcentration,endInvisibility,moveActor,wardAttack,canHarm,canReact} from './combat.js';
import {addEffect,removeEffects,effectiveMaxHp,temporaryHp} from './effects.js';
import {prepareSpellHands} from './hands.js';
import {metamagicSave} from './metamagic.js';
import {canSee,canSeePoint,samePlane} from './visibility.js';
import {canUseAction,canUseBonus,spendBudget,spendAttack,isSlowed} from './actions.js';
import {segmentCircle,segmentBox} from './geometry.js';

const harmful=spec=>['attack','save','missile','debuff','control','mark','instant-death'].includes(spec.kind)||spec.kind==='zone'&&(spec.spikes||spec.sleet);
const concentration=spec=>spec.components.includes('concentration');
const visible=canSee;
const budgetKey={action:'action',bonus:'bonus',reaction:'reaction'};
function casterEffect(actor,spec,level,context,properties={}){
  const rounds=spec.id==='hunters-mark'?(level>=5?14400:level>=3?4800:600):spellDuration(spec),key=concentration(spec)?actor.concentration?.key:null;
  return {id:spec.id,spell:spec.id,spellLevel:level,source:actor.slot,plane:!!actor.absent,dc:spellDc(actor),...(key?{concentrationKey:key}:{}),
    ...(rounds!=null?{[spec.until==='end'?'untilSourceEnd':'untilSourceStart']:actor.slot,expires:actor.turns+rounds}:{}),...properties};
}
function rider(actor,target,spec,level,context,result={}){
  const add=properties=>addEffect(target,casterEffect(actor,spec,level,context,properties),context);
  switch(spec.rider){
    case 'no-healing':add({id:'chill-touch',condition:'no-healing',untilSourceStart:actor.slot,expires:actor.turns+1});break;
    case 'slow-10':add({speedPenalty:10,untilSourceStart:actor.slot,expires:actor.turns+1});break;
    case 'no-reactions':add({condition:'no-reactions',untilSourceStart:target.slot,expires:target.turns+1});break;
    case 'mockery':add({id:'mockery',untilSourceEnd:target.slot,expires:target.turns+1});break;
    case 'guiding-bolt':add({id:'guiding-bolt',untilSourceEnd:actor.slot,expires:actor.turns+1});break;
    case 'push-10':moveActor(target,target.position+Math.sign(target.position-actor.position||1)*10,context,{forced:true});break;
    case 'blindness':add({condition:'blinded',repeat:'con',untilSourceStart:actor.slot,expires:actor.turns+10});break;
    case 'harm-max-hp':if(!result.saved){add({maximumHpReduction:result.damage,disease:true,untilSourceStart:actor.slot,expires:actor.turns+600});target.hp=Math.min(target.hp,effectiveMaxHp(target));}break;
  }
}
function rollParts(actor,spec,level,context,{critical=false,cast}={}){
  actor.capabilities.prepareSpellDamage?.({actor,spec,cast,...context});
  const parts=spellParts(spec,level,actor.level,spellModifier(actor));
  return parts.map(part=>{
    const maximum=!!actor.capabilities.maxSpellDamage?.(actor,spec,level,cast);
    const rolls=maximum?Array.from({length:part.count*(critical?2:1)},()=>({sides:part.sides,initial:part.sides,reroll:null,value:part.sides})):rollDamage(context.dice,part.count,part.sides,{critical});
    actor.capabilities.alterSpellDice?.({actor,spec,level,part,rolls,cast,...context});
    const bonus=part.bonus+(actor.capabilities.spellDamageBonus?.({actor,spec,level,part,cast,...context})||0);
    context.emit({type:'spell-damage-dice',actor:actor.slot,spell:spec.id,damageType:part.type,rolls:rolls.map(r=>r.value),sides:part.sides,bonus,maximum});
    return {raw:Math.max(0,rolls.reduce((n,r)=>n+r.value,0)+bonus),type:part.type};
  });
}
function resolveDamageSpell(actor,target,spec,level,context,cast){
  if(spec.id==='vicious-mockery'&&has(target,'deafened'))return {damage:0,reason:'deafened'};
  if(spec.id==='harm'&&target.capabilities.diseaseImmune)return {damage:0,reason:'disease-immunity'};
  const activity=Object.values(spec.activities).find(a=>a.type==='attack'||a.type==='save');
  if(spec.kind==='attack'){
    const beams=spec.beams==='cantrip'?1+Number(actor.level>=5)+Number(actor.level>=11)+Number(actor.level>=17):spec.beams==='slot-plus-one'?level+1:1;
    let total=0;
    for(let beam=0;beam<beams&&actor.hp&&target.hp&&samePlane(actor,target);beam++){
      if(!spendAttack(actor,context))break;
      if(wardAttack(target,actor,context))continue;
      const ranged=activity.attack.type.value==='ranged';
      const metal=spec.metalAdvantage&&['chain-shirt','scale-mail','breastplate','half-plate','ring-mail','chain-mail','splint','plate'].includes(target.armor);
      const roll=attackRoll(actor,target,context,{bonus:spellAttackBonus(actor),ranged,weapon:false,extraAdvantage:metal,attack:{ranged,spell:true},normalRange:spellRange(spec)||5});
      context.emit({type:'spell-attack',actor:actor.slot,target:target.slot,spell:spec.id,beam,...roll});
      if(roll.hit){const packets=rollParts(actor,spec,level,context,{critical:roll.critical,cast});total+=damageGroup(target,packets,context,{source:actor.slot,magical:true,attack:true,ranged}).total;rider(actor,target,spec,level,context);}
      endInvisibility(actor,context);
      if(roll.hit&&actor.hp&&target.hp)actor.capabilities.afterSuccessfulAttack?.({actor,target,spec,...context});
      target.capabilities.afterAttack?.({actor:target,attacker:actor,attack:{ranged,spell:true},hit:roll.hit,...context});
    }
    return {damage:total};
  }
  const adjustment=metamagicSave(actor,target,spec,cast,context),ability=activity.save.ability,saved=adjustment.automatic||save(target,ability,spellDc(actor),context,{reason:spec.id,source:actor,spell:true,disadvantage:adjustment.disadvantage});
  const sculpted=cast.sculptSlots?.includes(target.slot),half=!sculpted&&(activity.damage.onSave==='half'||spec.level===0&&actor.capabilities.potentCantrip);
  let total=0;
  if(!saved||half){const packets=rollParts(actor,spec,level,context,{cast});total=damageGroup(target,packets,context,{source:actor.slot,magical:true,saveAbility:ability,saved,saveHalf:half,minimumHp:spec.minimumHp||0}).total;}
  if(!saved)rider(actor,target,spec,level,context,{saved,damage:total});
  if(spec.terrain)addEffect(actor,casterEffect(actor,spec,level,context,{position:target.position,elevation:0,terrain:spec.terrain,untilSourceStart:undefined,untilSourceEnd:actor.slot,expires:actor.turns+1}),context);
  return {damage:total,saved};
}
function resolveBuff(actor,target,spec,level,context){
  const properties={};
  for(const key of ['ac','baseAc','rollBonus','condition','incomingDisadvantage','endsOnHostile','fearImmunity','temporaryHpEachTurn','resistance','speed','trueStrike','ward','maxHealingDice','saveAdvantageAbilities','weaponExtra','deathWard','freedomOfMovement','protectionCreatureTypes'])if(spec[key]!=null)properties[key]=spec[key];
  if(spec.trueStrike){properties.target=target.slot;properties.minimumTurn=actor.turns+1;target=actor;}
  if(spec.chooseResistance)properties.resistance=actor.choices?.energyResistance||spec.chooseResistance[0];
  addEffect(target,casterEffect(actor,spec,level,context,properties),context);return {effect:spec.id};
}
function resolveControl(actor,target,spec,level,context,cast){
  if(spec.humanoid&&(target.creatureType||'humanoid')!=='humanoid')return {affected:false,reason:'creature-type'};
  if(spec.hpLimit&&target.hp>spec.hpLimit)return {affected:false,reason:'hit-point-limit'};
  if(spec.id==='hideous-laughter'&&target.abilities.int<5)return {affected:false,reason:'intelligence'};
  const adjustment=spec.save?metamagicSave(actor,target,spec,cast,context):{};
  const saved=spec.save?(adjustment.automatic||save(target,spec.save,spellDc(actor),context,{reason:spec.id,source:actor,spell:true,condition:spec.condition,disadvantage:adjustment.disadvantage})):false;
  if(saved)return {affected:false,saved:true};
  const properties={};for(const key of ['condition','repeat','highlight','rollBonus','breakOnDamage','slow','speedFactor','ac','savePenalty','noReactions'])if(spec[key]!=null)properties[key]=spec[key];
  if(!spec.save&&spec.repeat&&cast.heightened&&!cast.heightenedUsed){properties.firstSaveDisadvantage=true;cast.heightenedUsed=true;}
  addEffect(target,casterEffect(actor,spec,level,context,properties),context);
  if(spec.prone)addEffect(target,{id:'prone',condition:'prone',source:actor.slot},context);
  return {affected:true,saved:false};
}
function resolveHeal(actor,target,spec,level,context){
  if(['undead','construct'].includes(target.creatureType))return {healed:0,reason:'creature-type'};
  let amount=spec.fixed!=null?spec.fixed+(spec.perSlot||0)*(level-spec.level):0;
  if(spec.fixed==null)for(const part of spellParts(spec,level,actor.level,spellModifier(actor))){
    const maximum=actor.capabilities.maxHealingDice||target.effects.some(e=>e.maxHealingDice);
    const rolls=maximum?Array(part.count).fill(part.sides):Array.from({length:part.count},()=>context.dice.roll(part.sides));
    amount+=rolls.reduce((n,v)=>n+v,0)+part.bonus;context.emit({type:'spell-healing-dice',actor:actor.slot,spell:spec.id,rolls,sides:part.sides,bonus:part.bonus,maximum:!!maximum});
  }
  amount+=actor.capabilities.spellHealingBonus?.({actor,target,spec,level,...context})||0;
  const healed=heal(target,amount,spec.id,context.emit);
  actor.capabilities.afterSpellHealing?.({actor,target,spec,level,healed,...context});
  if(spec.id==='heal'||spec.id==='mass-heal'){target.conditions=target.conditions.filter(c=>!['blinded','deafened'].includes(c));removeEffects(target,e=>e.disease||['blinded','deafened'].includes(e.condition),context);}
  return {healed};
}
function resolveRestoration(actor,target,spec,context){
  if(spec.id==='greater-restoration'&&target.exhaustion>0){target.exhaustion--;context.emit({type:'restoration',actor:actor.slot,target:target.slot,exhaustion:target.exhaustion});return {restored:true};}
  const condition=spec.conditions.find(c=>has(target,c));
  if(condition){target.conditions=target.conditions.filter(c=>c!==condition);removeEffects(target,e=>e.condition===condition,context);return {restored:true,condition};}
  const removed=removeEffects(target,e=>e.disease||spec.restoreMaxHp&&e.maximumHpReduction,context);return {restored:removed.length>0};
}
function resolveDispel(actor,target,level,context){
  const spells=[...new Set(target.effects.filter(e=>e.spell).map(e=>e.spell))],removed=[];
  for(const id of spells){const effects=target.effects.filter(e=>e.spell===id),power=Math.max(...effects.map(e=>e.spellLevel||1));
    if(power<=level||abilityCheck(actor,actor.spellcasting.ability,10+power,context)>=10+power){
      removeEffects(target,e=>e.spell===id,context);removed.push(id);
    }
  }
  return {removed};
}
export function activateSpiritualWeapon(actor,target,context,{initial=false,effect=null}={}){
  const e=effect||[...actor.effects].reverse().find(e=>e.id==='spiritual-weapon');
  if(!e||!target.hp||!initial&&!canUseBonus(actor,context))return false;
  if(!initial){spendBudget(actor,'bonus',context);const delta=target.position-e.position;e.position+=Math.sign(delta)*Math.min(20,Math.abs(delta));context.emit({type:'spiritual-weapon-move',actor:actor.slot,position:e.position});}
  if(Math.abs(target.position-e.position)>5)return true;
  if(!spendAttack(actor,context))return true;
  if(wardAttack(target,actor,context))return true;
  const roll=attackRoll(actor,target,context,{bonus:spellAttackBonus(actor),weapon:false,attack:{ranged:false,spell:true}});
  context.emit({type:'spell-attack',actor:actor.slot,target:target.slot,spell:'spiritual-weapon',...roll});
  if(roll.hit){const count=1+Math.floor((e.spellLevel-2)/2),rolls=rollDamage(context.dice,count,8,{critical:roll.critical}),raw=rolls.reduce((n,r)=>n+r.value,0)+spellModifier(actor);
    context.emit({type:'spell-damage-dice',actor:actor.slot,spell:'spiritual-weapon',rolls:rolls.map(r=>r.value),sides:8,bonus:spellModifier(actor),damageType:'force'});
    damageGroup(target,[{raw:Math.max(0,raw),type:'force'}],context,{source:actor.slot,attack:true,magical:true});}
  endInvisibility(actor,context);return true;
}
export function applyMovementZones(actor,from,to,context){
  const start={position:from,elevation:context.fromHeight??actor.elevation??0},end={position:to,elevation:actor.elevation||0};
  if(distance(start,end)===0)return;
  for(const owner of context.actors)for(const e of [...owner.effects]){
    if(Boolean(e.plane)!==Boolean(actor.absent)||!actor.hp)continue;
    if(e.spikes&&!context.teleport&&start.elevation===0&&end.elevation===0){
      const inside=segmentBox(start,end,e,e.terrain.radius,0);if(!inside)continue;
      if(!(e.spikeRecognitionChecked||[]).includes(actor.slot)){e.spikeRecognitionChecked||=[];e.spikeRecognitionChecked.push(actor.slot);const recognized=abilityCheck(actor,'wis',e.dc,context,{skill:'prc',sense:'sight',reason:'spike-growth-recognition'})>=e.dc;context.emit({type:'spike-growth-recognition',actor:actor.slot,source:owner.slot,recognized});}
      e.spikeTravel||={};const feet=distance(start,end)*(inside[1]-inside[0])+(e.spikeTravel[actor.slot]||0),steps=Math.floor((feet+1e-8)/5);e.spikeTravel[actor.slot]=Math.max(0,feet-steps*5);
      for(let step=0;step<steps&&actor.hp&&owner.effects.includes(e);step++){const rolls=rollDamage(context.dice,2,4);context.emit({type:'spike-growth-dice',actor:owner.slot,target:actor.slot,rolls:rolls.map(r=>r.value)});damageGroup(actor,[{raw:rolls.reduce((n,r)=>n+r.value,0),type:'piercing'}],context,{source:owner.slot,magical:true});}
    }
    if(e.sleet){
      const inside=segmentBox(start,end,e,e.terrain.radius,e.obscurity.height),beganInside=pointInSleet(start,e);
      if((context.teleport?pointInSleet(end,e):inside&&!beganInside)&&e.lastEntry?.[actor.slot]!==context.turnId){e.lastEntry||={};e.lastEntry[actor.slot]=context.turnId;applySleet(owner,actor,e,context);}
    }
    if(e.id==='guardian-of-faith'&&owner!==actor&&e.lastTriggeredTurn!==context.turnId&&e.remainingDamage>0&&(context.teleport?distance(end,e)<=10:distance(end,e)<=10||distance(start,e)>10&&segmentCircle(start,end,e,10))){
      e.lastTriggeredTurn=context.turnId;
      const saved=save(actor,'dex',e.dc,context,{reason:'guardian-of-faith',source:owner,spell:true}),result=damageGroup(actor,[{raw:20,type:'radiant'}],context,{source:owner.slot,magical:true,saveAbility:'dex',saveHalf:true,saved});
      e.remainingDamage-=result.total;if(e.remainingDamage<=0)removeEffects(owner,x=>x===e,context);
    }
  }
}
const pointInSleet=(actor,e)=>Math.abs(actor.position-e.position)<=e.terrain.radius&&(actor.elevation||0)>=(e.elevation||0)&&(actor.elevation||0)<=(e.elevation||0)+e.obscurity.height;
function applySleet(owner,actor,e,context){
  const adjustment=metamagicSave(owner,actor,{save:'dex'},e.zoneCast||{},context);
  const saved=adjustment.automatic||save(actor,'dex',e.dc,context,{reason:'sleet-storm',source:owner,spell:true,disadvantage:adjustment.disadvantage});
  if(!saved)addEffect(actor,{id:'sleet-storm-prone',condition:'prone',source:owner.slot},context);
  if(actor.concentration){const adjustment=metamagicSave(owner,actor,{save:'con'},e.zoneCast||{},context);if(!adjustment.automatic&&!save(actor,'con',e.dc,context,{reason:'sleet-storm-concentration',source:owner,spell:true,disadvantage:adjustment.disadvantage}))endConcentration(actor,context,'sleet-storm');}
}
export function applyStartZones(actor,context){
  for(const owner of context.actors)for(const e of [...owner.effects])if(e.sleet&&Boolean(e.plane)===Boolean(actor.absent)&&pointInSleet(actor,e))applySleet(owner,actor,e,context);
}
function resolveEffect(actor,target,spec,level,context,cast,options){
  switch(spec.kind){
    case 'zone':{
      const position=options.position??target.position,elevation=spec.darkness?(target.elevation||0):0;
      const recognition=spec.spikes?context.actors.filter(a=>canSeePoint(a,{position,elevation,absent:actor.absent},context)).map(a=>a.slot):[];
      addEffect(actor,casterEffect(actor,spec,level,context,{position,elevation,darkness:spec.darkness,terrain:spec.terrain,obscurity:spec.obscurity,spikes:spec.spikes,spikeRecognitionChecked:recognition,sleet:spec.sleet,zoneCast:{...cast}}),context);
      if(spec.darkness)for(const owner of context.actors)removeEffects(owner,e=>e.illumination&&e.spellLevel<=2&&distance(owner,{position,elevation})<=55,context);
      return {created:true};
    }
    case 'instant-death':{
      if(target.hp>spec.hpLimit)return {affected:false,reason:'hit-point-limit'};
      if(target.effects.some(e=>e.deathWard)){removeEffects(target,e=>e.deathWard,context);context.emit({type:'death-ward',actor:target.slot,instantDeathPrevented:true});return {affected:false,reason:'death-ward'};}
      target.hp=0;target.dead=true;target.capabilities.onInstantDeath?.({actor:target,...context});endConcentration(target,context,'instant-death');context.emit({type:'instant-death',actor:actor.slot,target:target.slot,spell:spec.id});actor.capabilities.onKnockoutTarget?.({actor,target,...context});return {affected:true};
    }
    case 'truth-zone':{
      const effect=casterEffect(actor,spec,level,context,{truthZone:true,position:target.position,radius:15,failedSlots:[]});
      addEffect(actor,effect,context);return {created:true};
    }
    case 'ritual-question':throw arenaError('Consulta divina exige tempo e adjudicação fora do duelo.');
    case 'attack':case 'save':return resolveDamageSpell(actor,target,spec,level,context,cast);
    case 'buff':return resolveBuff(actor,target,spec,level,context);
    case 'control':case 'debuff':return resolveControl(actor,target,spec,level,context,cast);
    case 'heal':return resolveHeal(actor,target,spec,level,context);
    case 'restoration':return resolveRestoration(actor,target,spec,context);
    case 'mark':addEffect(target,casterEffect(actor,spec,level,context,{weaponMark:spec.weaponMark}),context);return {marked:true};
    case 'spiritual-weapon':{
      const effect=casterEffect(actor,spec,level,context,{position:target.position});addEffect(actor,effect,context);activateSpiritualWeapon(actor,target,context,{initial:true,effect:actor.effects.at(-1)});return {created:true};
    }
    case 'guardian':{
      const direction=Math.sign(target.position-actor.position||1),position=[target.position+direction*10,target.position-direction*10].find(x=>Math.abs(x-actor.position)<=spellRange(spec)&&context.actors.every(a=>Math.hypot(a.position-x,a.elevation||0)>=10));
      if(position==null)throw arenaError('Guardian of Faith exige espaço desocupado para o guardião Grande.');
      addEffect(actor,casterEffect(actor,spec,level,context,{position,elevation:0,remainingDamage:60,lastTriggeredTurn:null}),context);return {created:true,position};
    }
    case 'utility':{
      if(spec.stabilize&&target.hp===0&&!target.dead)target.stable=true;
      if(spec.illumination&&level<=2&&context.actors.some(owner=>owner.effects.some(e=>e.darkness&&Boolean(e.plane)===Boolean(actor.absent)&&distance(actor,e)<=55))){context.emit({type:'spell-dispelled',actor:actor.slot,spell:spec.id,source:'darkness'});return {resolved:true,dispelled:true};}
      if(spec.hand||spec.illumination)addEffect(actor,casterEffect(actor,spec,level,context,{illumination:!!spec.illumination,hand:!!spec.hand,position:actor.position}),context);
      context.emit({type:'utility-spell',actor:actor.slot,target:target.slot,spell:spec.id,stabilized:!!target.stable});return {resolved:true};
    }
    case 'revive':{
      if(!target.dead||target.deathRound==null||context.round-target.deathRound>spec.deathRounds)return {restored:false};
      target.dead=false;target.hp=spec.restoredHp;context.emit({type:'revived',actor:actor.slot,target:target.slot,spell:spec.id,remainingHp:target.hp});return {restored:true};
    }
    case 'temporary-hp':{const roll=context.dice.roll(4),amount=roll+4+5*(level-1);temporaryHp(target,amount,{id:spec.id},context);return {temporaryHp:amount};}
    case 'missile':{
      if(target.effects.some(e=>e.id==='shield')||attemptShield({actor:target,attacker:actor,magicMissile:true,...context})){context.emit({type:'magic-missile-blocked',actor:actor.slot,target:target.slot});return {damage:0};}
      // Darts strike simultaneously; SRD shared damage roll, one packet group.
      actor.capabilities.prepareSpellDamage?.({actor,spec,cast,...context});
      const rolls=[{sides:4,initial:actor.capabilities.maxSpellDamage?.(actor,spec,level,cast)?4:context.dice.roll(4),reroll:null}];rolls[0].value=rolls[0].initial;actor.capabilities.alterSpellDice?.({actor,spec,level,rolls,cast,...context});
      const roll=rolls[0].value,darts=2+level,bonus=actor.capabilities.spellDamageBonus?.({actor,spec,level,part:{type:'force'},cast,...context})||0;
      context.emit({type:'magic-missile',actor:actor.slot,target:target.slot,roll,darts,bonus});
      return {damage:damageGroup(target,[{raw:(roll+1+bonus)*darts,type:'force'}],context,{source:actor.slot,magical:true,sharedMultiplier:darts}).total};
    }
    case 'counterspell':{
      const incoming=options.incoming;if(!incoming)throw arenaError('Counterspell exige uma magia em execução.');
      const success=incoming.level<=level||abilityCheck(actor,actor.spellcasting.ability,10+incoming.level,context)>=10+incoming.level;
      return {counterSuccess:success};
    }
    case 'dispel':return resolveDispel(actor,target,level,context);
    case 'teleport':{const enemy=context.actors.find(a=>a.slot!==actor.slot),position=options.position??actor.position-Math.sign((enemy?.position??actor.position+1)-actor.position||1)*spellRange(spec);
      if(!Number.isFinite(position)||Math.abs(position-actor.position)>spellRange(spec))throw arenaError('Destino fora do alcance do teleporte.');
      if(context.actors.some(a=>a.slot!==actor.slot&&samePlane(actor,a)&&distance(a,{position,elevation:actor.elevation||0})<5)){
        if(spec.id==='misty-step')throw arenaError('O destino deve estar desocupado.');
        const dice=rollDamage(context.dice,4,6);damageGroup(actor,[{raw:dice.reduce((n,r)=>n+r.value,0),type:'force'}],context,{source:actor.slot,magical:true});return {failed:true,reason:'occupied-space'};
      }
      moveActor(actor,position,context,{forced:true,teleport:true});return {position};}
    default:throw Error('Missing spell resolver');
  }
}

function attemptCounter(actor,spec,level,context,depth){
  if(!spec.components.some(c=>['vocal','somatic','material'].includes(c)))return false;
  if(depth>6)throw Error('Counterspell reaction budget exceeded');
  const enemy=context.actors.find(a=>a.slot!==actor.slot&&a.hp>0);
  if(!enemy||!canReact(enemy)||distance(actor,enemy)>60||!visible(enemy,actor,context))return false;
  const payment=spellPayment(enemy,'counterspell');if(!payment)return false;
  try{const result=castSpell(enemy,'counterspell',actor,context,{level:payment.level,reaction:true,incoming:{spell:spec.id,level},depth:depth+1});return result.counterSuccess===true&&!result.countered;}catch(error){if(error.statusCode)return false;throw error;}
}
export function castSpell(actor,id,target,context,options={}){
  const baseSpec=spellSpec(id),payment=spellPayment(actor,id,options.level);
  if(!payment)throw arenaError(`Espaço ou conhecimento indisponível para ${baseSpec.name}.`);
  const customization=actor.capabilities.castingOptions?.({actor,spec:baseSpec,options:{...options,level:payment.level},...context})||{},spec={...baseSpec,...customization.spec};
  const activation=options.reaction?'reaction':spec.activation.type,key=budgetKey[activation];
  if(harmful(spec)&&!canHarm(actor,target))throw arenaError('Charmed impede efeitos hostis contra quem enfeitiçou a criatura.');
  if(!samePlane(actor,target))throw arenaError('O alvo está em outro plano.');
  if(!payment)throw arenaError(`Espaço ou conhecimento indisponível para ${spec.name}.`);
  if(options.reaction&&spec.activation.type!=='reaction'||spec.activation.type==='reaction'&&!options.reaction)throw arenaError('Esta magia exige o gatilho de reação correto.');
  if(spec.id==='shield'&&!['attack','missile'].includes(options.incoming?.kind))throw arenaError('Shield exige um ataque que acertou ou Magic Missile.');
  if(!key||!actor[key]||!actor.hp||incapacitated(actor)||actor.rage||activation==='action'&&!canUseAction(actor,context)||activation==='bonus'&&!canUseBonus(actor,context)||activation==='reaction'&&!canReact(actor))throw arenaError('Ação ou capacidade de conjurar indisponível.');
  if(has(actor,'silenced')&&spec.components.includes('vocal'))throw arenaError('Não é possível usar componente verbal nesta área.');
  if(spec.requiresSight&&!visible(actor,target,context))throw arenaError('A magia exige enxergar o alvo ou destino.');
  if(actor.bonusSpellTurn===context.turnId&&!(spec.level===0&&activation==='action')||activation==='bonus'&&actor.otherSpellTurn===context.turnId)throw arenaError('Magia como ação bônus permite apenas outro truque de uma ação no mesmo turno.');
  const range=spellRange(spec);
  if(spec.kind==='zone'&&options.position!=null&&(!Number.isFinite(options.position)||distance(actor,{position:options.position,elevation:0})>range))throw arenaError('Ponto da área fora do alcance.');
  if(actor.slot!==target.slot&&range>0&&distance(actor,target)>range||actor.slot!==target.slot&&range===0)throw arenaError('Alvo fora do alcance.');
  if(spec.id==='mage-armor'&&target.armor!=='none')throw arenaError('Mage Armor exige alvo sem armadura.');
  if(spec.id==='counterspell'&&(!options.incoming||!visible(actor,target,context)))throw arenaError('Não há conjuração visível para interromper.');
  if(spec.id==='hellish-rebuke'&&options.incoming?.kind!=='damaged')throw arenaError('Hellish Rebuke exige ter sofrido dano da criatura.');
  if(spec.components.includes('material')&&(spec.materials.cost>0||spec.materials.consumed)&&!(actor.materials?.[id]>0)||spec.components.includes('material')&&!spec.materials.cost&&!spec.materials.consumed&&!actor.hasFocus)throw arenaError('Componente material indisponível.');
  const additional=customization.meta?.twinned?(options.additionalTargets||[]).map(slot=>context.actors.find(a=>a.slot===slot)):[];
  if(additional.some(a=>!a||a.slot===target.slot||!samePlane(actor,a)||distance(actor,a)>range||spec.requiresSight&&!visible(actor,a,context)))throw arenaError('Alvo adicional de Twinned Spell inválido.');
  if(customization.meta?.carefulSlots?.some(slot=>!context.actors.some(a=>a.slot===slot)))throw arenaError('Alvo de Careful Spell ausente.');
  if(customization.meta?.sculptSlots?.some(slot=>{const creature=context.actors.find(a=>a.slot===slot);return !creature||!canSee(actor,creature,context);}))throw arenaError('Sculpt Spells exige enxergar as criaturas escolhidas.');
  const priorInvisibility=actor.effects.filter(e=>e.endsOnHostile),cast={spell:id,level:payment.level,...customization.meta,heightenedTarget:target.slot};
  prepareSpellHands(actor,spec,context);actor.capabilities.beforeCast?.({actor,target,spec,cast,...context});consumeSpellMaterial(actor,spec);payForSpell(actor,payment);spendBudget(actor,key,context);
  if(activation==='bonus')actor.bonusSpellTurn=context.turnId;else if(spec.level>0||activation!=='action')actor.otherSpellTurn=context.turnId;
  actor.spellcasting.castCount++;if(harmful(spec)||actor.slot!==target.slot){actor.sanctuary=false;removeEffects(actor,e=>e.ward,context);}
  if(concentration(spec)){endConcentration(actor,context,'new-spell');actor.concentration={id,key:`${actor.slot}:${actor.spellcasting.castCount}`};}
  context.emit({type:'spell-cast',actor:actor.slot,target:target.slot,spell:id,level:payment.level,payment:payment.kind,activation,dc:spellDc(actor)});
  if(attemptCounter(actor,spec,payment.level,context,options.depth||0)){if(concentration(spec))endConcentration(actor,context,'countered');removeEffects(actor,e=>priorInvisibility.includes(e),context);return {cast:true,countered:true};}
  if(harmful(spec)&&spec.kind!=='attack'&&!spec.target.template.type&&wardAttack(target,actor,context)){removeEffects(actor,e=>priorInvisibility.includes(e),context);return {cast:true,blocked:true};}
  if(isSlowed(actor)&&activation==='action'){
    const roll=context.dice.roll(20);context.emit({type:'slow-spell-check',actor:actor.slot,spell:id,roll,delayed:roll>=11});
    if(roll>=11){actor.pendingSpell={spec,level:payment.level,target:target.slot,cast,options,additional:additional.map(a=>a.slot),concentrationKey:actor.concentration?.key};removeEffects(actor,e=>priorInvisibility.includes(e),context);return {cast:true,delayed:true};}
  }
  const result=resolveEffect(actor,target,spec,payment.level,context,cast,options);
  for(const other of additional){context.emit({type:'spell-twinned',actor:actor.slot,target:other.slot,spell:id});if(harmful(spec)&&spec.kind!=='attack'&&wardAttack(other,actor,context))continue;resolveEffect(actor,other,spec,payment.level,context,cast,options);}
  actor.capabilities.afterCast?.({actor,target,spec,cast,...context});removeEffects(actor,e=>priorInvisibility.includes(e),context);
  return {cast:true,...result};
}
export function discardPendingSpell(actor,context,reason){
  if(!actor.pendingSpell)return;
  const pending=actor.pendingSpell;actor.pendingSpell=null;context.emit({type:'spell-wasted',actor:actor.slot,spell:pending.spec.id,reason});
  if(concentration(pending.spec)&&actor.concentration?.key===pending.concentrationKey)endConcentration(actor,context,'casting-interrupted');
}
export function pendingSpellRange(actor){return actor.pendingSpell?.target===actor.slot?Infinity:spellRange(actor.pendingSpell.spec);}
export function completePendingSpell(actor,context){
  if(!actor.pendingSpell||!canUseAction(actor,context))return false;
  const pending=actor.pendingSpell,target=context.actors.find(a=>a.slot===pending.target),{spec,level,cast,options}=pending;
  spendBudget(actor,'action',context);
  if(!target||!samePlane(actor,target)||target!==actor&&distance(actor,target)>spellRange(spec)||spec.requiresSight&&!canSee(actor,target,context)||harmful(spec)&&!canHarm(actor,target)||concentration(spec)&&actor.concentration?.key!==pending.concentrationKey){discardPendingSpell(actor,context,'target-or-concentration-unavailable');return true;}
  actor.pendingSpell=null;if(spec.level>0)actor.otherSpellTurn=context.turnId;
  context.emit({type:'spell-completed',actor:actor.slot,target:target.slot,spell:spec.id,level});
  if(attemptCounter(actor,spec,level,context,0)){if(concentration(spec))endConcentration(actor,context,'countered');return true;}
  if(harmful(spec)&&spec.kind!=='attack'&&!spec.target.template.type&&wardAttack(target,actor,context))return true;
  resolveEffect(actor,target,spec,level,context,cast,options);
  for(const slot of pending.additional){const other=context.actors.find(a=>a.slot===slot);if(!other||!samePlane(actor,other)||distance(actor,other)>spellRange(spec)||spec.requiresSight&&!canSee(actor,other,context)||harmful(spec)&&!canHarm(actor,other))continue;if(harmful(spec)&&spec.kind!=='attack'&&!spec.target.template.type&&wardAttack(other,actor,context))continue;resolveEffect(actor,other,spec,level,context,cast,options);}
  actor.capabilities.afterCast?.({actor,target,spec,cast,...context});return true;
}
export function attemptShield({actor,attacker,total=0,critical=false,forced=false,magicMissile=false,...context}){
  if(!actor.spellcasting||!canReact(actor)||actor.rage||has(actor,'silenced'))return false;
  if(!magicMissile&&(critical||forced||total>=armorClass(actor,attacker)+5))return false;
  const payment=spellPayment(actor,'shield');if(!payment)return false;
  try{const result=castSpell(actor,'shield',actor,{...context,actors:context.actors},{level:payment.level,reaction:true,incoming:{kind:magicMissile?'missile':'attack'}});return !result.countered;}catch(error){if(error.statusCode)return false;throw error;}
}
