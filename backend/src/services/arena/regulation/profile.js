import {arenaError,modifier} from '../catalog.js';
import {canonicalJson,sourceHash} from '../canonical.js';
import {CLASS_2024,hitPoints2024} from '../rules2024/progression.js';
import {NPC_TEMPLATES_2024,buildNpc2024} from '../rules2024/npcTemplates.js';
import {validateProfile2024} from '../rules2024/profile.js';
import {basicArmorClass2024,MASTERIES,masteryGrants,weaponTraining2024,proficientWith2024} from '../rules2024/equipment.js';
import {REGULATION_RULES,REGULATION_VERSION,REGULATION_CLASSES,REGULATION_AC,REGULATION_DAMAGE,REGULATION_HP_BONUS,regulationTier,REGULATION_TERMS} from './constants.js';
export const regulationPolicyHash=sourceHash({rules:REGULATION_RULES,version:REGULATION_VERSION,classes:REGULATION_CLASSES,ac:REGULATION_AC,damage:REGULATION_DAMAGE,terms:REGULATION_TERMS,hp:[26,8],hpBonus:REGULATION_HP_BONUS,healingFraction:.75,rounds:50});
export const regulationDefinition=()=>({rules:REGULATION_RULES,version:REGULATION_VERSION,policyHash:regulationPolicyHash,classes:REGULATION_CLASSES,armorClass:REGULATION_AC,damageScales:REGULATION_DAMAGE,hpBonusRule:REGULATION_HP_BONUS,terms:REGULATION_TERMS});
const fail=message=>{throw arenaError(message);};
const mainAbility={barbarian:'str',bard:'cha',cleric:'wis',druid:'wis',fighter:'str',monk:'dex',paladin:'str',ranger:'dex',rogue:'dex',sorcerer:'cha',warlock:'cha',wizard:'int'};
const secondary={barbarian:'dex',bard:'dex',cleric:'dex',druid:'dex',fighter:'dex',monk:'wis',paladin:'cha',ranger:'wis',rogue:'wis',sorcerer:'dex',warlock:'dex',wizard:'dex'};
const costs=[0,1,2,3,4,5,7,9],scores=['str','dex','con','int','wis','cha'];
export function regulationIdentity(character){
  if(!character?.active||character.dead||character.retired)fail('Personagem inativo, morto ou aposentado.');
  const source=character.arena_source;
  if(character.arena_projection_status==='awaiting-sync'||source?.combatSchema!==2||source.systemId!=='dnd5e')fail('Aguardando projeção oficial v2 para identificar classes e níveis.');
  if(!character.foundry_actor_id||!character.foundry_world_id)fail('A identidade oficial do Actor e do mundo é obrigatória.');
  const items=source.items||[],classes=items.filter(i=>i.type==='class').map(i=>({id:i.system?.identifier,level:i.system?.levels,rules:i.system?.source?.rules,book:i.system?.source?.book||'',subclass:items.filter(s=>s.type==='subclass'&&s.system?.classIdentifier===i.system?.identifier).map(s=>s.system.identifier).sort().join(' / ')}));
  const original=items.find(i=>i.type==='class'&&i._id===source.system?.details?.originalClass)?.system?.identifier||null;
  return {name:character.name,level:character.level,classes,initialClassId:original,origin:{kind:'foundry',id:character.id,actorId:character.foundry_actor_id,worldId:character.foundry_world_id}};
}
function checkedIdentity(input){
  const i=structuredClone(input);
  if(!i||Object.keys(i).some(k=>!['name','level','classes','initialClassId','origin'].includes(k))||typeof i.name!=='string'||!i.name.trim()||i.name.length>120||!Number.isInteger(i.level)||i.level<1||i.level>20||!Array.isArray(i.classes)||!i.classes.length||i.classes.length>12)fail('Classe e nível oficiais válidos são necessários ao regulamento.');
  if(i.classes.some(c=>!c||Object.keys(c).some(k=>!['id','level','rules','book','subclass'].includes(k))||!REGULATION_CLASSES.includes(c.id)||!Number.isInteger(c.level)||c.level<1||c.level>20||!['2014','2024'].includes(c.rules)||typeof c.book!=='string'||c.book.length>100||typeof c.subclass!=='string'||c.subclass.length>240)||new Set(i.classes.map(c=>c.id)).size!==i.classes.length||i.classes.reduce((n,c)=>n+c.level,0)!==i.level)fail('Classes, níveis ou edições oficiais inconsistentes.');
  if(i.initialClassId!==null&&!i.classes.some(c=>c.id===i.initialClassId))fail('Classe inicial não corresponde às classes oficiais.');
  if(!i.origin||!['foundry','npc'].includes(i.origin.kind)||Object.keys(i.origin).some(k=>!['kind','id','actorId','worldId'].includes(k))||typeof i.origin.id!=='string'||!i.origin.id||i.origin.id.length>128||i.origin.kind==='foundry'&&['actorId','worldId'].some(k=>typeof i.origin[k]!=='string'||!i.origin[k]||i.origin[k].length>128))fail('Identidade de origem inválida.');
  i.classes.sort((a,b)=>a.id.localeCompare(b.id));
  return i;
}
function abilitiesFor(classes,dominant){
  const a=Object.fromEntries(scores.map(id=>[id,8])),primary=mainAbility[dominant],required=new Set();
  if(classes.length>1)for(const c of classes)for(const alternatives of CLASS_2024[c.id].prerequisite)required.add(alternatives.includes(primary)?primary:alternatives[0]);
  for(const id of required)a[id]=13;
  const order=[...new Set([primary,'con',secondary[dominant],...scores])],used=()=>scores.reduce((n,key)=>n+costs[a[key]-8],0);
  for(const id of order)while(a[id]<15&&used()+costs[a[id]-7]-costs[a[id]-8]<=27)a[id]++;
  a[primary]+=2;a.con++;
  const increases=classes.reduce((n,c)=>n+[4,8,12,16,19,...c.id==='fighter'?[6,14]:c.id==='rogue'?[10]:[]].filter(at=>c.level>=at).length*2,0);
  for(let point=0;point<increases;point++){const key=order.find(key=>a[key]<20);if(key)a[key]++;}
  return a;
}
const excludedSpells=new Set(['hold-person','hold-monster','power-word-kill','power-word-heal','meteor-swarm','mage-armor']);
function combatFor(identity,dominant){
  const initial=identity.initialClassId||dominant,classes=identity.classes.map(c=>({id:c.id,level:c.level,rules:'2024',subclass:null,hitPoints:Object.fromEntries(Array.from({length:c.level},(_,n)=>[n+1,c.id===initial&&n===0?'max':'avg']))}));
  // Template IDs are presentation identifiers; the class/subclass mapping is
  // taken from each validated template below, never guessed from source names.
  const kits=identity.classes.map(c=>buildNpc2024(NPC_TEMPLATES_2024.find(t=>t.class===c.id).id,c.level).profile);
  for(const c of classes)c.subclass=kits.find(k=>k.class===c.id).classes[0].subclass;
  classes.sort((a,b)=>a.id===initial?-1:b.id===initial?1:a.id.localeCompare(b.id));
  const base=structuredClone(kits.find(k=>k.class===dominant)),abilities=abilitiesFor(classes,dominant),classOptions=Object.assign({},...kits.map(k=>k.classOptions)),spells=kits.flatMap(k=>k.spells).filter(e=>!excludedSpells.has(e.id));
  if(classOptions.druid)classOptions.druid.forms=[];
  if(classOptions.rogue)classOptions.rogue.cunning=[];
  if(classOptions.wizard){delete classOptions.wizard.mastery;delete classOptions.wizard.signature;delete classOptions.wizard.overchannel;}
  const add=(id,classId,at)=>{if(classes.some(c=>c.id===classId&&c.level>=at)&&!spells.some(e=>e.id===id&&e.classId===classId))spells.push({id,classId});};
  add('thunderwave','bard',1);add('shatter','bard',3);add('fire-storm','cleric',13);add('cone-of-cold','druid',9);add('sunburst','druid',15);add('cone-of-cold','wizard',9);add('chain-lightning','wizard',11);
  const weapon=dominant==='ranger'?'longbow':dominant==='rogue'?'rapier':dominant==='fighter'?'greatsword':base.weapon;
  const arsenal=[...new Set([weapon,'unarmed',...dominant==='rogue'?['shortbow']:[]])],training=weaponTraining2024(classes,{primaryClassId:initial}),capacity=masteryGrants(classes).reduce((n,g)=>n+g.count,0),masteries=arsenal.filter(w=>MASTERIES[w]&&proficientWith2024(training,w)).slice(0,capacity);
  const styles=classes.flatMap(c=>[...c.id==='fighter'?['great-weapon-fighting',...c.subclass==='champion'&&c.level>=7?['defense']:[]]:[],...c.id==='paladin'&&c.level>=2?['dueling']:[],...c.id==='ranger'&&c.level>=2?['archery']:[]]);
  const draconic=classes.find(c=>c.id==='sorcerer'&&c.level>=3);
  const p={...base,name:identity.name,classes,class:initial,primaryClassId:initial,level:identity.level,abilities,classOptions,spells,styles,feats:['tough','alert','lucky'],species:{id:'human',rules:'2024',book:'PHB 2024',size:'med'},weapon,arsenal,weaponQuantities:Object.fromEntries(arsenal.map(w=>[w,1])),weaponMagic:Object.fromEntries(arsenal.map(w=>[w,0])),masteries,ammunitionPools:arsenal.some(w=>['longbow','shortbow'].includes(w))?{arrow:60}:{},consumables:{},twoHanded:['greatsword','greataxe','longbow','shortbow'].includes(weapon),
    castingEquipment:Object.assign({},...kits.map(k=>k.castingEquipment)),maxHp:hitPoints2024(classes,modifier(abilities.con),{bonusPerLevel:2,flatBonus:draconic?.level||0})};
  if(p.twoHanded)p.shield=false;
  // Equipment/training follows the evidenced first class plus multiclass
  // grants; the tournament armour value itself is defined separately.
  p.armor='none';p.shield=false;p.acMode='ordinary';p.sourceAc=basicArmorClass2024(p);
  return validateProfile2024(p);
}
export function buildRegulationProfile(input){
  const identity=checkedIdentity(input),dominant=[...identity.classes].sort((a,b)=>b.level-a.level||(a.id===identity.initialClassId?-1:b.id===identity.initialClassId?1:a.id.localeCompare(b.id)))[0].id,combat=combatFor(identity,dominant),damageScale=Math.round(identity.classes.reduce((n,c)=>n+REGULATION_DAMAGE[c.id][regulationTier(identity.level)]*c.level/identity.level,0)*1000)/1000;
  const baseMaxHp=26+8*(identity.level-1),hpBonus=identity.classes.length===1&&identity.classes[0].id===REGULATION_HP_BONUS.class&&identity.level>=REGULATION_HP_BONUS.minimumLevel&&identity.level<=REGULATION_HP_BONUS.maximumLevel?Math.floor(baseMaxHp*REGULATION_HP_BONUS.percent/100):0;
  return {format:4,rules:REGULATION_RULES,regulationVersion:REGULATION_VERSION,policyHash:regulationPolicyHash,name:identity.name,level:identity.level,class:dominant,classes:identity.classes,identity,sourceFingerprint:sourceHash(identity),abilities:combat.abilities,baseMaxHp,hpBonus,maxHp:baseMaxHp+hpBonus,sourceAc:REGULATION_AC[dominant],weapon:combat.weapon,armor:'equipamento da Arena',twoHanded:combat.twoHanded,styles:combat.styles,spells:combat.spells,damageScale,healingFraction:.75,maxRounds:50,adaptations:[...REGULATION_TERMS],combat};
}
export const regulationProfileFromCharacter=character=>buildRegulationProfile(regulationIdentity(character));
export function regulationPreview(character){try{return {profile:regulationProfileFromCharacter(character),reason:null};}catch(error){if(!error.statusCode)throw error;return {profile:null,reason:error.message};}}
export const regulationSourceHash=character=>sourceHash(checkedIdentity(regulationIdentity(character)));
export function validateRegulationProfile(profile){
  if(profile?.format!==4||profile.rules!==REGULATION_RULES||profile.regulationVersion!==REGULATION_VERSION)fail('Regulamento de Arena desconhecido.');
  const expected=buildRegulationProfile(profile.identity);
  if(canonicalJson(expected)!==canonicalJson(profile))fail('Perfil do regulamento diverge do pacote padronizado; gere-o novamente da identidade oficial.');
  return expected;
}
export function regulationProfileFromNpc(npc){
  if(npc.profile?.format===4){
    const profile=validateRegulationProfile(npc.profile);
    if(profile.identity.origin.kind!=='npc'||profile.identity.origin.id!==npc.id||profile.name!==npc.name)fail('A cópia de teste deve corresponder à identidade do NPC.');
    return profile;
  }
  const p=npc.profile,classes=p.classes||[{id:p.class,level:p.level}],identity={name:npc.name||p.name,level:p.level,classes:classes.map(c=>({id:c.id,level:c.level,rules:c.rules||'2014',book:'NPC Nimrod',subclass:c.subclass||''})),initialClassId:p.primaryClassId||classes[0].id,origin:{kind:'npc',id:npc.id}};
  return buildRegulationProfile(identity);
}
