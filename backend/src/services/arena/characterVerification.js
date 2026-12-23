import {mechanicalManifest2024} from './rules2024/manifest.js';
import {automaticCharacterProfile} from './automaticApproval.js';
import {eligibleProfile} from './characterAdapter.js';
import {verifyDeterministicProfile} from './profileVerification.js';
import {adapt2024} from './rules2024/characterAdapter.js';
import {multiclassPrerequisiteProblems2024} from './rules2024/progression.js';
export {verifyDeterministicProfile};

// A read-only inventory is useful even when adaptation cannot produce a valid
// profile. It reports all required mechanics, not just the first edition gate.
// No query, Actor mutation, match insertion or approval is performed here.
export function inspectCharacterMechanics(character,{selection=null,approval=null}={}){
  const source=character.arena_source,manifest=mechanicalManifest2024(character);
  const editions=[...new Set(manifest.classes.map(c=>c.rules).filter(Boolean))];
  const result={characterId:character.id,name:character.name,level:character.level,editions,classes:manifest.classes,species:manifest.species,
    status:'unsupported-mechanic',mechanics:manifest.mechanics,problems:[],profile:null,simulation:null};
  if(character.active===false||character.dead||character.retired){result.status='validation-failed';result.problems.push({code:'unavailable-character',message:'Personagem inativo, morto ou aposentado; inscrição indisponível.'});return result;}
  if(character.arena_projection_status==='awaiting-sync'||source?.combatSchema!==2){result.status='awaiting-sync';result.problems.push({code:'projection-incomplete',message:'Aguardando projeção v2 completa do Actor oficial.',action:'Sincronizar pelo Nimrod Sync e conferir mundo e ID oficial; não recriar nem associar pelo nome.'});return result;}
  if(!manifest.classes.length||!Number.isInteger(character.level)||character.level<1){result.status='incomplete';result.problems.push({code:'class-level-missing',message:'Classe e nível de personagem ausentes.',action:'O mestre deve concluir classe, nível e progressões na ficha oficial do Foundry e sincronizar novamente. O Nimrod não atribuirá valores fictícios.'});return result;}
  if(manifest.classes.length>1&&!source.system?.details?.originalClass)result.problems.push({code:'primary-class-missing',message:'A projeção não identifica o item da primeira classe.',action:'Atualizar o leitor Nimrod Sync e ressincronizar; nenhuma alteração de ficha é necessária se o documento oficial já registra originalClass.'});
  if(editions.length===1&&editions[0]==='2024')for(const p of multiclassPrerequisiteProblems2024(manifest.classes,Object.fromEntries(Object.entries(source.system?.abilities||{}).map(([key,a])=>[key,a.value]))))result.problems.push({code:'multiclass-prerequisite',message:p.message+` Valores oficiais: ${p.alternatives.map((a,i)=>`${a.toUpperCase()} ${p.values[i]??'ausente'}`).join(', ')}.`,action:'A combinação exige decisão do mestre nas regras oficiais. O Nimrod não aumentará atributos nem descartará uma classe para aprová-la.'});
  for(const c of manifest.classes)if(!c.hitPoints)result.problems.push({code:'hit-point-advancement-missing',classId:c.id,message:`Escolhas de dados de vida ausentes na progressão de ${c.id}.`,action:'Conferir a progressão oficial e sincronizar os valores; não inferir rolagens pelo PV total.'});
  if(editions.length===1&&editions[0]==='2014'){
    // Keep the existing 2014 adapter as authority. A separate inventory does
    // not reinterpret legacy capabilities as 2024 or alter old approvals.
    try{
      try{result.profile=eligibleProfile(character,approval);}catch(error){if(!error.statusCode)throw error;result.profile=automaticCharacterProfile(character,approval).profile;}
      result.simulation=verifyDeterministicProfile(result.profile);result.status='ready';result.mechanics=(source.items||[]).filter(i=>['class','subclass','race','feat','weapon','spell'].includes(i.type)).map(i=>({kind:i.type,key:i.system?.identifier||i.name,itemId:i._id,name:i.name,rules:i.system?.source?.rules||'2014',supported:true,test:'adapter-2014-and-deterministic-simulation'}));return result;
    }
    catch(error){if(!error.statusCode)throw error;result.problems.push({code:'2014-validation',message:error.message});result.status='validation-failed';return result;}
  }
  if(editions.length!==1||editions[0]!=='2024')result.problems.push({code:'mixed-or-unidentified-class-edition',message:'As classes exigem um resolver explícito para suas edições; nenhuma conversão foi aplicada.'});
  const pending=result.mechanics.filter(m=>!m.supported);
  const independent=pending.filter(m=>!['transferred-effect','combat-gear'].includes(m.kind));
  if(independent.length){result.status='unsupported-mechanic';return result;}
  try{
    result.profile=adapt2024(character,selection||(approval?.profile?.format===3?approval.selection:null)||{});result.simulation=verifyDeterministicProfile(result.profile);
    // The strict adapter compared every transferred effect and combat item to
    // a reviewed structure and the actual implemented handler before this.
    for(const m of pending){m.supported=true;m.test=m.kind==='combat-gear'?'arena2024Gear/arena2024SourceAdapter':'arena2024SourceAdapter';delete m.reason;}
    result.status='ready';return result;
  }catch(error){result.status='validation-failed';result.profile=null;result.problems.push({code:'source-or-simulation-validation',message:error.message});return result;}
}
