import {arenaError,modifier} from '../catalog.js';
import {CLASS_2024,spellProgression2024} from './progression.js';
import {spell2024,spellDice2024} from './spellCatalog.js';
import {has,incapacitated,canReact,canHarm,distance,attackRoll,rollDamage,damageGroup,save,heal,endConcentration,endInvisibility,moveActor,abilityCheck,wardAttack} from './combat.js';
import {addEffect,removeEffects} from './effects.js';
import {canSee,samePlane} from '../v2/visibility.js';
import {canUseAction,canUseBonus,spendBudget} from '../v2/actions.js';
import {prepareSpellHands} from '../v2/hands.js';
import {subclassSpellGranted2024} from './spellGrants.js';
import {combatContext2024} from './context.js';
import {summonCompanion2024} from './companions.js';

const fail=message=>{throw arenaError(message);};
export const spellAbility2024=(actor,classId)=>CLASS_2024[classId]?.ability;
export const spellModifier2024=(actor,classId)=>modifier(actor.abilities[spellAbility2024(actor,classId)]);
export const spellDc2024=(actor,classId)=>8+actor.progression.proficiency+spellModifier2024(actor,classId)+(classId==='sorcerer'&&actor.effects.some(e=>e.id==='innate-sorcery')?1:0);
export function validateSpells2024(spells,classes,options={}){
  options=options||{};
  if(!Array.isArray(spells)||spells.length>300)fail('Lista de magias inválida.');
  const unique=new Set();
  const validated=spells.map(entry=>{
    if(!entry||Object.keys(entry).some(k=>!['id','classId','arcanum'].includes(k)))fail('Magia exige ID e classe de origem explícita.');
    const spec=spell2024(entry.id),c=classes.find(c=>c.id===entry.classId),key=`${entry.classId}:${entry.id}`;
    if(!c||!CLASS_2024[c.id].ability||unique.has(key))fail('Origem de magia ausente ou duplicada.');unique.add(key);
    const secrets=c.id==='bard'&&(c.level>=10||c.subclass==='lore'&&c.level>=6)&&spec.classes.some(id=>['cleric','druid','wizard'].includes(id));
    const invocation=c.id==='warlock'&&entry.id==='mage-armor'&&options.warlock?.invocations?.includes('armor-of-shadows');
    if(!spec.classes.includes(c.id)&&!secrets&&!subclassSpellGranted2024(c,entry.id,options)&&!invocation)fail(`Magia ${entry.id} fora da lista da classe ${c.id}.`);
    const progression=spellProgression2024([c]),highest=c.id==='warlock'?progression.pact.level:progression.slots.reduce((n,v,i)=>v?i:n,0);
    if(spec.level>highest&&!(c.id==='warlock'&&entry.arcanum===true&&progression.arcanum[spec.level]))fail(`Nível de magia indisponível para ${c.id} ${c.level}: ${entry.id}.`);
    if(entry.arcanum!==undefined&&(entry.arcanum!==true||c.id!=='warlock'||!progression.arcanum[spec.level]))fail('Arcanum sem origem/nível válido.');
    if(entry.arcanum&&spells.some(other=>other!==entry&&other.classId==='warlock'&&other.arcanum&&spell2024(other.id).level===spec.level))fail('Apenas um Arcanum pode ser escolhido por círculo.');
    return {...entry};
  });
  const full=[4,5,6,7,9,10,11,12,14,15,16,16,17,17,18,18,19,20,21,22],half=[2,3,4,5,6,6,7,7,9,9,10,10,11,11,12,12,14,14,15,15];
  const tables={bard:full,cleric:full,druid:full,paladin:half,ranger:half,sorcerer:[2,4,6,7,9,10,11,12,14,15,16,16,17,17,18,18,19,20,21,22],warlock:[2,3,4,5,6,7,8,9,10,10,11,11,12,12,13,13,14,14,15,15],wizard:[4,5,6,7,9,10,11,12,14,15,16,16,17,18,19,21,22,23,24,25]};
  for(const c of classes){
    const own=validated.filter(e=>e.classId===c.id),ordinary=own.filter(e=>spell2024(e.id).level>0&&!e.arcanum&&!subclassSpellGranted2024(c,e.id,options)&&!(c.id==='bard'&&c.level>=20&&['power-word-kill','power-word-heal'].includes(e.id))&&!(c.id==='wizard'&&(options.wizard?.mastery?.includes(e.id)||options.wizard?.signature?.includes(e.id))));
    const discoveries=c.id==='bard'&&c.subclass==='lore'&&c.level>=6?own.filter(e=>!spell2024(e.id).classes.includes('bard')&&!subclassSpellGranted2024(c,e.id,options)):[];
    if(c.id==='bard'&&c.level<10&&discoveries.length>2)fail('Magical Discoveries permite somente duas escolhas de outras listas.');
    if(tables[c.id]&&ordinary.length>tables[c.id][c.level-1]+(c.id==='bard'&&c.level<10?discoveries.length:0))fail(`Quantidade de magias preparadas excede ${c.id} ${c.level}.`);
    const cantrips={bard:2+Number(c.level>=4)+Number(c.level>=10),cleric:3+Number(c.level>=4)+Number(c.level>=10)+Number(options.cleric?.order==='thaumaturge'),druid:2+Number(c.level>=4)+Number(c.level>=10)+Number(options.druid?.order==='magician'),sorcerer:4+Number(c.level>=4)+Number(c.level>=10),warlock:2+Number(c.level>=4)+Number(c.level>=10),wizard:3+Number(c.level>=4)+Number(c.level>=10)};
    if(own.filter(e=>spell2024(e.id).level===0&&!subclassSpellGranted2024(c,e.id,options)).length>(cantrips[c.id]||0)+(c.id==='bard'&&c.level<10?discoveries.length:0))fail(`Quantidade de truques excede ${c.id} ${c.level}.`);
  }
  return validated;
}
export function initializeCasting2024(profile){
  if(!profile.classes.some(c=>CLASS_2024[c.id].ability))return null;
  const p=profile.progression.spells;
  return {slots:[...p.slots],maximumSlots:[...p.slots],pact:p.pact?{...p.pact,uses:p.pact.max}:null,arcanum:{...p.arcanum},castCount:0};
}
export function payment2024(actor,entry,context,{slot=null,free=false}={}){
  const spec=spell2024(entry.id),state=actor.spellcasting;if(!state)return null;
  if(spec.level===0)return {kind:'cantrip',level:0};
  if(entry.id==='mage-armor'&&entry.classId==='warlock'&&actor.classOptions.warlock?.invocations?.includes('armor-of-shadows'))return {kind:'invocation',level:1};
  if(free)return {kind:'feature',level:spec.level};
  if(entry.classId==='druid'&&actor.resources['natural-recovery-spell']>0&&subclassSpellGranted2024(actor.classes.find(c=>c.id==='druid'),entry.id,actor.classOptions)&&slot==null)return {kind:'natural-recovery-spell',level:spec.level};
  const w=actor.classOptions?.wizard||{};
  if(entry.classId==='wizard'&&w.mastery?.includes(entry.id)&&slot==null)return {kind:'mastery',level:spec.level};
  if(entry.classId==='wizard'&&w.signature?.includes(entry.id)&&actor.resources[`signature:${entry.id}`]>0&&slot==null)return {kind:`signature:${entry.id}`,level:spec.level};
  if(entry.arcanum&&state.arcanum[spec.level]>0)return {kind:'arcanum',level:spec.level};
  if(actor.slotSpentTurn===context.turnId)return null;
  if(slot!=null)return Number.isInteger(slot)&&slot>=spec.level&&slot<=9&&state.slots[slot]>0?{kind:'slot',level:slot}:state.pact?.level===slot&&state.pact.uses>0?{kind:'pact',level:slot}:null;
  const ordinary=state.slots.findIndex((n,i)=>i>=spec.level&&n>0),pact=state.pact?.uses>0&&state.pact.level>=spec.level?state.pact.level:null;
  return ordinary>=0&&(pact==null||ordinary<pact)?{kind:'slot',level:ordinary}:pact!=null?{kind:'pact',level:pact}:null;
}
export function effectiveSpellRange2024(actor,entry){const spec=spell2024(entry.id);return spec.range+(entry.classId==='druid'&&spec.level===0&&spec.range>=10&&actor.progression.levels.druid>=15&&actor.classOptions.druid.fury==='potent-spellcasting'?300:0);}
export function canCast2024(actor,entry,target,context,options={}){
  const spec=spell2024(entry.id),activation=options.activation||spec.activation,subtle=options.metamagic?.includes('subtle-spell');
  if(!actor.hp||incapacitated(actor)||actor.rage||actor.form&&(actor.progression.levels.druid<18||spec.materialCost||spec.consumed))return false;
  const range=spec.kind==='smite'&&options.trigger?.attack&&!options.trigger.attack.ranged?Infinity:effectiveSpellRange2024(actor,entry);
  if(!samePlane(actor,target)||target!==actor&&distance(actor,target)>range||spec.sight&&!canSee(actor,target,context))return false;
  if(spec.seeOrHear&&!canSee(actor,target,context)&&has(actor,'deafened'))return false;
  if(!subtle&&has(actor,'silenced')&&spec.components.includes('vocal'))return false;
  if(!['action','bonus','reaction'].includes(activation))return false;
  if(!options.noMaterial&&spec.materialCost&&!(actor.materialComponents?.[entry.id]>0))return false;
  if(!options.noMaterial&&!subtle&&spec.components.includes('material')&&!spec.materialCost&&!actor.castingEquipment?.[entry.classId])return false;
  if(!subtle&&(spec.components.includes('somatic')||spec.components.includes('material'))&&!actor.form){
    const main=actor.weapon!=='unarmed'&&!actor.weaponStowed,other=!!actor.offhand||actor.shield,free=actor.twoHanded&&!other||2-Number(main)-Number(other)>0||actor.focusOnShield&&spec.components.includes('material');
    if(!free&&(context.activeSlot!==actor.slot||actor.objectInteraction<1))return false;
  }
  if(activation==='action'&&!canUseAction(actor,context)||activation==='bonus'&&!canUseBonus(actor,context)||activation==='reaction'&&!canReact(actor))return false;
  return true;
}
const canCast=canCast2024;
function pay(actor,payment,context){
  if(payment.kind==='slot'){actor.spellcasting.slots[payment.level]--;actor.slotSpentTurn=context.turnId;}
  else if(payment.kind==='pact'){actor.spellcasting.pact.uses--;actor.slotSpentTurn=context.turnId;}
  else if(payment.kind==='arcanum')actor.spellcasting.arcanum[payment.level]--;
  else if(payment.kind==='natural-recovery-spell')actor.resources[payment.kind]--;
  else if(payment.kind.startsWith('signature:'))actor.resources[payment.kind]--;
}
const sum=rolls=>rolls.reduce((n,r)=>n+r.value,0);
function spellRoll(actor,entry,spec,slot,context,critical=false){
  const count=spellDice2024(spec,slot,actor.level),rolls=rollDamage(context.dice,count,spec.sides,{critical}),part={type:spec.type};
  if(spec.kind==='heal'&&actor.classes.some(c=>c.id==='cleric'&&c.subclass==='life'&&c.level>=17))for(const r of rolls)r.value=r.sides;
  if(spec.id==='blight'&&context.maximizeBlight)for(const r of rolls)r.value=r.sides;
  actor.capabilities.alterSpellDice?.({actor,entry,spec,slot,rolls,...context});
  const bonus=(spec.bonus||0)+(spec.scaleBonus||0)*(slot-spec.level)+(spec.abilityBonus?spellModifier2024(actor,entry.classId):0)+(actor.capabilities.spellDamageBonus?.({actor,entry,spec,part,castId:actor.spellcasting.castCount,...context})||0);
  context.emit({type:spec.kind==='heal'?'spell-healing-dice':'spell-damage-dice',actor:actor.slot,spell:spec.id,classId:entry.classId,rolls:rolls.map(r=>r.value),sides:spec.sides,bonus,critical});
  return {raw:Math.max(0,sum(rolls)+bonus),type:spec.type};
}
function effect(actor,entry,spec,slot,properties={}){
  return {id:spec.id,spell:spec.id,spellLevel:slot,source:actor.slot,dc:spellDc2024(actor,entry.classId),untilSourceStart:actor.slot,expires:actor.turns+(spec.rounds||10),...(spec.concentration?{concentrationKey:actor.concentration.key}:{}),...properties};
}
function rider(actor,target,entry,spec,slot,context){
  const add=p=>addEffect(target,effect(actor,entry,spec,slot,p),context);
  if(spec.rider==='slow')add({speedPenalty:10,expires:actor.turns+1});
  if(spec.rider==='no-healing')add({condition:'no-healing',untilSourceStart:undefined,untilSourceEnd:actor.slot,expires:actor.turns+1});
  if(spec.rider==='no-opportunity')add({noOpportunity:true,untilSourceStart:target.slot,expires:target.turns+1});
  if(spec.rider==='mockery')add({id:'mockery',untilSourceStart:undefined,untilSourceEnd:target.slot,expires:target.turns+1});
  if(spec.rider==='highlight')add({highlight:true,untilSourceStart:undefined,untilSourceEnd:actor.slot,expires:actor.turns+1});
  if(spec.rider==='guiding-bolt')add({id:'guiding-bolt',untilSourceStart:undefined,untilSourceEnd:actor.slot,expires:actor.turns+1});
  if(spec.rider==='blind')add({condition:'blinded',repeat:'con'});
  if(spec.rider==='push')moveActor(target,target.position+Math.sign(target.position-actor.position||1)*10,context,{forced:true});
}
function resolve(actor,entry,target,spec,payment,context,options){
  const level=payment.level;
  if(['familiar','steed','dragon'].includes(spec.kind)){
    summonCompanion2024(actor,spec.kind,context,{slot:level,classId:entry.classId,element:options.element||actor.classOptions.sorcerer?.element||'fire',concentrationKey:spec.concentration&&!options.nonConcentration?actor.concentration?.key:null,nonConcentration:!!options.nonConcentration});return {};
  }
  if(spec.kind==='counterspell')return {counterSuccess:!save(target,'con',spellDc2024(actor,entry.classId),context,{reason:'counterspell',source:actor,spell:true})};
  if(spec.kind==='teleport'){const direction=Math.sign(actor.position-target.position||-1);moveActor(actor,actor.position+direction*spec.range,context,{teleport:true,forced:true});return {};}
  if(spec.kind==='buff'){if(spec.id==='mage-armor'&&target.armor!=='none')fail('Mage Armor exige ausência de armadura.');addEffect(target,effect(actor,entry,spec,level,spec.effect),context);return {};}
  if(spec.kind==='mark'){addEffect(target,effect(actor,entry,spec,level,{mark2024:spec.id,markClass:entry.classId,...spec.id==='hex'?{checkDisadvantageAbility:target.abilities.str>=target.abilities.dex?'str':'dex'}:{},expires:actor.turns+(level>=5?14400:level>=3?4800:spec.id==='hex'&&level===2?2400:600)}),context);return {};}
  if(spec.kind==='control'){
    if(spec.humanoid&&(target.creatureType||'humanoid')!=='humanoid')return {};
    if(!save(target,spec.save,spellDc2024(actor,entry.classId),context,{reason:spec.id,condition:spec.condition,source:actor,spell:true,disadvantage:context.metamagic?.includes('heightened-spell')}))addEffect(target,effect(actor,entry,spec,level,{condition:spec.condition,...spec.effect,repeat:spec.repeat,repeatDisadvantage:context.metamagic?.includes('heightened-spell')}),context);return {};
  }
  if(spec.kind==='dispel'){
    const unique=[...new Map(target.effects.filter(e=>e.spell).map(e=>[`${e.source}:${e.spell}`,e])).values()];
    for(const e of unique)if((e.spellLevel<=level||abilityCheck(actor,spellAbility2024(actor,entry.classId),10+e.spellLevel,context)>=10+e.spellLevel))removeEffects(target,x=>x.spell===e.spell&&x.source===e.source,context);return {};
  }
  if(spec.kind==='heal'){
    let amount=spec.fullHeal?target.maxHp:spellRoll(actor,entry,spec,level,context).raw;
    const life=actor.classes.find(c=>c.id==='cleric'&&c.subclass==='life'&&c.level>=3);
    if(life&&['slot','pact'].includes(payment.kind))amount+=2+level;
    const healed=heal(target,amount,spec.id,context.emit);
    for(const steed of (target.combatRoster||[]).filter(a=>a.companionKind==='steed'&&a.companionOwner===target.slot&&a.hp>0&&distance(a,target)<=5))heal(steed,healed,'life-bond',context.emit);
    if(life?.level>=6&&target!==actor&&['slot','pact'].includes(payment.kind))heal(actor,2+level,'blessed-healer',context.emit);
    if(spec.id==='heal'||spec.fullHeal){const ended=spec.fullHeal?['charmed','frightened','paralyzed','poisoned','stunned']:['blinded','deafened','poisoned'];target.conditions=target.conditions.filter(c=>!ended.includes(c));removeEffects(target,e=>ended.includes(e.condition),context);if(spec.fullHeal&&has(target,'prone')&&canReact(target)){target.reaction--;target.conditions=target.conditions.filter(c=>c!=='prone');removeEffects(target,e=>e.condition==='prone',context);}}return {healed};
  }
  if(spec.kind==='kill'&&target.hp<=100){
    if(target.effects.some(e=>e.deathWard)){removeEffects(target,e=>e.deathWard,context);context.emit({type:'death-ward',actor:target.slot,reason:'instant-death',remainingHp:target.hp});return {};}
    const wasAlive=target.hp>0;target.hp=0;endConcentration(target,context,'instant-death');context.emit({type:'instant-death',actor:actor.slot,target:target.slot,spell:spec.id});
    if(wasAlive)actor.capabilities.onKnockoutTarget?.({actor,target,...context});return {};
  }
  if(spec.kind==='kill'){damageGroup(target,[{raw:sum(rollDamage(context.dice,12,12)),type:'psychic'}],context,{source:actor.slot,magical:true});return {};}
  if(spec.kind==='missile'){
    if(!reactionShield2024({actor:target,attacker:actor,magicMissile:true,...context})&&!target.effects.some(e=>e.id==='shield')){
      const roll=context.dice.roll(4),raw=(roll+1)*(level+2);context.emit({type:'magic-missile',actor:actor.slot,target:target.slot,roll,darts:level+2});damageGroup(target,[{raw,type:'force'}],context,{source:actor.slot,magical:true});
    }return {};
  }
  if(spec.kind==='smite'){
    const trigger=options.trigger;if(!trigger?.attack||trigger.attack.ranged)fail('Divine Smite exige acerto corpo a corpo.');
    const rolls=rollDamage(context.dice,level+1+Number(['fiend','undead'].includes(target.creatureType)),8,{critical:trigger.critical});context.emit({type:'divine-smite',actor:actor.slot,target:target.slot,slot:level,rolls:rolls.map(r=>r.value)});damageGroup(target,[{raw:sum(rolls),type:'radiant'}],context,{source:actor.slot,magical:true});return {};
  }
  if(spec.kind==='attack'){
    let damage=0;
    const beams=spec.beams?1+Number(actor.level>=5)+Number(actor.level>=11)+Number(actor.level>=17):spec.rays?level+1:1;
    for(let n=0;n<beams&&target.hp&&actor.hp;n++){
      if(wardAttack(target,actor,context))continue;
      const roll=attackRoll(actor,target,context,{bonus:actor.progression.proficiency+spellModifier2024(actor,entry.classId),ranged:spec.ranged!==false,normalRange:spec.range,weapon:false,extraAdvantage:entry.classId==='sorcerer'&&actor.effects.some(e=>e.id==='innate-sorcery'),attack:{spell:true,classId:entry.classId,ranged:spec.ranged!==false}});
      context.emit({type:'spell-attack',actor:actor.slot,target:target.slot,spell:entry.id,classId:entry.classId,beam:n,...roll});
      if(roll.hit){const packets=[spellRoll(actor,entry,spec,level,context,roll.critical),...markPackets2024({actor,target,critical:roll.critical,...context})];damage+=damageGroup(target,packets,context,{source:actor.slot,magical:true,attack:true,ranged:spec.ranged!==false}).total;rider(actor,target,entry,spec,level,context);actor.capabilities.afterSuccessfulAttack?.({actor,target,spec,entry,critical:roll.critical,...context});}
      else if(spec.level===0&&entry.classId==='wizard'&&actor.classes.some(c=>c.id==='wizard'&&c.subclass==='evocation'&&c.level>=3))damage+=damageGroup(target,[spellRoll(actor,entry,spec,level,context)],context,{source:actor.slot,magical:true,saved:true,saveHalf:true}).total;
      target.capabilities.afterAttack?.({actor:target,attacker:actor,attack:{spell:true,ranged:spec.ranged!==false},hit:roll.hit,...context});
    }return {damage};
  }
  if(spec.kind==='save'){
    if(spec.id==='blight'&&['undead','construct'].includes(target.creatureType))return {damage:0};
    const targets=spellTargets2024(actor,target,spec,level,context);
    const saves=targets.map(recipient=>({recipient,saved:spec.id==='blight'&&recipient.creatureType==='plant'?false:save(recipient,spec.save,spellDc2024(actor,entry.classId),context,{reason:spec.id,source:actor,spell:true,disadvantage:context.metamagic?.includes('heightened-spell')})}));
    const potent=spec.level===0&&entry.classId==='wizard'&&actor.classes.some(c=>c.id==='wizard'&&c.subclass==='evocation'&&c.level>=3);
    const packets=saves.some(s=>!s.saved||spec.half||potent)?[spellRoll(actor,entry,spec,level,{...context,maximizeBlight:spec.id==='blight'&&target.creatureType==='plant'})]:[];if(packets.length&&spec.secondary)packets.push({raw:sum(rollDamage(context.dice,spec.secondary.count,spec.secondary.sides)),type:spec.secondary.type});
    let damage=0;
    for(const {recipient,saved}of saves){
      if(!saved||spec.half||potent)damage+=damageGroup(recipient,packets.map(p=>({...p})),context,{source:actor.slot,magical:true,saveAbility:spec.save,saveHalf:spec.half||potent,saved}).total;
      if(!saved)rider(actor,recipient,entry,spec,level,context);
    }return {damage};
  }
  throw Error(`Missing 2024 spell resolver: ${spec.id}`);
}
// Arena uses a vertical plane. Sphere points are chosen on the far side of
// the principal target; every creature inside is resolved, including allies.
export function spellTargets2024(actor,target,spec,level,c){
  if(spec.id==='chain-lightning')return [target,...c.actors.filter(a=>a!==target&&a.team!==actor.team&&a.hp>0&&samePlane(actor,a)&&distance(a,target)<=30).slice(0,3+Math.max(0,level-6))];
  if(!spec.area)return [target];
  const [shape,size]=spec.area,dx=target.position-actor.position,dy=(target.elevation||0)-(actor.elevation||0),dist=Math.hypot(dx,dy)||1,direction=Math.sign(dx||1);
  if(shape==='cube'&&spec.id==='fire-storm'){const centre={position:target.position+direction*5,elevation:target.elevation||0};return c.actors.filter(a=>a.hp>0&&samePlane(actor,a)&&Math.abs(a.position-centre.position)<=5&&(a.elevation||0)>=centre.elevation&&(a.elevation||0)<=centre.elevation+10);}
  if(shape==='sphere'){
    const reach=spec.range,desired={position:target.position+direction*size,elevation:target.elevation||0},gap=distance(actor,desired);
    if(gap>reach){desired.position=actor.position+(desired.position-actor.position)*reach/gap;desired.elevation=(actor.elevation||0)+(desired.elevation-(actor.elevation||0))*reach/gap;}
    c.emit({type:'spell-area',actor:actor.slot,spell:spec.id,shape,position:desired.position,elevation:desired.elevation,radius:size});
    return c.actors.filter(a=>a.hp>0&&samePlane(actor,a)&&distance(a,desired)<=size+1e-8);
  }
  const contains=a=>{
    const x=a.position-actor.position,z=(a.elevation||0)-(actor.elevation||0),along=(x*dx+z*dy)/dist,lateral=Math.abs(x*dy-z*dx)/dist;
    return along>0&&along<=size+1e-8&&(shape==='cone'?lateral<=along/2:shape==='line'?lateral<=2.5:lateral<=size/2);
  };
  return c.actors.filter(a=>a.hp>0&&samePlane(actor,a)&&contains(a));
}
export function cast2024(actor,entry,target,context,options={}){
  context=combatContext2024(context);
  const spec=spell2024(entry.id),known=actor.spells.some(e=>e.id===entry.id&&e.classId===entry.classId);
  if(!known&&!options.feature)fail('Magia não consta da preparação oficial.');
  if(spec.kind==='counterspell'&&!options.trigger?.spell||spec.id==='shield'&&!options.trigger?.attack&&!options.trigger?.missile||spec.id==='hellish-rebuke'&&!options.trigger?.damage||spec.kind==='smite'&&!options.trigger?.attack)fail('Gatilho de conjuração ausente.');
  const selected=options.metamagic||[];
  if(!Array.isArray(selected)||new Set(selected).size!==selected.length||selected.some(id=>!actor.classOptions?.sorcerer?.metamagic?.includes(id)))fail('Metamagia sem escolha oficial validada.');
  if(selected.length>(actor.progression.levels.sorcerer>=7&&actor.effects.some(e=>e.id==='innate-sorcery')?2:1)||selected.some(id=>!['quickened-spell','subtle-spell','heightened-spell'].includes(id)))fail('Combinação de metamagia sem execução validada.');
  if(selected.includes('quickened-spell')&&spec.activation!=='action')fail('Quickened exige magia de uma ação.');
  if(selected.includes('quickened-spell')&&actor.levelSpellCastTurn===context.turnId||spec.level>0&&actor.quickenedTurn===context.turnId)fail('Quickened impede outra magia de nível 1+ neste turno.');
  let metaCost=selected.reduce((n,id)=>n+(['quickened-spell','heightened-spell'].includes(id)?2:1),0);
  const apotheosis=actor.progression.levels.sorcerer>=20&&actor.effects.some(e=>e.id==='innate-sorcery')&&actor.apotheosisTurn!==context.turnId&&selected.length;
  if(apotheosis)metaCost-=['quickened-spell','heightened-spell'].includes(selected[0])?2:1;
  if((actor.resources['sorcery-points']||0)<metaCost)fail('Pontos de feitiçaria indisponíveis.');
  const payment=payment2024(actor,entry,context,options),activation=options.activation|| (selected.includes('quickened-spell')?'bonus':spec.activation);
  if(!payment||!canCast(actor,entry,target,context,{...options,activation}))fail('Magia, componentes, alvo, ação ou espaço indisponíveis.');
  if(['attack','save','control','mark','kill','smite'].includes(spec.kind)&&!canHarm(actor,target))fail('Charmed impede este alvo.');
  const components=selected.includes('subtle-spell')?spec.materialCost&&!options.noMaterial?['material']:[]:options.noMaterial?spec.components.filter(k=>k!=='material'):spec.components;
  if(!actor.form)prepareSpellHands(actor,{components,materials:{cost:spec.materialCost||0,consumed:!!spec.consumed}},context);
  if(metaCost)spendMeta(actor,metaCost);
  if(apotheosis)actor.apotheosisTurn=context.turnId;
  spendBudget(actor,activation,context);actor.spellcasting.castCount++;
  if(spec.level>0)actor.levelSpellCastTurn=context.turnId;if(selected.includes('quickened-spell'))actor.quickenedTurn=context.turnId;
  context.emit({type:'spell-cast',actor:actor.slot,target:target.slot,spell:entry.id,classId:entry.classId,level:payment.level,payment:payment.kind,activation,dc:spellDc2024(actor,entry.classId)});
  // A countered 2024 slot spell wastes its action, but retains its slot. Reserve
  // the turn's expenditure before reactions, so counterspell cannot bypass it.
  const previousSpent=actor.slotSpentTurn;if(['slot','pact'].includes(payment.kind))actor.slotSpentTurn=context.turnId;
  const enemy=context.actors.find(a=>a!==actor&&(a.team==null||a.team!==actor.team)&&a.hp>0),counter=enemy?.spells?.find(e=>e.id==='counterspell');
  if(!options.noCounter&&!selected.includes('subtle-spell')&&counter&&canReact(enemy)&&distance(actor,enemy)<=60&&canSee(enemy,actor,context)&&payment2024(enemy,counter,context)&&canCast(enemy,counter,actor,context)){
    const result=cast2024(enemy,counter,actor,context,{trigger:{spell:entry.id},noCounter:options.depth>=6,depth:(options.depth||0)+1});
    if(!result.countered&&result.counterSuccess){actor.slotSpentTurn=previousSpent;return {cast:true,countered:true};}
  }
  pay(actor,payment,context);
  if(spec.materialCost&&spec.consumed&&!options.noMaterial)actor.materialComponents[entry.id]--;
  if(spec.concentration&&!options.nonConcentration){endConcentration(actor,context,'new-spell');actor.concentration={id:entry.id,key:`${actor.slot}:${actor.spellcasting.castCount}`,classId:entry.classId};}
  const result=resolve(actor,entry,target,spec,payment,{...context,payment,metamagic:selected,castId:actor.spellcasting.castCount},options);
  if(['attack','save','control','mark','kill','smite'].includes(spec.kind))endInvisibility(actor,context);
  actor.capabilities.afterCast?.({actor,target,entry,spec,payment,result,...context});return {cast:true,...result};
}
function spendMeta(actor,cost){actor.resources['sorcery-points']-=cost;}
export function reactionShield2024({actor,attacker,total=0,critical=false,magicMissile=false,...context}){
  if(!actor.spellcasting||!canReact(actor)||!magicMissile&&(critical||total>=actor.sourceAc+5))return false;
  const entry=actor.spells.find(e=>e.id==='shield');if(!entry||!payment2024(actor,entry,context)||!canCast(actor,entry,actor,context))return false;
  return !cast2024(actor,entry,actor,context,{trigger:{attack:!magicMissile,missile:magicMissile}}).countered;
}
export function markPackets2024({actor,target,critical,...context}){
  return target.effects.filter(e=>e.mark2024&&e.source===actor.slot).map(e=>{
    const sides=e.mark2024==='hunters-mark'&&actor.progression.levels.ranger>=20?10:6,rolls=rollDamage(context.dice,1,sides,{critical});context.emit({type:'mark-damage',actor:actor.slot,target:target.slot,spell:e.mark2024,rolls:rolls.map(r=>r.value)});return {raw:sum(rolls),type:e.mark2024==='hex'?'necrotic':'force'};
  });
}
export function plannedSpell2024(actor,target,context,activation='action',{quickened=false}={}){
  if(quickened&&actor.levelSpellCastTurn===context.turnId)return null;
  return actor.spells.flatMap(entry=>{
    const spec=spell2024(entry.id),self=spec.kind==='heal'||spec.kind==='buff',recipient=self?actor:target;
    if(spec.activation!==(quickened?'action':activation)||!payment2024(actor,entry,context)||!canCast(actor,entry,recipient,context,{activation})||actor.concentration?.id===entry.id||self&&actor.effects.some(e=>e.id===entry.id))return [];
    if(spec.id==='mage-armor'&&actor.armor!=='none'||spec.kind==='heal'&&(actor.arenaHealingRemaining===0||actor.hp/actor.maxHp>({aggressive:.25,balanced:.55,defensive:.8}[actor.strategy]))||!self&&!canHarm(actor,target))return [];
    const score=spec.kind==='heal'?100:spec.kind==='mark'?40:spec.kind==='control'?25:spec.kind==='buff'?actor.strategy==='defensive'?35:5:spec.kind==='kill'?200:(spec.count||0)*(spec.sides+1)/2+(spec.bonus||0);
    if(!['attack','save','heal','buff','control','mark','kill'].includes(spec.kind))return [];
    return [{entry,target:recipient,score:actor.capabilities.spellScore?.(actor,entry,spec,payment2024(actor,entry,context),score)??score}];
  }).sort((a,b)=>b.score-a.score||a.entry.id.localeCompare(b.entry.id))[0];
}
export function castingAction2024({actor,target,...context}){const plan=plannedSpell2024(actor,target,context);if(!plan||actor.capabilities.preferWeaponAction?.(actor,target,plan,context))return false;cast2024(actor,plan.entry,plan.target,context);return true;}
export function castingBonus2024({actor,target,...context}){const plan=plannedSpell2024(actor,target,context,'bonus');if(!plan)return false;cast2024(actor,plan.entry,plan.target,context);return true;}
export function castingRange2024(actor,target,context){const ranges=actor.spells.filter(e=>['attack','save','control','kill'].includes(spell2024(e.id).kind)&&payment2024(actor,e,context)).map(e=>effectiveSpellRange2024(actor,e));return ranges.length?Math.max(...ranges):undefined;}
