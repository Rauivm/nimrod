import {armorClass,modifier,proficiency,WEAPONS} from './rules.js';
import {effectiveMaxHp,rollEffectBonus,removeEffects,useInspiration} from './effects.js';
import {readyWeapon} from './hands.js';
import {distance,elevation,canFly,movementCost,affordableStep} from './geometry.js';
import {canSee,samePlane} from './visibility.js';
import {spendAttack,canUseAction,spendBudget,oneOption} from './actions.js';
export {distance,canFly};

export const has=(a,id)=>!a.capabilities?.conditionSuppressed?.(a,id)&&!(id==='frightened'&&a.effects.some(e=>e.fearImmunity))
  &&!(id==='invisible'&&a.effects.some(e=>e.highlight))&&(a.conditions.includes(id)||a.effects.some(e=>e.condition===id||id==='no-reactions'&&(e.noReactions||e.turnedBy!=null)));
export const incapacitated=a=>['incapacitated','stunned','paralyzed','petrified','unconscious'].some(c=>has(a,c));
export const canReact=a=>a.hp>0&&a.reaction>0&&!incapacitated(a)&&!has(a,'no-reactions');
export const canHarm=(actor,target)=>!actor.effects.some(e=>e.condition==='charmed'&&e.source===target.slot&&!actor.capabilities.conditionSuppressed?.(actor,'charmed'));
export function checkFall(actor,context){
  if(elevation(actor)<=0||actor.falling||canFly(actor)&&!incapacitated(actor)&&!has(actor,'prone')&&speed(actor)>0)return;
  const feet=elevation(actor);actor.falling=true;actor.elevation=0;actor.flying=false;
  context.emit({type:'fall',actor:actor.slot,feet});
  if(feet>=10&&actor.hp>0){const rolls=rollDamage(context.dice,Math.min(20,Math.floor(feet/10)),6);const result=damageGroup(actor,[{raw:rolls.reduce((n,r)=>n+r.value,0),type:'bludgeoning'}],context,{cause:'fall'});context.emit({type:'fall-dice',actor:actor.slot,rolls:rolls.map(r=>r.value)});if(actor.hp&&result.total>0&&!has(actor,'prone'))actor.conditions.push('prone');}
  actor.falling=false;
}
export function d20(dice,advantage=false,disadvantage=false) {
  const rolls=[dice.roll(20)];if(advantage!==disadvantage)rolls.push(dice.roll(20));
  return {rolls,natural:advantage===disadvantage?rolls[0]:advantage?Math.max(...rolls):Math.min(...rolls)};
}
// Versioned capabilities may spend a finite resource before a roll or reroll
// exactly one die afterward. Without hooks this is the historical d20 path.
export function rollD20Test(actor,context,options={}){
  let advantage=!!options.advantage,disadvantage=!!options.disadvantage;
  if(!options.reroll){
    const incoming=options.kind==='attack'?options.target?.capabilities.beforeIncomingD20?.({actor:options.target,attacker:actor,advantage,disadvantage,...options,...context}):null;
    advantage=advantage||!!incoming?.advantage;disadvantage=disadvantage||!!incoming?.disadvantage;
    const own=actor.capabilities.beforeD20?.({actor,...options,...context,advantage,disadvantage});
    advantage=advantage||!!own?.advantage;disadvantage=disadvantage||!!own?.disadvantage;
    if(own?.suppressAdvantage)advantage=false;
  }
  let initial;
  if(options.reroll&&actor.capabilities.singleDieReroll&&options.previousRolls){
    const rolls=[...options.previousRolls],natural=advantage===disadvantage?rolls[0]:advantage?Math.max(...rolls):Math.min(...rolls);
    rolls[rolls.indexOf(natural)]=context.dice.roll(20);
    initial={rolls,natural:advantage===disadvantage?rolls[0]:advantage?Math.max(...rolls):Math.min(...rolls),advantage,disadvantage};
  }else initial={...d20(context.dice,advantage,disadvantage),advantage,disadvantage};
  const changed=actor.capabilities.afterD20?.({actor,...options,...context,rolled:initial,advantage,disadvantage});
  if(!changed)return initial;
  if(!Array.isArray(changed.rolls)||changed.rolls.length!==initial.rolls.length||changed.rolls.some(n=>!Number.isInteger(n)||n<1||n>20))throw Error('Invalid resource-adjusted D20 roll');
  const natural=advantage===disadvantage?changed.rolls[0]:advantage?Math.max(...changed.rolls):Math.min(...changed.rolls);
  return {...initial,...changed,natural,advantage,disadvantage};
}
export const currentWeaponSpec=(actor,key=actor.weapon)=>actor.capabilities.currentWeaponSpec?.(actor,key)||WEAPONS[key];
export function rollDamage(dice,count,sides,{critical=false,reroll=false}={}) {
  const result=[];
  for(let i=0;i<count*(critical?2:1);i++){
    const initial=dice.roll(sides),again=reroll&&initial<=2?dice.roll(sides):null;
    result.push({sides,initial,reroll:again,value:again??initial});
  }
  return result;
}
export function abilityCheck(actor,ability,dc,context,{skill=null,sense=null,reason=null,advantage=false,disadvantage=false}={}) {
  ability=actor.capabilities.abilityForCheck?.(actor,ability,skill)||ability;
  const factor=skill?(actor.skills[skill]||0):0;
  const half=actor.capabilities.checkBonus?.(actor,ability,factor,{skill,sense})||0;
  advantage=advantage||!!actor.capabilities.checkAdvantage?.(actor,ability,skill,sense);
  advantage=advantage||!!actor.capabilities.saveAdvantage?.(actor,ability,'ability-check')&&ability==='str';
  disadvantage=disadvantage||actor.capabilities.exhaustionMode!=='2024'&&actor.exhaustion>=1;
  disadvantage=disadvantage||actor.effects.some(e=>e.checkDisadvantageAbility===ability);
  const staticBonus=modifier(actor.abilities[ability])+Math.floor(proficiency(actor.level)*factor)+half-(actor.capabilities.d20Penalty?.(actor)||0);
  const {rolls,natural}=rollD20Test(actor,context,{kind:'check',advantage,disadvantage,ability,skill,dc,bonus:staticBonus}),minimum=actor.capabilities.minimumCheck?.(actor,ability,factor);
  let effective=Math.max(natural,minimum||0),bonus=staticBonus+rollEffectBonus(actor,'check',context);
  let total=effective+bonus;
  total+=useInspiration(actor,'check',total,dc,context);
  total+=actor.capabilities.checkAdjustment?.({actor,total,dc,ability,...context})||0;
  for(const opponent of context.actors)if(opponent.slot!==actor.slot)total-=opponent.capabilities.opposingCheckAdjustment?.({actor:opponent,creature:actor,total,dc,ability,...context})||0;
  total=Math.max(total,actor.capabilities.minimumCheckTotal?.(actor,ability)||-Infinity);
  if(total<dc&&actor.resources['stroke-of-luck']>0){actor.resources['stroke-of-luck']--;total+=20-effective;effective=20;context.emit({type:'stroke-of-luck',actor:actor.slot,kind:'ability-check',usesLeft:0});}
  context.emit({type:'ability-check',actor:actor.slot,ability,skill,reason,rolls,effective,bonus,total,dc,success:total>=dc});return total;
}
export function save(actor,ability,dc,context,{advantage=false,disadvantage=false,reason='effect',source=null,spell=false,condition=null}={}) {
  const {dice,emit}=context;
  const auto=['str','dex'].includes(ability)&&['stunned','paralyzed','petrified','unconscious'].some(c=>has(actor,c));
  const bonus=modifier(actor.abilities[ability])+(actor.capabilities.saves?.includes(ability)?proficiency(actor.level):0)+(auto?0:rollEffectBonus(actor,'save',context))+(actor.capabilities.saveBonus?.(actor,ability)||0)-(actor.capabilities.d20Penalty?.(actor)||0);
  const penalties=new Map();for(const e of actor.effects)if(e.savePenalty?.[ability])penalties.set(e.id,Math.max(penalties.get(e.id)||0,e.savePenalty[ability]));
  advantage=advantage||!!actor.capabilities.saveAdvantage?.(actor,ability,reason,{...context,source,spell,condition})||actor.effects.some(e=>e.saveAdvantageAbilities?.includes(ability))||(ability==='dex'&&actor.dodging&&!incapacitated(actor)&&(source?canSee(actor,source,context):!has(actor,'blinded')));
  disadvantage=disadvantage||actor.capabilities.exhaustionMode!=='2024'&&actor.exhaustion>=3;
  let rolled=auto?{rolls:[],natural:0}:rollD20Test(actor,context,{kind:'save',advantage,disadvantage:disadvantage||(ability==='dex'&&has(actor,'restrained')),ability,dc,bonus:bonus-[...penalties.values()].reduce((n,v)=>n+v,0)});
  const adjustedBonus=bonus-[...penalties.values()].reduce((n,v)=>n+v,0);
  let total=auto?null:rolled.natural+adjustedBonus;if(!auto){total+=useInspiration(actor,'save',total,dc,context);total+=actor.capabilities.saveAdjustment?.({actor,total,dc,ability,...context})||0;}let success=!auto&&total>=dc;
  emit({type:'saving-throw',actor:actor.slot,ability,dc,bonus:adjustedBonus,rolls:rolled.rolls,total,success,automatic:auto,reason});
  const rerollResource=actor.capabilities.saveRerollResource;
  const reroll=!success&&!auto?(actor.resources.indomitable>0?'indomitable':rerollResource&&actor.resources[rerollResource]>0?rerollResource:null):null;
  if(reroll){
    const extra=total-rolled.natural-adjustedBonus;
    const classBonus=reroll==='indomitable'?(actor.capabilities.indomitableBonus?.(actor)||0):0;
    actor.resources[reroll]--;rolled=rollD20Test(actor,context,{kind:'save',reroll:true,previousRolls:rolled.rolls,advantage:rolled.advantage??advantage,disadvantage:rolled.disadvantage??(disadvantage||(ability==='dex'&&has(actor,'restrained'))),ability,dc,bonus:adjustedBonus+extra+classBonus});total=rolled.natural+adjustedBonus+extra+classBonus;success=total>=dc;
    emit({type:reroll==='indomitable'?'indomitable':'diamond-soul',actor:actor.slot,ability,dc,bonus:adjustedBonus+extra+classBonus,rolls:rolled.rolls,total,success,usesLeft:actor.resources[reroll]});
  }
  if(!success&&!auto){const extra=actor.capabilities.failedSaveReroll?.({actor,ability,dc,reason,condition,source,spell,...context});if(extra){rolled=rollD20Test(actor,context,{kind:'save',advantage:!!extra.advantage,disadvantage,ability,dc,bonus:adjustedBonus,reroll:true});total=rolled.natural+adjustedBonus;success=total>=dc;emit({type:'save-rerolled',actor:actor.slot,ability,reason,rolls:rolled.rolls,total,success});}}
  if(source&&source!==actor)source.capabilities.onForcedSave?.({actor:source,target:actor,ability,reason,...context});
  return success;
}
export function heal(actor,amount,source,emit) {
  if(actor.hp<=0)return 0;
  const limit=actor.capabilities.healingLimit?.(actor,amount)??amount;
  const healed=has(actor,'no-healing')?0:Math.max(0,Math.min(effectiveMaxHp(actor)-actor.hp,limit));actor.hp+=healed;
  actor.capabilities.afterHealing?.(actor,healed,source);
  emit({type:'healing',actor:actor.slot,source,amount,healed,remainingHp:actor.hp});return healed;
}
export function damage(actor,raw,type,context,options={}) {
  return damageGroup(actor,[{raw,type}],context,options).total;
}
export function endConcentration(actor,context,reason='replaced') {
  if(!actor.concentration)return;
  const current=actor.concentration;actor.concentration=null;
  if(current.key)for(const a of context.actors || []){
    a.effects=a.effects.filter(e=>e.concentrationKey!==current.key);
    if(a.temporaryHpSource?.concentrationKey===current.key){a.temporaryHp=0;a.temporaryHpSource=null;}
    a.hp=Math.min(a.hp,effectiveMaxHp(a));
    checkFall(a,context);
  }
  context.emit({type:'concentration-ended',actor:actor.slot,source:current.id,reason});
}
// Damage types resolve independently, then the simultaneous attack/spell
// changes HP once, makes one concentration save and permits one reaction.
export function damageGroup(actor,packets,context,{source=null,magical=false,attack=false,ranged=false,weapon=null,weaponSpec=null,saveAbility=null,saved=false,saveHalf=false,ignoreDefenses=false,minimumHp=0,sharedMultiplier=1,cause=null}={}) {
  packets=actor.capabilities.incomingDamagePackets?.({actor,packets,...context})??packets;
  if(!Array.isArray(packets)||!packets.length||packets.length>16||packets.some(p=>!Number.isFinite(p.raw)||p.raw<0||p.raw>1000000))throw Error('Invalid damage packet group');
  const sourceActor=context.actors?.find(a=>a.slot===source);
  const scale=sourceActor?.capabilities.outgoingDamageScale?.(sourceActor,actor)??1;
  if(scale!==1){packets=packets.map(p=>({...p,raw:Math.floor(p.raw*scale)}));context.emit({type:'regulation-damage',actor:source,target:actor.slot,multiplier:scale});}
  const modifier=ignoreDefenses?null:actor.capabilities.beforeDamage?.({actor,source:sourceActor,amount:packets.reduce((n,p)=>n+p.raw,0),packets,attack,ranged,weapon,weaponSpec,cause,...context});
  const cutting=!ignoreDefenses?actor.capabilities.damageRollReduction?.({actor,source:sourceActor,...context})||0:0;
  let reduction=(modifier?.reduction||0)+cutting*sharedMultiplier;
  const resolved=packets.map(packet=>{
    let amount=Math.floor(packet.raw);
    if(modifier?.multiplier!=null)amount=Math.floor(amount*modifier.multiplier);
    const subtract=Math.min(amount,reduction);amount-=subtract;reduction-=subtract;
    if(saveHalf){if(saveAbility==='dex'&&(typeof actor.capabilities.evasion==='function'?actor.capabilities.evasion(actor):actor.capabilities.evasion))amount=saved?0:Math.floor(amount/2);else if(saved)amount=Math.floor(amount/2);}
    const adjustedRawDamage=amount,type=packet.type;
    if(!ignoreDefenses){
      const resistance=actor.resistances.includes(type)||actor.effects.some(e=>e.resistance===type||e.resistances?.includes(type))||has(actor,'petrified')||actor.capabilities.resistance?.(actor,type,{magical,attack,ranged,weapon});
      if(actor.immunities.includes(type)||actor.capabilities.damageImmunity?.(actor,type)||type==='poison'&&has(actor,'petrified'))amount=0;
      else {if(resistance)amount=Math.floor(amount/2);if(actor.vulnerabilities.includes(type))amount*=2;}
    }
    return {rawDamage:packet.raw,adjustedRawDamage,damage:amount,damageType:type};
  });
  const amount=resolved.reduce((n,p)=>n+p.damage,0),absorbed=Math.min(actor.temporaryHp,amount);actor.temporaryHp-=absorbed;
  if(amount>0&&sourceActor&&sourceActor!==actor){sourceActor.sanctuary=false;removeEffects(sourceActor,e=>e.ward,context);}
  const previousHp=actor.hp,rawLoss=amount-absorbed;actor.hp=Math.max(Math.min(previousHp,minimumHp),actor.hp-rawLoss);
  if(actor.hp===0&&previousHp>0&&rawLoss>0&&actor.effects.some(e=>e.deathWard)){
    actor.hp=1;removeEffects(actor,e=>e.deathWard,context);context.emit({type:'death-ward',actor:actor.slot,remainingHp:1});
  }
  if(amount>0)actor.damagedSinceLastTurn=true;
  if(amount>0)removeEffects(actor,e=>e.turnedBy!=null||e.breakOnAnyDamage,context);
  if(actor.hp===0)actor.capabilities.preventKnockout?.({actor,rawLoss,previousHp,...context});
  let remainingAbsorption=absorbed;
  resolved.forEach((p,packet)=>{const absorbed=Math.min(remainingAbsorption,p.damage);remainingAbsorption-=absorbed;context.emit({type:'damage',actor:source,target:actor.slot,...p,absorbed,packet,totalPackets:resolved.length,magical,remainingHp:actor.hp});});
  if(incapacitated(actor))endConcentration(actor,context,'incapacitated');
  if(actor.concentration&&amount>0&&!actor.capabilities.ignoreConcentrationDamage?.(actor)&&!save(actor,'con',actor.capabilities.concentrationDc?.(amount)??Math.max(10,Math.floor(amount/2)),context,{reason:'concentration'})){
    endConcentration(actor,context,'damage');
  }
  if(!actor.hp){endConcentration(actor,context,'unconscious');context.emit({type:'knockout',actor:actor.slot,condition:'unconscious',remainingHp:0});if(previousHp>0&&sourceActor&&sourceActor!==actor)sourceActor.capabilities.onKnockoutTarget?.({actor:sourceActor,target:actor,...context});}
  actor.capabilities.afterDamage?.({actor,source:context.actors?.find(a=>a.slot===source),amount,packets,resolved,attack,ranged,...context});
  checkFall(actor,context);
  return {total:amount,packets:resolved};
}
export function attackRoll(actor,target,context,{bonus,ranged=false,normalRange=Infinity,weapon=true,attack={},extraAdvantage=false}={}) {
  const dist=distance(actor,target),closeProne=has(target,'prone')&&dist<=5,seesTarget=canSee(actor,target,context),seenByTarget=canSee(target,actor,context);
  let advantage=extraAdvantage||!seenByTarget||has(target,'stunned')||has(target,'paralyzed')||has(target,'restrained')||has(target,'unconscious')||closeProne
    ||!!actor.capabilities.attackAdvantage?.(actor,attack,{target,...context})||!!target.capabilities.incomingAdvantage?.(target,attack)||target.effects.some(e=>e.highlight||e.id==='guiding-bolt')||actor.effects.some(e=>e.trueStrike&&e.target===target.slot&&actor.turns>=e.minimumTurn);
  const disadvantage=!seesTarget&&!actor.capabilities.ignoreUnseenAttackPenalty||has(actor,'poisoned')||has(actor,'frightened')||has(actor,'prone')||has(actor,'restrained')||actor.capabilities.exhaustionMode!=='2024'&&actor.exhaustion>=3
    ||has(target,'prone')&&dist>5||target.dodging&&!incapacitated(target)&&seenByTarget||target.effects.some(e=>e.incomingDisadvantage)&&!has(actor,'blindsight')
    ||target.effects.some(e=>e.protectionCreatureTypes?.includes(actor.creatureType))||target.capabilities.protectionCreatureTypes?.(target)?.includes(actor.creatureType)
    ||!!target.capabilities.incomingDisadvantage?.(target,attack)
    ||actor.effects.some(e=>e.id==='mockery'||e.masterySap||e.grapple2024&&e.source!==target.slot)||!!actor.capabilities.attackDisadvantage?.(actor,attack,{target,...context})||ranged&&(dist>normalRange||dist<=5&&!incapacitated(target)&&seenByTarget);
  removeEffects(actor,e=>e.id==='mockery',context);removeEffects(target,e=>e.id==='guiding-bolt',context);
  for(const e of [...actor.effects])if(e.trueStrike&&e.target===target.slot&&actor.turns>=e.minimumTurn){removeEffects(actor,x=>x===e,context);endConcentration(actor,context,'true-strike-consumed');}
  if(advantage&&!disadvantage&&target.capabilities.elusive&&!incapacitated(target))advantage=false;
  bonus+=rollEffectBonus(actor,'attack',context)-(actor.capabilities.d20Penalty?.(actor)||0);
  const rolled=rollD20Test(actor,context,{kind:'attack',advantage,disadvantage,target,attack,criticalThreshold:weapon?actor.capabilities.critical:20,bonus,getDc:()=>armorClass(target,actor)}),{rolls,natural}=rolled;let total=natural+bonus;
  if(actor.effects.some(e=>e.masterySap))removeEffects(actor,e=>e.masterySap,context);
  const rolledCritical=natural>=(weapon?actor.capabilities.critical:20),critical=rolledCritical||dist<=5&&(has(target,'paralyzed')||has(target,'unconscious'));
  let ac=armorClass(target,actor);const adjustment=actor.capabilities.attackAdjustment?.({actor,target,total,natural,ac,...context})||0;bonus+=adjustment;total+=adjustment;
  if(natural!==1&&!rolledCritical){const inspiration=useInspiration(actor,'attack',total,ac,context);bonus+=inspiration;total+=inspiration;}
  if(natural!==1&&total>=ac){const cutting=target.capabilities.incomingAttackAdjustment?.({actor:target,attacker:actor,total,natural,ac,critical:rolledCritical,attack,...context})||0;bonus-=cutting;total-=cutting;}
  let hit=natural!==1&&(rolledCritical||total>=ac),forced=false;
  if(!hit&&actor.capabilities.missedAttack?.({actor,target,...context})){hit=true;forced=true;}
  if(hit){context.reactToAttack?.({actor:target,attacker:actor,total,critical,forced,...context});ac=armorClass(target,actor);hit=forced||natural!==1&&(rolledCritical||total>=ac);}
  if(hit)target.capabilities.wasHit?.({actor:target,attacker:actor,...context});
  actor.capabilities.onAttackRollResolved?.({actor,target,attack,hit,critical:hit&&critical,natural,...context});
  return {rolls,natural,bonus,total,ac,hit,critical:hit&&critical,advantage:rolled.advantage,disadvantage:rolled.disadvantage};
}
export function endInvisibility(actor,context){removeEffects(actor,e=>e.endsOnHostile,context);}
export function cleanupGrapples(context){
  for(const target of context.actors||[])removeEffects(target,e=>{
    if(e.grappleKey==null)return false;
    const source=context.actors.find(a=>a.slot===e.source);
    return !source||!source.hp||incapacitated(source)||!samePlane(source,target)||distance(source,target)>(e.reach||5)||e.requiresForm&&source.form?.id!==e.requiresForm;
  },context);
}
export function escapeGrapple(actor,context){
  const effect=actor.effects.find(e=>e.grappleKey!=null&&e.escapeDc);
  if(!effect||!canUseAction(actor,context))return false;
  const score=(ability,skill)=>modifier(actor.abilities[ability])+Math.floor(proficiency(actor.level)*(actor.skills[skill]||0));
  const dex=score('dex','acr')>score('str','ath'),ability=dex?'dex':'str',skill=dex?'acr':'ath';spendBudget(actor,'action',context);
  const escaped=abilityCheck(actor,ability,effect.escapeDc,context,{skill})>=effect.escapeDc;
  if(escaped)removeEffects(actor,e=>e.grappleKey===effect.grappleKey,context);
  context.emit({type:'escape-grapple',actor:actor.slot,source:effect.source,escaped,dc:effect.escapeDc});return true;
}
export function wardAttack(actor,attacker,context){
  if(actor.capabilities.attackWard?.({actor,attacker,...context}))return true;
  const dc=Math.max(actor.sanctuary?(actor.capabilities.sanctuaryDc?.(actor)||0):0,...actor.effects.filter(e=>e.ward).map(e=>e.dc||0));
  if(!dc)return false;
  const blocked=!save(attacker,'wis',dc,context,{reason:'sanctuary'});context.emit({type:'sanctuary',actor:actor.slot,target:attacker.slot,dc,blocked});return blocked;
}
export function weaponAttack(actor,target,context,{offhand=false,reaction=false,weaponId=null,spec=null,abilityOverride=null,attackBonusOverride=null,damageModifierOverride=null,tag=null}={}) {
  if(!canHarm(actor,target)){context.emit({type:'charmed-prevents-attack',actor:actor.slot,target:target.slot});return false;}
  const {dice,emit}=context,weapon=weaponId||(offhand?actor.offhand:actor.capabilities.readyWeapon?.({actor,...context})??readyWeapon(actor,context));
  const weaponSpec=spec||actor.capabilities.weaponSpec?.(actor,weapon)||WEAPONS[weapon];
  const [count,baseSides,type,properties,versatile,normalRange,longRange,flat=0]=weaponSpec;
  if(actor.capabilities.canWieldWeapon&&!actor.capabilities.canWieldWeapon({actor,weapon,weaponSpec,...context}))return false;
  const ranged=properties.includes('ranged'),dist=distance(actor,target),reach=properties.includes('reach')?10:5;
  if(!actor.hp||incapacitated(actor)||!target.hp||!samePlane(actor,target)||has(actor,'petrified')||(!ranged&&dist>reach)||ranged&&dist>longRange)return false;
  if(!spendAttack(actor,context))return false;
  actor.sanctuary=false;
  removeEffects(actor,e=>e.ward,context);
  if(wardAttack(target,actor,context))return true;
  if(ranged&&(properties.includes('ammunition')||properties.includes('thrown'))){
    if(actor.capabilities.consumeAmmunition){if(!actor.capabilities.consumeAmmunition({actor,weapon,weaponSpec,...context}))return false;}
    else {if(actor.ammunition<1){emit({type:'ammunition-empty',actor:actor.slot,weapon});return false;}actor.ammunition--;}
  }
  const abilityKey=actor.capabilities.weaponAbility?.(actor,weapon,weaponSpec);
  const ability=abilityOverride!=null?abilityOverride:abilityKey?modifier(actor.abilities[abilityKey]):properties.includes('finesse')||actor.capabilities.useDex?.(actor,weapon)?Math.max(modifier(actor.abilities.dex),modifier(actor.abilities.str)):modifier(actor.abilities[ranged?'dex':'str']);
  const strength=abilityKey?abilityKey==='str':!ranged&&(!properties.includes('finesse')||actor.abilities.str>=actor.abilities.dex),attack={strength,ranged,weapon,tag,reaction,...(abilityKey?{ability:abilityKey,abilityModifier:ability,weaponSpec}: {})};
  const masteryOverride=actor.capabilities.selectMastery?.({actor,target,attack,...context});if(masteryOverride)attack.masteryOverride=masteryOverride;
  const magic=actor.capabilities.weaponMagicBonus?.(actor,weapon,{offhand})??(weapon===actor.offhand?actor.magic?.offhand||0:weapon===actor.weapon?actor.magic?.weapon||0:0);
  const trained=actor.capabilities.weaponProficient?.(actor,weapon)??true;
  const archery=actor.capabilities.archeryApplies?.(actor,weapon,weaponSpec)??ranged;
  const {rolls,bonus,total,ac,hit,critical,advantage,disadvantage}=attackRoll(actor,target,context,{bonus:attackBonusOverride??ability+(trained?proficiency(actor.level):0)+magic+(archery&&actor.styles.includes('archery')?2:0)+(actor.capabilities.weaponAttackBonus?.(actor,weapon)||0),ranged,normalRange,attack});
  let damageRolls=[],rawDamage=0,applied=0,damageModifier=0,styleModifier=0;
  actor.attackedSinceLastTurn=true;
  if(hit){
    const sides=actor.twoHanded&&versatile&&!offhand?versatile:baseSides;
    damageRolls=actor.capabilities.rollWeaponDamage?.({actor,target,attack,count,sides,critical,offhand,...context})??rollDamage(dice,count,sides,{critical,reroll:actor.twoHanded&&!offhand&&actor.styles.includes('great-weapon-fighting')});
    if(critical)damageRolls.push(...rollDamage(dice,actor.capabilities.criticalDice?.(actor,attack)||0,sides));
    damageRolls.push(...(actor.capabilities.hitDice?.({actor,target,attack,critical,advantage,disadvantage,...context})||[]));
    damageModifier=damageModifierOverride??actor.capabilities.weaponDamageModifier?.({actor,attack,offhand,ability,magic})??(offhand&&!actor.styles.includes('two-weapon-fighting')?Math.min(ability,0):ability)+magic;
    styleModifier=(actor.styles.includes('dueling')&&(actor.capabilities.duelingApplies?.(actor,attack)??(weapon!=='unarmed'&&!ranged&&!actor.twoHanded&&(!actor.offhand||actor.weaponStowed)))?2:0)+(actor.capabilities.damageBonus?.(actor,attack)||0)+flat;
    rawDamage=Math.max(0,damageRolls.reduce((n,r)=>n+r.value,0)+damageModifier+styleModifier);
    const packets=[{raw:rawDamage,type}];
    const extra=[...actor.effects.filter(e=>e.weaponExtra).map(e=>e.weaponExtra),...target.effects.filter(e=>e.weaponMark&&e.source===actor.slot).map(e=>({...e.weaponMark,type}))];
    for(const p of extra){const rolls=actor.capabilities.rollAttackDamage?.({actor,target,attack,count:p.count,sides:p.sides,critical,...context})??rollDamage(dice,p.count,p.sides,{critical});const raw=rolls.reduce((n,r)=>n+r.value,0);packets.push({raw,type:p.type});emit({type:'weapon-extra-dice',actor:actor.slot,target:target.slot,rolls:rolls.map(r=>r.value),sides:p.sides,damageType:p.type});}
    packets.push(...(actor.capabilities.extraDamagePackets?.({actor,target,weapon,attack,critical,rawDamage,...context})||[]));
    actor.capabilities.onHit?.({actor,target,weapon,attack,tag,rawDamage,...context});
    rawDamage=packets.reduce((n,p)=>n+p.raw,0);
    applied=damageGroup(target,packets,context,{source:actor.slot,magical:magic>0||!!actor.capabilities.magicalWeapon?.(actor,weapon)||weapon==='unarmed'&&!!actor.capabilities.magicalUnarmed,attack:true,ranged,weapon,weaponSpec}).total;
  }
  emit({type:'attack',actor:actor.slot,target:target.slot,weapon,offhand,reaction,rolls,bonus,total,ac,hit,critical:hit&&critical,advantage,disadvantage,
    damageRolls,damageModifier,styleModifier,rawDamage,damage:applied,damageType:type,remainingHp:target.hp,ammunition:actor.ammunition,tag});
  endInvisibility(actor,context);
  actor.capabilities.resolveWeaponMastery?.({actor,target,attack,weapon,hit,critical,damage:applied,...context});
  if(hit&&actor.hp&&target.hp)actor.capabilities.afterSuccessfulAttack?.({actor,target,attack,weapon,critical,damage:applied,...context});
  target.capabilities.afterAttack?.({actor:target,attacker:actor,attack,hit,...context});
  if(actor.hp&&target.hp)actor.capabilities.afterWeaponAttack?.({actor,target,attack,hit,...context});
  return true;
}
export function speed(actor) {
  const revised=actor.capabilities.exhaustionMode==='2024';
  if(!revised&&actor.exhaustion>=5)return 0;
  if(incapacitated(actor)&&!actor.capabilities.canMoveIncapacitated?.(actor)||has(actor,'petrified')||actor.effects.some(e=>e.speedZero)||['grappled','restrained'].some(c=>has(actor,c))&&!actor.effects.some(e=>e.freedomOfMovement))return 0;
  const required=['chain-mail'].includes(actor.armor)?13:['splint','plate'].includes(actor.armor)?15:0;
  const bonus=Math.max(0,...actor.effects.map(e=>e.speed||0)),penalty=Math.max(0,...actor.effects.map(e=>e.speedPenalty||0));
  const base=actor.flying?(actor.capabilities.flySpeed?.(actor)||Math.max(0,...actor.effects.map(e=>e.flySpeed||0))):actor.speed+(actor.capabilities.speed?.(actor)||0);
  const factor=actor.effects.some(e=>e.freedomOfMovement)?1:Math.min(1,...actor.effects.map(e=>e.speedFactor||1));
  return Math.max(0,base+bonus-(actor.effects.some(e=>e.freedomOfMovement)?0:penalty)-(actor.abilities.str<required?10:0)-(revised?5*(actor.exhaustion||0):0))*factor/(!revised&&actor.exhaustion>=2?2:1);
}
export function moveActor(actor,position,context,{forced=false,teleport=false,disengage=false,elevation:height=elevation(actor)}={}) {
  if(!Number.isFinite(position)||!Number.isFinite(height)||height<0||!forced&&(height!==elevation(actor)&&!canFly(actor)||height>0&&has(actor,'prone')))return false;
  let moved=false;
  // Resolve hazards and changed bodies/speeds before permitting another square.
  for(let step=0;step<1000;step++){
    const remaining=Math.hypot(position-actor.position,height-elevation(actor));if(remaining<1e-8)return moved||step===0;
    if(!forced&&(incapacitated(actor)&&!actor.capabilities.canMoveIncapacitated?.(actor)||!actor.hp||speed(actor)===0||oneOption(actor)&&(actor.spentActionTurn===context.turnId||actor.spentBonusTurn===context.turnId)))return moved;
    if(!forced&&height>0&&!actor.flying&&canFly(actor))actor.flying=true;
    const currentSpeed=speed(actor);
    if(!forced){
      if(actor.movementSpeedAtBudget!=null&&actor.movementSpeedAtBudget!==currentSpeed)actor.movementRemaining=Math.max(0,currentSpeed*(1+(actor.dashCount||0))-(actor.movementSpent||0));
      actor.movementSpeedAtBudget=currentSpeed;actor.movementRemaining??=currentSpeed;
    }
    const feet=teleport?remaining:Math.min(5,remaining),ratio=feet/remaining;
    let next={position:actor.position+(position-actor.position)*ratio,elevation:elevation(actor)+(height-elevation(actor))*ratio};
    if(!forced)next=affordableStep(actor,next.position,next.elevation,actor.movementRemaining,context);
    if(!forced&&actor.capabilities.stationaryAttackWhenFrightened&&has(actor,'frightened')){
      const sources=(context.actors||[]).filter(a=>actor.effects.some(e=>e.condition==='frightened'&&e.source===a.slot));
      if(sources.some(source=>distance(next,source)<distance(actor,source)-1e-8))return moved;
    }
    const travelled=Math.hypot(next.position-actor.position,next.elevation-elevation(actor));if(travelled<1e-8)return moved;
    if(!forced)for(const enemy of context.actors||[])if(enemy.slot!==actor.slot&&(enemy.team==null||actor.team==null||enemy.team!==actor.team)&&canReact(enemy)&&!disengage&&!actor.disengaged&&canSee(enemy,actor,context)){
      const spec=currentWeaponSpec(enemy),reach=spec[3].includes('reach')?10:5;
      if(!enemy.capabilities.noAttack&&!actor.capabilities.flyby&&!enemy.effects.some(e=>e.noOpportunity)&&!spec[3].includes('ranged')&&distance(actor,enemy)<=reach&&distance(next,enemy)>reach){enemy.reaction--;context.emit({type:'opportunity-attack',actor:enemy.slot,target:actor.slot});weaponAttack(enemy,actor,context,{reaction:true,tag:'opportunity'});if(!actor.hp||incapacitated(actor))return moved;}
    }
    const from=actor.position,fromHeight=elevation(actor),cost=forced?0:movementCost(actor,next.position,next.elevation,context);
    if(!forced){actor.movementRemaining=Math.max(0,actor.movementRemaining-cost);actor.movementSpent=(actor.movementSpent||0)+cost;}
    actor.position=next.position;actor.elevation=next.elevation;actor.flying=next.elevation>0;moved=true;
    context.emit({type:'move',actor:actor.slot,feet:travelled,cost,forced,teleport,elevation:actor.elevation,distance:context.actors?.find(a=>a.slot!==actor.slot)?distance(actor,context.actors.find(a=>a.slot!==actor.slot)):null});
    actor.capabilities.onMove?.({actor,from,fromHeight,teleport,forced,...context});
    cleanupGrapples(context);context.onMove?.(actor,from,actor.position,{...context,fromHeight,teleport,forced});checkFall(actor,context);
    if((context.actors||[]).some(a=>!a.hp&&a.deathEndsDuel!==false)||!forced&&(incapacitated(actor)&&!actor.capabilities.canMoveIncapacitated?.(actor)||height>0&&has(actor,'prone')))return moved;
  }
  throw Error('Movement budget exceeded');
}
export function dash(actor,context,{bonusAction=false}={}) {
  actor.dashCount=(actor.dashCount||0)+1;actor.movementRemaining=(actor.movementRemaining??speed(actor))+speed(actor);context.emit({type:'dash',actor:actor.slot,bonusAction});
}
export function approach(actor,target,context,preferredRange=null) {
  if(!samePlane(actor,target))return false;
  const spec=currentWeaponSpec(actor),ranged=spec[3].includes('ranged'),reach=spec[3].includes('reach')?10:5;
  if(has(actor,'frightened'))return actor.capabilities.stationaryAttackWhenFrightened?distance(actor,target)<=Math.max(preferredRange??0,ranged?spec[6]:reach):false;
  let available=actor.movementRemaining??speed(actor);
  if(has(actor,'prone')&&available>=speed(actor)/2&&speed(actor)>0){const cost=speed(actor)/2;available-=cost;actor.movementSpent=(actor.movementSpent||0)+cost;actor.conditions=actor.conditions.filter(c=>c!=='prone');actor.effects=actor.effects.filter(e=>e.condition!=='prone');context.emit({type:'stand',actor:actor.slot});}
  actor.movementRemaining=available;
  const desired=preferredRange??(ranged?spec[5]:reach),dist=distance(actor,target),move=Math.max(0,Math.min(dist-desired,available));
  if(move>0){
    let position,height=elevation(actor);
    if(canFly(actor)&&actor.flying){position=actor.position+(target.position-actor.position)*move/dist;height+=(elevation(target)-height)*move/dist;}
    else {const horizontal=Math.abs(target.position-actor.position),horizontalDesired=Math.sqrt(Math.max(0,desired**2-(elevation(target)-height)**2));position=actor.position+Math.sign(target.position-actor.position)*Math.max(0,Math.min(horizontal-horizontalDesired,available));}
    const step=affordableStep(actor,position,height,available,context);moveActor(actor,step.position,context,{elevation:step.elevation});
  }
  return preferredRange!=null?distance(actor,target)<=preferredRange:!ranged?distance(actor,target)<=reach:distance(actor,target)<=spec[6];
}
