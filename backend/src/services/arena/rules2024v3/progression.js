import {arenaError} from '../catalog.js';
import {fullCasterSlots} from '../v2/spellProgression.js';

export const RULES_2024='SRD-5.2.1-2024';
export const ENGINE_2024='arena-3.0.0';
export const CLASS_2024=Object.freeze({
  barbarian:{hitDie:12,saves:['str','con'],prerequisite:[['str']],armor:['light','medium','shield'],multiclassArmor:['shield'],weapons:['simple','martial']},
  bard:{hitDie:8,saves:['dex','cha'],prerequisite:[['cha']],armor:['light'],multiclassArmor:['light'],weapons:['simple'],casting:'full',ability:'cha'},
  cleric:{hitDie:8,saves:['wis','cha'],prerequisite:[['wis']],armor:['light','medium','shield'],multiclassArmor:['light','medium','shield'],weapons:['simple'],casting:'full',ability:'wis'},
  druid:{hitDie:8,saves:['int','wis'],prerequisite:[['wis']],armor:['light','shield'],multiclassArmor:['light','shield'],weapons:['simple'],casting:'full',ability:'wis'},
  fighter:{hitDie:10,saves:['str','con'],prerequisite:[['str','dex']],armor:['light','medium','heavy','shield'],multiclassArmor:['light','medium','shield'],weapons:['simple','martial']},
  monk:{hitDie:8,saves:['str','dex'],prerequisite:[['dex'],['wis']],armor:[],multiclassArmor:[],weapons:['simple','martial-light']},
  paladin:{hitDie:10,saves:['wis','cha'],prerequisite:[['str'],['cha']],armor:['light','medium','heavy','shield'],multiclassArmor:['light','medium','shield'],weapons:['simple','martial'],casting:'half',ability:'cha'},
  ranger:{hitDie:10,saves:['str','dex'],prerequisite:[['dex'],['wis']],armor:['light','medium','shield'],multiclassArmor:['light','medium','shield'],weapons:['simple','martial'],casting:'half',ability:'wis'},
  rogue:{hitDie:8,saves:['dex','int'],prerequisite:[['dex']],armor:['light'],multiclassArmor:['light'],weapons:['simple','martial-finesse-or-light']},
  sorcerer:{hitDie:6,saves:['con','cha'],prerequisite:[['cha']],armor:[],multiclassArmor:[],weapons:['simple'],casting:'full',ability:'cha'},
  warlock:{hitDie:8,saves:['wis','cha'],prerequisite:[['cha']],armor:['light'],multiclassArmor:['light'],weapons:['simple'],casting:'pact',ability:'cha'},
  wizard:{hitDie:6,saves:['int','wis'],prerequisite:[['int']],armor:[],multiclassArmor:[],weapons:['simple'],casting:'full',ability:'int'},
});
const fail=message=>{throw arenaError(message);};
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
function validateClasses(classes){
  if(!Array.isArray(classes)||!classes.length)fail('Classe e nível obrigatórios para combate.');
  if(classes.some(c=>!c||!Object.hasOwn(CLASS_2024,c.id)||!integer(c.level,1,20)))fail('Classe ou nível individual inválido.');
  if(new Set(classes.map(c=>c.id)).size!==classes.length)fail('A mesma classe não pode aparecer duas vezes, inclusive em edições diferentes.');
  if(classes.some(c=>c.rules!=='2024'))fail('Combinação de classes de edições diferentes exige um resolver explícito; nenhuma conversão foi aplicada.');
  if(!integer(classes.reduce((n,c)=>n+c.level,0),1,20))fail('A soma dos níveis deve estar entre 1 e 20.');
}

