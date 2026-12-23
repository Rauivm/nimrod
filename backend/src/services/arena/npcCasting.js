import {spellCatalog} from './v2/spellCatalog.js';
import {castingLimits} from './v2/castingValidation.js';
import {alwaysPrepared,expandedList} from './v2/expandedSpells.js';
import {CLASS_RULES} from './v2/rules.js';
import {invocationSpells,invocationCount} from './v2/invocations.js';
import {legalWildShapes} from './v2/wildShapes.js';

export function npcCasting(classId,level,abilities,loadout={}){
  const choices={};
  if(classId==='wizard'&&level>=18)choices.spellMastery=['shield','misty-step'];
  if(classId==='wizard'&&level>=20)choices.signatureSpells=['fireball','counterspell'];
  if(classId==='ranger'){
    choices.favoredEnemies=['humanoid:human','humanoid:orc',...(level>=6?['beast']:[]),...(level>=14?['fiend']:[])];
    if(level>=3)choices.hunterPrey='colossus-slayer';
    if(level>=7)choices.defensiveTactics='multiattack-defense';
    if(level>=11)choices.multiattack='volley';
    if(level>=15)choices.superiorDefense='evasion';
  }
  if(classId==='bard')choices.magicalSecrets=Object.fromEntries([[6,['shield','counterspell']],[10,['fireball','hold-monster']],[14,['finger-of-death','heal']],[18,['meteor-swarm','power-word-stun']]].filter(([at])=>level>=at));
  if(classId==='sorcerer'){choices.dragonAncestry='red';choices.metamagic=[...(level>=3?['quickened-spell','empowered-spell']:[]),...(level>=10?['heightened-spell']:[]),...(level>=17?['subtle-spell']:[])];}
  if(classId==='warlock'){
    const blade=loadout.pact==='blade';
    if(level>=3){choices.pact=blade?'blade':'tome';if(blade)choices.pactWeapon=loadout.weapon;else choices.tomeCantrips=['guidance','shocking-grasp','sacred-flame'];}
    choices.invocations=(blade?['fiendish-vigor','devils-sight','thirsting-blade','armor-of-shadows','agonizing-blast','lifedrinker','repelling-blast','eldritch-spear']:['agonizing-blast','repelling-blast','devils-sight','armor-of-shadows','fiendish-vigor','eldritch-spear','beguiling-influence','eyes-of-the-rune-keeper']).slice(0,invocationCount(level));
    choices.arcanum=Object.fromEntries([[11,6,'circle-of-death'],[13,7,'finger-of-death'],[15,8,'power-word-stun'],[17,9,'power-word-kill']].filter(([at])=>level>=at).map(([,power,id])=>[power,id]));
    if(level>=10)choices.fiendishResistance='fire';
  }
  if(classId==='druid'){if(level>=2)choices.land='arctic';choices.wildShapeForms=legalWildShapes(level);choices.woodenShield=true;}
  const profile={class:classId,level,abilities,choices,subclass:level>=CLASS_RULES[classId].subclassAt?CLASS_RULES[classId].subclasses[0]:null};
  const secrets=Object.values(choices.magicalSecrets||{}).flat(),lore=choices.magicalSecrets?.[6]||[],invoked=invocationSpells(choices),arcana=Object.values(choices.arcanum||{}),tome=choices.tomeCantrips||[];
  const always=alwaysPrepared(profile),expanded=expandedList(profile),limits=castingLimits(profile),list=spellCatalog().filter(s=>(s.classes.includes(classId)||[...always,...expanded,...secrets,...invoked,...tome].includes(s.id))&&s.level<=limits.maximum||arcana.includes(s.id));
  const order=['fire-bolt','ray-of-frost','shocking-grasp','acid-splash','chill-touch','sacred-flame','produce-flame','poison-spray','vicious-mockery','eldritch-blast','guidance','resistance','true-strike'];
  const rank=id=>classId==='warlock'&&id==='eldritch-blast'?-1:order.includes(id)?order.indexOf(id):100;
  const cantrips=list.filter(s=>s.level===0&&!tome.includes(s.id)).sort((a,b)=>rank(a.id)-rank(b.id)).slice(0,limits.cantrips).map(s=>s.id);
  const mandatory=[...(classId==='wizard'?['mage-armor']:[]),'shield','counterspell',...(classId==='ranger'?['hunters-mark','cure-wounds']:[]),...(classId==='warlock'?['hellish-rebuke','darkness']:[]),...(choices.spellMastery||[]),...(choices.signatureSpells||[])];
  const rest=list.filter(s=>s.level>0).sort((a,b)=>b.level-a.level||Number(['attack','save','missile'].includes(b.kind))-Number(['attack','save','missile'].includes(a.kind))||a.id.localeCompare(b.id)).map(s=>s.id);
  const leveled=[...always,...secrets,...invoked,...arcana];let prepared=secrets.filter(id=>!lore.includes(id)).length;
  for(const id of [...new Set([...mandatory,...rest])]){
    if(!list.some(s=>s.id===id&&s.level>0))continue;
    if(leveled.includes(id))continue;
    const signature=choices.signatureSpells?.includes(id);if(prepared>=limits.prepared&&!signature)continue;
    leveled.push(id);if(!signature)prepared++;
  }
  return {spells:[...new Set([...cantrips,...tome,...leveled])],choices,hasFocus:true,hasHolySymbol:['cleric','paladin'].includes(classId),materials:arcana.includes('circle-of-death')?{'circle-of-death':1}:{}};
}
