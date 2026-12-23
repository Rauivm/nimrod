import {readFileSync} from 'node:fs';
import {arenaError,modifier} from '../catalog.js';
import {sourceItemSignature} from './sourceSignature.js';
const data=JSON.parse(readFileSync(new URL('./data/sourceBlueprints.json',import.meta.url),'utf8'));
const blueprints=new Map();
for(const t of data.templates){const key=`${t.type}:${t.key}:${t.rules}:${t.book||''}`;if(!blueprints.has(key))blueprints.set(key,[]);blueprints.get(key).push(JSON.stringify(t.signature));}
export function validateSourceItem2024(item,allItems){
  if(item.system?.source?.custom)throw arenaError(`Origem customizada exige handler específico: ${item.name}.`);
  const key=`${item.type}:${item.system?.identifier}:${item.system?.source?.rules}:${item.system?.source?.book||''}`,allowed=blueprints.get(key);
  if(!allowed?.includes(JSON.stringify(sourceItemSignature(item,allItems))))throw arenaError(`Estrutura mecânica de ${item.name} não corresponde a uma definição de origem revisada; conferir fórmulas, atividades, progressões e efeitos (${item._id}).`);
}
const neutral=v=>v==null||v===false||v===0||v===''||v==='0';
export function validatePreparedStatistics2024(source,profile){
  const s=source.system,progression=profile.progression;
  const literalSkillProficiencies=[];
  if(s.attributes?.prof!==progression.proficiency)throw arenaError('Proficiência sincronizada diverge do nível total.');
  for(const [id,a]of Object.entries(s.abilities||{})){
    if(!Object.hasOwn(profile.abilities,id))throw arenaError(`Atributo desconhecido: ${id}.`);
    const trained=progression.saves.includes(id)||progression.levels.monk>=14||progression.levels.rogue>=15&&['wis','cha'].includes(id);
    if(a.mod!==modifier(a.value)||a.proficient!==(trained?1:0)||!neutral(a.saveBonus)||!neutral(a.checkBonus)||Object.values(a.bonuses||{}).some(v=>!neutral(v)))throw arenaError(`Modificador/proficiência/bônus de ${id} não corresponde às capacidades validadas.`);
  }
  for(const [category,bonuses]of Object.entries(s.bonuses||{}))if(Object.values(bonuses||{}).some(v=>!neutral(v)))throw arenaError(`Bônus global customizado ainda sem handler: ${category}.`);
  const chosenSkills=new Set();
  for(const item of source.items)for(const advancement of Object.values(item.system?.advancement||{}))if(advancement.type==='Trait')for(const chosen of advancement.value?.chosen||[]){if(chosen.startsWith('skills:'))chosenSkills.add(chosen.slice(7));}
  const skillAbilities={acr:'dex',ani:'wis',arc:'int',ath:'str',dec:'cha',his:'int',ins:'wis',itm:'cha',inv:'int',med:'wis',nat:'int',prc:'wis',prf:'cha',per:'cha',rel:'int',slt:'dex',ste:'dex',sur:'wis'};
  for(const [id,skill]of Object.entries(s.skills||{})){
    const minimum=chosenSkills.has(id)?1:0,rank=skill.value;
    const order=skill.ability==='int'&&(profile.classOptions?.cleric?.order==='thaumaturge'&&['arc','rel'].includes(id)||profile.classOptions?.druid?.order==='magician'&&['arc','nat'].includes(id))?Math.max(1,modifier(profile.abilities.wis)):0;
    const bonus=modifier(profile.abilities[skill.ability])+progression.proficiency*rank+(rank===0&&progression.levels.bard>=2?Math.floor(progression.proficiency/2):0)+order;
    if(![0,1,2].includes(rank)||rank<minimum||skill.ability!==skillAbilities[id]||skill.total!==bonus||!neutral(skill.bonus)||Object.values(skill.bonuses||{}).some(v=>!neutral(v)))throw arenaError(`Perícia ${id} diverge das escolhas/proficiências sincronizadas e dos modificadores.`);
    // An unambiguous literal rank is part of the authoritative sheet, including
    // GM training grants. Preserve it without inventing a feat or attributing it
    // to the class. Nonliteral bonuses and custom abilities remain blocked.
    if(rank>minimum)literalSkillProficiencies.push({skill:id,rank,field:`system.skills.${id}.value`,advancementOriginRecorded:false});
  }
  const supportedFlags={remarkableAthlete:profile.classes.some(c=>c.id==='fighter'&&c.subclass==='champion'&&c.level>=3),weaponCriticalThreshold:profile.classes.some(c=>c.id==='fighter'&&c.subclass==='champion'&&c.level>=3)?profile.progression.levels.fighter>=15?18:19:20};
  for(const [id,value]of Object.entries(source.combatFlags||{}))if(!Object.hasOwn(supportedFlags,id)||value!==supportedFlags[id])throw arenaError(`Flag de combate sem origem validada: ${id}.`);
  return {literalSkillProficiencies};
}