export function multiclassPrerequisiteProblems2024(classes,abilities){
  if(classes.length<2)return [];
  return classes.flatMap(c=>(CLASS_2024[c.id]?.prerequisite||[]).filter(alternatives=>!alternatives.some(a=>integer(abilities?.[a],13,30))).map(alternatives=>({classId:c.id,alternatives,values:alternatives.map(a=>abilities?.[a]),message:`Requisito de multiclasse de ${c.id}: ${alternatives.map(a=>a.toUpperCase()).join(' ou ')} 13.`})));
}
// Preserve each class/edition and require an evidenced first class for saves
// and initial training. Never infer that class from item order or its name.
export function classProgression2024(classes,{primaryClassId=null,abilities=null}={}){
  validateClasses(classes);
  const level=classes.reduce((n,c)=>n+c.level,0);
  if(!integer(level,1,20))fail('A soma dos níveis deve estar entre 1 e 20.');
  const primary=classes.length===1?classes[0]:classes.find(c=>c.id===primaryClassId);
  if(!primary)fail('A primeira classe não está identificada na projeção oficial.');
  if(classes.length>1){
    if(!abilities)fail('Atributos oficiais necessários para verificar os requisitos de multiclasse.');
    const missing=multiclassPrerequisiteProblems2024(classes,abilities);if(missing.length)fail(missing[0].message);
  }
  const levels=Object.fromEntries(classes.map(c=>[c.id,c.level]));
  const attacks=Math.max(1,...classes.map(c=>c.id==='fighter'?(c.level>=20?4:c.level>=11?3:c.level>=5?2:1):['barbarian','monk','paladin','ranger'].includes(c.id)&&c.level>=5?2:1));
  const training=new Set();
  for(const c of classes)for(const type of c===primary?CLASS_2024[c.id].armor:CLASS_2024[c.id].multiclassArmor)training.add(type);
  return {level,classes:structuredClone(classes),levels,primaryClassId:primary.id,proficiency:2+Math.floor((level-1)/4),saves:[...CLASS_2024[primary.id].saves],armorTraining:[...training],attacks,
    sneakAttackDice:levels.rogue?Math.ceil(levels.rogue/2):0,martialArtsDie:levels.monk?(levels.monk>=17?12:levels.monk>=11?10:levels.monk>=5?8:6):null,
    resources:{'second-wind':levels.fighter?(levels.fighter>=10?4:levels.fighter>=4?3:2):0,'action-surge':levels.fighter>=17?2:levels.fighter>=2?1:0,indomitable:levels.fighter>=17?3:levels.fighter>=13?2:levels.fighter>=9?1:0,focus:levels.monk>=2?levels.monk:0,'uncanny-metabolism':levels.monk>=2?1:0,rage:levels.barbarian?(levels.barbarian>=17?6:levels.barbarian>=12?5:levels.barbarian>=6?4:levels.barbarian>=3?3:2):0},
    spells:spellProgression2024(classes)};
}

export function spellProgression2024(classes){
  validateClasses(classes);
  const spellcasters=classes.filter(c=>CLASS_2024[c.id]?.casting&&CLASS_2024[c.id].casting!=='pact'||c.id==='fighter'&&c.subclass==='eldritch-knight'||c.id==='rogue'&&c.subclass==='arcane-trickster');
  let casterLevel=0;
  for(const c of spellcasters){
    const kind=CLASS_2024[c.id].casting;
    casterLevel+=kind==='full'?c.level:kind==='half'?Math.ceil(c.level/2):spellcasters.length===1?Math.ceil(c.level/3):Math.floor(c.level/3);
  }
  const warlock=classes.find(c=>c.id==='warlock');
  return {casterLevel,slots:fullCasterSlots(casterLevel),pact:warlock?{level:Math.min(5,Math.ceil(warlock.level/2)),max:warlock.level>=17?4:warlock.level>=11?3:warlock.level>=2?2:1}:null,
    arcanum:warlock?Object.fromEntries([[6,11],[7,13],[8,15],[9,17]].map(([circle,at])=>[circle,warlock.level>=at?1:0])):{},abilities:Object.fromEntries(classes.filter(c=>CLASS_2024[c.id].ability).map(c=>[c.id,CLASS_2024[c.id].ability]))};
}

export function hitPoints2024(classes,conModifier,{bonusPerLevel=0,flatBonus=0}={}){
  validateClasses(classes);
  if(!Number.isInteger(conModifier)||!Number.isInteger(bonusPerLevel)||!Number.isInteger(flatBonus))fail('Componentes de PV inválidos.');
  let hp=0,total=0;
  for(const c of classes){
    const die=CLASS_2024[c.id]?.hitDie;if(!die||!integer(c.level,1,20))fail('Classe/nível inválido ao verificar PV.');
    if(!c.hitPoints)fail(`Dados de vida escolhidos ausentes: ${c.id}.`);
    for(let n=1;n<=c.level;n++){
      const value=c.hitPoints[n],roll=value==='max'?die:value==='avg'?die/2+1:value;
      if(!integer(roll,1,die))fail(`PV de ${c.id}, nível ${n}: escolha ausente ou fora do dado de vida.`);
      hp+=Math.max(1,roll+conModifier);total++;
    }
  }
  return Math.max(1,hp+bonusPerLevel*total+flatBonus);
}
