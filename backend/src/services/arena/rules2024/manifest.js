import {CLASS_2024} from './progression.js';
import {WEAPONS_2024,MASTERIES} from './equipment.js';
import {SUPPORTED_FEATS_2024,SUPPORTED_STYLES_2024} from './profile.js';
import {speciesSupported2024,aarakocraMpmm} from './species.js';
import {classPackSupported2024,classFeatureSupported2024,CLASS_SUBCLASSES_2024,PENDING_FEATURES_2024,sourceSubclassId2024,sourceFeatureId2024} from './classCatalog.js';
import {SPELLS_2024} from './spellCatalog.js';
import {INVOCATIONS_2024,METAMAGIC_2024} from './classOptions.js';

export const itemIdentity=i=>String(i.system?.identifier||'').trim().toLowerCase();
const fighterFeatures={
  'fighting-style':1,'second-wind':1,'weapon-mastery':1,'action-surge':2,'tactical-mind':2,
  'extra-attack':5,'tactical-shift':5,indomitable:9,'tactical-master':9,'two-extra-attacks':11,'studied-attacks':13,'three-extra-attacks':20,
  'improved-critical':3,'remarkable-athlete':3,'additional-fighting-style':7,'heroic-warrior':10,'superior-critical':15,survivor:18,
};
const championFeatures=new Set(['improved-critical','remarkable-athlete','additional-fighting-style','heroic-warrior','superior-critical','survivor']);
const monkFeatures={'martial-arts':1,'bonus-unarmed-strike':1,'martial-arts-die':1,'dexterous-attacks':1,'unarmored-defense':1,'focus-point':2,'monks-focus':2,'flurry-of-blows':2,'patient-defense':2,'step-of-the-wind':2,'unarmored-movement':2,'uncanny-metabolism':2};
export const classPackSupported=classPackSupported2024;
function featHandler(key,classes,species){
  if(Object.hasOwn(PENDING_FEATURES_2024,key))return {supported:false,reason:PENDING_FEATURES_2024[key]};
  if(classFeatureSupported2024(key,classes))return {supported:true,definitionRequiresValidation:true,test:'arena2024AllClasses/arena2024ClassMechanics'};
  if(key.startsWith('metamagic-')&&METAMAGIC_2024.includes(key.slice('metamagic-'.length))&&classes.some(c=>c.id==='sorcerer'&&c.level>=2))return {supported:true,definitionRequiresValidation:true,test:'arena2024Casting/arena2024RuleEdges'};
  const invocation=key.replace(/^eldritch-invocations-/,'');
  if(Object.hasOwn(INVOCATIONS_2024,invocation)&&classes.some(c=>c.id==='warlock'&&c.level>=INVOCATIONS_2024[invocation]))return {supported:true,definitionRequiresValidation:true,test:'arena2024Casting/arena2024ClassMechanics'};
  if(SUPPORTED_FEATS_2024.includes(key))return {supported:true,test:'arena2024Attacks/arena2024Engine'};
  const style=key.replace(/^fighting-style-/,'');
  if(SUPPORTED_STYLES_2024.includes(style)&&classes.some(c=>c.id==='fighter'||['paladin','ranger'].includes(c.id)&&c.level>=2))return {supported:true,test:'arena2024Attacks'};
  const fighter=classes.find(c=>c.id==='fighter');
  if(Object.hasOwn(fighterFeatures,key)&&fighter&&fighter.level>=fighterFeatures[key]&&(!championFeatures.has(key)||fighter.subclass==='champion'))return {supported:true,test:'arena2024Attacks/arena2024Engine'};
  const monk=classes.find(c=>c.id==='monk');
  if(Object.hasOwn(monkFeatures,key)&&monk&&monk.level>=monkFeatures[key]&&monk.level<=2)return {supported:true,test:'arena2024Engine'};
  if(['resourceful','skillful','versatile'].includes(key)&&species?.id==='human'&&species.rules==='2024')return {supported:true,test:'arena2024Engine/arena2024Equipment'};
  return {supported:false,reason:'Não há um handler de combate e testes 2024 para esta capacidade na combinação de classe/nível/espécie.'};
}
export function classesFromSource(source){
  const items=source?.items||[],subclasses=items.filter(i=>i.type==='subclass');
  return items.filter(i=>i.type==='class').map(i=>{
    const attached=subclasses.filter(s=>s.system?.classIdentifier===itemIdentity(i));
    const hp=Object.values(i.system?.advancement||{}).filter(a=>a.type==='HitPoints');
    return {id:itemIdentity(i),itemId:i._id,level:i.system?.levels,rules:i.system?.source?.rules,book:i.system?.source?.book||null,
      subclass:attached.length===1?sourceSubclassId2024(itemIdentity(i),attached[0]):null,sourceSubclass:attached.length===1?itemIdentity(attached[0]):null,subclassCount:attached.length,hitPoints:hp.length===1?structuredClone(hp[0].value):null};
  });
}
export function mechanicalManifest2024(character){
  const source=character.arena_source,items=source?.items||[],classes=classesFromSource(source),raceItems=items.filter(i=>i.type==='race');
  const species=raceItems.length===1?{id:itemIdentity(raceItems[0]),rules:raceItems[0].system?.source?.rules,book:raceItems[0].system?.source?.book,size:source.system?.traits?.size}:null;
  const mechanics=[];
  const add=(kind,key,origin,result)=>mechanics.push({kind,key,itemId:origin?._id||null,name:origin?.name||key,rules:origin?.system?.source?.rules||null,book:origin?.system?.source?.book||null,...result});
  for(const c of classes)add('class',`${c.id}:${c.level}`,items.find(i=>i._id===c.itemId),classPackSupported(c)?{supported:true,test:'arena2024Engine'}:{supported:false,reason:!Object.hasOwn(CLASS_2024,c.id)?'Classe desconhecida.':`Pacote de combate pendente para ${c.id} ${c.level}${c.subclass?` / ${c.subclass}`:''}; a tabela de progressão não substitui suas capacidades.`});
  for(const i of items){
    const key=itemIdentity(i),edition=i.system?.source?.rules;
    if(i.type==='feat')add('feature',key,i,edition==='2024'?featHandler(sourceFeatureId2024(i),classes,species):aarakocraMpmm(species)&&edition==='2014'&&i.system.source.book==='MPMM'&&character.level<3&&['flight','talons','wind-caller','languages'].includes(key)?{supported:true,test:'arena2024Species',...(key==='wind-caller'?{context:'inactive-before-character-level-3'}:{})}:{supported:false,reason:'Capacidade de outra edição exige um handler específico; nenhuma conversão foi aplicada.'});
    if(i.type==='spell')add('spell',key,i,edition==='2024'&&Object.hasOwn(SPELLS_2024,key)?{supported:true,definitionRequiresValidation:true,test:'arena2024Casting',context:'requires-reviewed-source-and-class-origin'}:{supported:false,reason:`A magia precisa de definição e testes de execução ${edition||'com edição identificada'}, incluindo pagamento, alvo, ação e efeitos; o catálogo 2014 não autoriza conversão.`});
    if(i.type==='race')add('species',key,i,speciesSupported2024(species,character.level)?{supported:true,test:'arena2024Engine/arena2024Species'}:{supported:false,reason:'Espécie/versão ainda sem pacote de capacidades e testes integrado.'});
    if(i.type==='subclass'){
      const c=classes.find(c=>c.id===i.system?.classIdentifier);
      add('subclass',key,i,c&&c.level<3?{supported:true,context:'preselected-inactive',test:'arena2024Corpus'}:c&&CLASS_SUBCLASSES_2024[c.id]?.includes(sourceSubclassId2024(c.id,i))&&edition==='2024'?{supported:true,definitionRequiresValidation:true,test:'arena2024AllClasses'}:{supported:false,reason:'Subclasse/edição sem um pacote completo de capacidades para seu nível.'});
    }
    if(i.type==='weapon'){
      const id=key==='unarmed-strike'?'unarmed':key;
      add('weapon',id,i,Object.hasOwn(WEAPONS_2024,id)&&edition==='2024'?{supported:true,test:'arena2024Attacks',definitionRequiresValidation:true}:{supported:false,reason:'Arma/edição sem definição validada. Fórmulas, atividades e modificações ainda precisam ser conferidos.'});
      if(i.system?.mastery||MASTERIES[id])add('mastery-property',MASTERIES[id]||i.system.mastery,i,{supported:true,context:'requires-evidenced-training',test:'arena2024Attacks/arena2024Equipment'});
    }
    if(['consumable','loot','equipment','tool'].includes(i.type)&&['potion-of-healing','oil','torch','tinderbox','caltrops','rope'].includes(key))add('combat-gear',key,i,{supported:false,implementationSupported:true,test:'arena2024Gear/arena2024Inventory',reason:'As ações, quantidades, mãos e efeitos deste equipamento têm implementação 2024. Falta validar a estrutura sincronizada deste item no perfil completo; nenhum uso foi concedido por nome.'});
    if(key==='healers-kit')add('combat-gear',key,i,{supported:false,context:'stabilization-after-knockout',test:'arena2024SourceAdapter',reason:'O kit estabiliza uma criatura com 0 PV. O duelo termina no nocaute; a quantidade é preservada, sem conceder cura ou prolongar o combate. A estrutura oficial ainda precisa passar pelo adapter completo.'});
    for(const e of i.effects||[])if(!e.disabled&&e.transfer!==false)add('transferred-effect',e._id||key,i,{supported:false,effectId:e._id,reason:'O efeito permanente precisa ser associado ao handler e comparado às alterações oficiais; nenhum bônus genérico foi aplicado.'});
  }
  for(const e of source?.effects||[])if(!e.disabled)add('active-effect',e._id||e.name,e,{supported:false,reason:'Efeito ativo sem um resolver versionado validado para duração, origem e mudanças.'});
  return {classes,species,mechanics};
}
