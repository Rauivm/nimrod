import {arenaError} from '../../catalog.js';
import {modifier,proficiency} from '../rules.js';
import {has,incapacitated,weaponAttack,save,distance,moveActor,checkFall,canHarm,cleanupGrapples} from '../combat.js';
import {addEffect,removeEffects} from '../effects.js';
import {casterAction,casterRange} from '../spellAi.js';
import {spellDc} from '../spellState.js';
import {WILD_SHAPES,legalWildShapes} from '../wildShapes.js';
import {canUseAction,canUseBonus,spendBudget} from '../actions.js';
export function revertWildShape(actor,context,{automatic=false,overflow=0}={}){
  if(!actor.form||!automatic&&!canUseBonus(actor,context))return false;
  if(!automatic)spendBudget(actor,'bonus',context);
  const original=actor.originalBody,id=actor.form.id;actor.form=null;actor.originalBody=null;
  Object.assign(actor,{abilities:original.abilities,maxHp:original.maxHp,hp:Math.max(0,original.hp-overflow),speed:original.speed,creatureType:original.creatureType,size:original.size});
  cleanupGrapples(context);context.emit({type:'wild-shape-ended',actor:actor.slot,form:id,automatic,overflow,remainingHp:actor.hp});
  if(!automatic)checkFall(actor,context);return true;
}
export function wildShape(actor,id,context){
  const form=WILD_SHAPES[id];
  if(actor.form||!canUseAction(actor,context)||incapacitated(actor)||!form||!actor.choices.wildShapeForms?.includes(id)||!legalWildShapes(actor.level).includes(id)||actor.resources['wild-shape']!==null&&actor.resources['wild-shape']<1)return false;
  spendBudget(actor,'action',context);if(actor.resources['wild-shape']!==null)actor.resources['wild-shape']--;
  actor.originalBody={abilities:structuredClone(actor.abilities),maxHp:actor.maxHp,hp:actor.hp,speed:actor.speed,creatureType:actor.creatureType||'humanoid',size:actor.size||'med'};
  actor.form={...structuredClone(form),expires:actor.turns+Math.floor(actor.level/2)*600};
  actor.abilities={...actor.abilities,...Object.fromEntries(['str','dex','con'].map(k=>[k,form.abilities[k]]))};actor.maxHp=form.maxHp;actor.hp=form.maxHp;actor.speed=form.movement.walk;actor.creatureType='beast';actor.size=form.size;
  context.emit({type:'wild-shape',actor:actor.slot,form:id,remainingHp:actor.hp,originalHp:actor.originalBody.hp,usesLeft:actor.resources['wild-shape'],expires:actor.form.expires});return true;
}
export function wildShapeAttack(actor,target,context){
  if(!actor.form||!canUseAction(actor,context)||incapacitated(actor)||!canHarm(actor,target)||distance(actor,target)>5)return false;
  spendBudget(actor,'action',context);
  for(const attack of actor.form.attacks){
    if(!actor.hp||!target.hp||!actor.form)break;
    weaponAttack(actor,target,context,{weaponId:`wild-shape:${attack.id}`,spec:[attack.number,attack.sides,attack.type,[],null,null,null,0],attackBonusOverride:attack.toHit,damageModifierOverride:attack.bonus,tag:'wild-shape'});
  }
  return true;
}
export function druid(p){
  const level=p.level;
  return {attacks:1,critical:20,initiative:0,resources:{'wild-shape':level===20?null:level>=2?2:0,'natural-recovery':level>=2?1:0},
    initial:{form:null,originalBody:null},diseaseImmune:level>=10,ignoreNaturalDifficultTerrain:level>=6,
    armorClass:a=>a.form?.ac??null,flySpeed:a=>a.form?.movement.fly||0,
    conditionSuppressed:(_a,id)=>level>=10&&id==='poisoned',
    conditionImmune:(_a,id,source)=>level>=10&&['charmed','frightened'].includes(id)&&['elemental','fey'].includes(source?.creatureType),
    damageImmunity:(_a,type)=>level>=10&&type==='poison',
    canCastSpell:(actor,spec)=>!actor.form||level>=18&&(!spec.components.includes('material')||level===20&&!spec.materials.cost&&!spec.materials.consumed),
    spellHandsFree:(actor,spec)=>!!actor.form&&level>=18&&!spec.components.includes('material'),
    castingOptions:({actor,spec})=>{
      if(actor.form&&(level<18||spec.components.includes('material')&&(level<20||spec.materials.cost>0||spec.materials.consumed)))throw arenaError('A forma de fera não consegue fornecer os componentes desta magia.');
      return level===20?{spec:{components:spec.components.filter(c=>!['vocal','somatic'].includes(c)&&(c!=='material'||spec.materials.cost>0||spec.materials.consumed))}}:{};
    },
    turnStart:[({actor,...context})=>{if(actor.form?.expires<=actor.turns)revertWildShape(actor,context,{automatic:true});}],
    preventKnockout:({actor,rawLoss,previousHp,...context})=>{if(actor.form)revertWildShape(actor,context,{automatic:true,overflow:Math.max(0,rawLoss-previousHp)});},
    onInstantDeath:({actor,...context})=>{if(actor.form)revertWildShape(actor,context,{automatic:true,overflow:actor.originalBody.hp});},
    onHit:({actor,target,weapon,...context})=>{
      const attack=actor.form?.attacks.find(a=>weapon===`wild-shape:${a.id}`);if(!attack?.rider)return;
      if(attack.rider.condition&&!save(target,attack.rider.save,attack.rider.dc,context,{reason:'wolf-bite',source:actor}))addEffect(target,{id:'wolf-bite-prone',condition:'prone',source:actor.slot},context);
      if(attack.rider.grappleDc&&!target.effects.some(e=>e.grappleKey===actor.slot))for(const condition of ['grappled','restrained'])addEffect(target,{id:'crocodile-grapple',condition,source:actor.slot,grappleKey:actor.slot,escapeDc:attack.rider.grappleDc,reach:5,requiresForm:'crocodile'},context);
    },
    attackWard:({actor,attacker,...context})=>{
      if(level<14||!['beast','plant'].includes(attacker.creatureType)||attacker.effects.some(e=>e.id==='natures-sanctuary-immunity'&&e.source===actor.slot))return false;
      const success=save(attacker,'wis',spellDc(actor),context,{reason:'natures-sanctuary',source:actor});
      if(success)addEffect(attacker,{id:'natures-sanctuary-immunity',source:actor.slot,untilSourceStart:actor.slot,expires:actor.turns+14400},context);
      context.emit({type:'natures-sanctuary',actor:actor.slot,target:attacker.slot,blocked:!success});return !success;
    },
    checkBonus:(actor,ability,factor,{skill})=>actor.form?.skills[skill]?Math.max(0,actor.form.skills[skill].bonus-modifier(actor.abilities[ability])-Math.floor(proficiency(level)*factor)):0,
    checkAdvantage:(actor,_ability,skill,sense)=>skill==='prc'&&(actor.form?.features.includes('keen-hearing-and-smell')&&['hearing','smell'].includes(sense)||actor.form?.features.includes('keen-smell')&&sense==='smell'||actor.form?.features.includes('keen-sight')&&sense==='sight'),
    beforeAction:({actor,target,...context})=>{
      if(actor.form&&actor.hp<actor.maxHp/3&&(actor.resources['wild-shape']===null||actor.resources['wild-shape']>0)&&canUseBonus(actor,context))revertWildShape(actor,context);
      if(actor.form?.movement.fly&&!actor.flying)moveActor(actor,actor.position,context,{elevation:(target.elevation||0)>0?Math.max(5,target.elevation-5):20});
    },
    preferredRange:(actor,target,context)=>actor.form&&level<18?5:casterRange(actor,target,context),
    action:({actor,target,...context})=>{
      if(actor.form){if(level>=18&&casterAction({actor,target,...context}))return true;return wildShapeAttack(actor,target,context);}
      const available=actor.choices.wildShapeForms||[],canShape=available.length&&(actor.resources['wild-shape']===null||actor.resources['wild-shape']>0);
      if(canShape&&(actor.strategy==='aggressive'&&actor.turns<=1||actor.hp<actor.maxHp/2)){
        const forms=available.map(id=>WILD_SHAPES[id]).sort((a,b)=>Number(!!b.movement.fly&&!!target.elevation)-Number(!!a.movement.fly&&!!target.elevation)||b.maxHp-a.maxHp);
        if(wildShape(actor,forms[0].id,context))return true;
      }
      return casterAction({actor,target,...context});
    },
  };
}
