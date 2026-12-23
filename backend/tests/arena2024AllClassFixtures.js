import {profile2024} from './arena2024Fixtures.js';
import {CLASS_SUBCLASSES_2024} from '../src/services/arena/rules2024/classCatalog.js';
import {classProgression2024,hitPoints2024} from '../src/services/arena/rules2024/progression.js';
import {basicArmorClass2024} from '../src/services/arena/rules2024/equipment.js';
export function allClassProfile(id,level=3,overrides={}){
  const classes=overrides.classes||[{id,level,rules:'2024',subclass:level>=3?CLASS_SUBCLASSES_2024[id][0]:null,hitPoints:Object.fromEntries(Array.from({length:level},(_,i)=>[i+1,i?'avg':'max']))}];
  const abilities={str:16,dex:16,con:14,int:16,wis:16,cha:16},progression=classProgression2024(classes,{primaryClassId:classes[0].id,abilities});
  const styles=[...progression.levels.fighter?['dueling']:[],...progression.levels.fighter>=7&&classes.some(c=>c.subclass==='champion')?['defense']:[],...progression.levels.paladin>=2?['archery']:[],...progression.levels.ranger>=2?['two-weapon-fighting']:[]];
  const classOptions={};
  for(const c of classes){if(c.id==='cleric')classOptions.cleric={order:'thaumaturge',...c.level>=7?{strikes:'divine-strike'}:{}};if(c.id==='druid')classOptions.druid={order:'magician',...c.level>=7?{fury:'primal-strike'}:{},land:'arid',forms:[]};if(c.id==='sorcerer')classOptions.sorcerer={...c.level>=6?{element:'fire'}:{},metamagic:c.level>=2?['quickened-spell','empowered-spell']:[]};if(c.id==='warlock')classOptions.warlock={invocations:[],...c.level>=10&&c.subclass==='fiend'?{resistance:'fire'}:{}};if(c.id==='ranger')classOptions.ranger={prey:'colossus-slayer',defense:'multiattack-defense'};}
  const cantrips={bard:'vicious-mockery',cleric:'sacred-flame',druid:'starry-wisp',sorcerer:'fire-bolt',warlock:'eldritch-blast',wizard:'fire-bolt'};
  const spells=classes.flatMap(c=>cantrips[c.id]?[{id:cantrips[c.id],classId:c.id}]:[]);
  const draconic=classes.find(c=>c.id==='sorcerer'&&c.subclass==='draconic'&&c.level>=3);
  const p=profile2024(level,{classes,level:progression.level,primaryClassId:classes[0].id,abilities,styles,classOptions,spells,castingEquipment:Object.fromEntries(classes.filter(c=>progression.spells.abilities[c.id]).map(c=>[c.id,true])),
    armor:'none',acMode:progression.levels.monk?'monk':progression.levels.barbarian?'barbarian':draconic?'draconic':'ordinary',weapon:progression.levels.fighter||progression.levels.barbarian||progression.levels.paladin?'longsword':'dagger',twoHanded:false,masteries:[],
    maxHp:hitPoints2024(classes,2,{flatBonus:draconic?.level||0}),arsenal:['longsword','dagger','unarmed'],weaponQuantities:{longsword:1,dagger:1,unarmed:1},weaponMagic:{longsword:0,dagger:0},...overrides});
  p.sourceAc=overrides.sourceAc??basicArmorClass2024(p);return p;
}
