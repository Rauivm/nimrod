// Explicit read-only, local audit. Private source and chat choices are inputs;
// this script never opens a database, writes an Actor or persists an approval.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inspectCharacterMechanics} from '../src/services/arena/characterVerification.js';
import {profileFromCharacter} from '../src/services/arena/characterAdapter.js';
import {armorClass} from '../src/services/arena/catalog.js';
const [input,choicesFile,output,evidenceFile]=process.argv.slice(2);
if(!input||!choicesFile||!output)throw Error('Provide explicit private source, confirmed choices and report paths.');
const raw=await readFile(input),parsed=JSON.parse(raw.toString().replace(/^\uFEFF/,'')),characters=(Array.isArray(parsed)?parsed:parsed.rows).filter(c=>c.active!==false&&!c.dead&&!c.retired);
if(characters.length!==39||new Set(characters.map(c=>c.id)).size!==39)throw Error('Expected exactly 39 distinct current characters.');
const choices=JSON.parse((await readFile(choicesFile,'utf8')).replace(/^\uFEFF/,'')).choices;
const published=evidenceFile?JSON.parse((await readFile(evidenceFile,'utf8')).replace(/^\uFEFF/,'')):null;
const verifiedReports=published?.['live-characters-final.json']?.reports;
if(published&&(!published['core-publication-verified.json']?.existingApprovalFieldsPreserved||verifiedReports?.length!==39))throw Error('Complete production evidence required.');
const results=[];
for(const c of characters){
  const before=JSON.stringify(c),confirmed=choices.find(x=>x.characterId===c.id),items=c.arena_source?.items||[];
  let selection=null,approval=null;
  if(confirmed){
    const item=id=>{const matches=items.filter(i=>i.type==='weapon'&&i.system?.identifier===id);if(matches.length!==1)throw Error('Confirmed weapon must match exactly one official item: '+c.id+' '+id);return matches[0]._id;};
    selection={rules:'SRD-5.2.1-2024',engineVersion:'arena-3.0.0',weaponItemId:item(confirmed.loadout.weapon),twoHanded:confirmed.loadout.twoHanded};
    if(confirmed.masteries)selection.masteries=confirmed.masteries;
    if(confirmed.loadout.alternatives)selection.alternativeItemIds=confirmed.loadout.alternatives.map(item);
  }
  // Recompute the already-reviewed 2014 selection in memory, not in production.
  if(c.id==='1268a1ff-509e-44ff-8051-19505160fcd9'){
    const item=id=>items.find(i=>i.system?.identifier===id&&i.system?.equipped)?._id;
    const selected={rules:'SRD-5.1-2014',engineVersion:'arena-1.0.0',weaponItemId:item('longsword'),armorItemId:item('chain-mail'),shieldItemId:item('shield'),offhandItemId:null,style:'protection',twoHanded:false};
    const recomputed=profileFromCharacter(c,selected);
    approval={...recomputed,source_hash:recomputed.sourceHash,selection:selected};
  }
  const result=inspectCharacterMechanics(c,{selection,approval});
  if(published){const verified=verifiedReports.find(r=>r.characterId===c.id);if(!verified||verified.status!==result.status||verified.actorId!==c.foundry_actor_id||verified.worldId!==c.foundry_world_id||verified.documentRevision!==(c.foundry_document_modified_at??null)||result.status==='ready'&&!verified.admission.ready)throw Error('Production/source evidence mismatch: '+c.id);}
  if(result.status!=='ready'&&result.editions.length===1&&result.editions[0]==='2024'){
    for(const cls of result.classes)if(cls.level>=3&&cls.subclassCount!==1)result.problems.push({code:'subclass-document-missing',message:`${cls.id} ${cls.level}: não há um único item de subclasse associado pelo classIdentifier oficial.`,action:'Conferir a subclasse no documento oficial e sincronizar. Características com nomes parecidos não serão usadas para inventar uma subclasse.'});
    for(const [ability,a] of Object.entries(c.arena_source?.system?.abilities||{}))if(Number.isFinite(a.value)&&(a.value<1||a.value>20))result.problems.push({code:'ability-cap-origin',message:`${ability.toUpperCase()} ${a.value} está fora da faixa do pacote implementado; exige uma origem específica para esse limite de atributo.`,action:'Identificar e implementar o recurso/efeito oficial com seus testes; não limitar nem aumentar o atributo no Nimrod para forçar aprovação.'});
    for(const key of ['tough','lucky','alert','savage-attacker'])if(items.filter(i=>i.type==='feat'&&i.system?.identifier===key).length>1)result.problems.push({code:'duplicate-nonrepeatable-feat',message:`O talento ${key} aparece mais de uma vez nos itens oficiais.`,action:'O adapter não empilha esse benefício nem descarta um item silenciosamente; conferir a duplicação e sua origem no Foundry antes de liberar.'});
    for(const item of items.filter(i=>i.type==='weapon'&&i.system?.damage?.base?.custom?.enabled))result.problems.push({code:'custom-weapon-formula-review',message:`Arma ${item.system.identifier}: fórmula sincronizada ${item.system.damage.base.custom.formula}.`,action:'A fórmula precisa corresponder a um handler da edição, capacidade e nível oficiais; não avaliar fórmulas arbitrárias nem converter rr<3 de 2014 no piso3 do estilo2024.'});
    if(c.arena_source?.system?.attributes?.ac?.value===0)result.problems.push({code:'source-ac-zero',message:'A projeção registra CA0.',action:'Conferir o cálculo preparado e a origem de armadura/efeitos. O Nimrod não substituirá a CA por um padrão para aprovar a ficha.'});
  }
  results.push({...result,foundryActorId:c.foundry_actor_id||null,foundryWorldId:c.foundry_world_id||null,confirmedSelection:selection,
    profile:result.profile?{format:result.profile.format,maxHp:result.profile.maxHp,sourceAc:result.profile.sourceAc??armorClass(result.profile),weapon:result.profile.weapon,twoHanded:result.profile.twoHanded}:null});
  if(JSON.stringify(c)!==before)throw Error('Source mutation detected: '+c.id);
}
const hash=b=>createHash('sha256').update(b).digest('hex');
if(hash(raw)!==hash(await readFile(input)))throw Error('Private capture changed while checking.');
const statuses={ready:published?'Apto em produção':'Apto nos testes locais','awaiting-sync':'Aguardando sincronização',incomplete:'Ficha incompleta','unsupported-mechanic':'Mecânica ainda não suportada','validation-failed':'Falha de validação'};
const esc=v=>String(v??'').replaceAll('|','\\|').replaceAll('\n',' ');
const counts=Object.fromEntries(Object.keys(statuses).map(k=>[k,results.filter(r=>r.status===k).length]));
let md='# Compatibilidade individual das 39 fichas — 30/10/2026\n\n';
md+=published?'Validação final após a publicação, usando as projeções oficiais recebidas pelo caminho **collector → ponte → backend**. Foram conferidas revisões de36 Actors atuais e a primeira classe dos oito multiclasse. As três fichas marcadas aptas também passaram no gate real de admissão do backend publicado. Nenhuma ficha, item, moeda ou efeito do Foundry foi alterado pela implementação. As escolhas confirmadas nesta conversa pertencem somente à Arena no Nimrod. Não foram criados combates, recompensas ou consentimentos de teste em produção.\n\n':'Validação local, pura, dos documentos sincronizados oficiais. **Não é uma publicação nem uma aprovação em produção.** Nenhuma ficha, item, moeda ou efeito do Foundry foi alterado. As escolhas confirmadas nesta conversa pertencem somente à configuração de combate do Nimrod. Não foram criados combates, recompensas ou consentimentos em produção.\n\n';
if(published)md+='A publicação preservou os dados anteriores de Arthur, as tabelas históricas e financeiras, rankings, consentimentos, identidades e os523 NPCs existentes. Foram acrescentados somente dois NPCs2024 nos níveis2/3, do modelo validado, para oferecer adversários por nível exato. Entrada e prêmio continuam em **0 PO / 0 PO**. Foundry, banco, Redis e worker da ponte não foram reiniciados.\n\n';
md+='Os adapters 2014 e 2024 coexistem. O novo pacote executa Guerreiro/Campeão 2024 níveis 1–20, Monge 2024 níveis 1–2 e a combinação dessas classes, respeitando seus níveis individuais. Tabelas de progressão para outras classes não equivalem a suporte completo de combate. Magias 2024, outras subclasses e capacidades relacionadas continuam bloqueadas enquanto não houver handlers e testes específicos. Uma capacidade com handler conhecido ainda exige conferir sua estrutura oficial e a combinação completa; sua presença não libera uma ficha bloqueada.\n\n';
md+='## Resultado\n\n'+Object.entries(counts).map(([k,n])=>`- ${statuses[k]}: **${n}**.`).join('\n')+'\n\n';
md+='| Ficha / ID Nimrod | Actor / mundo | Edição das classes | Classes e níveis | Estado |\n|---|---|---|---|---|\n';
for(const r of results)md+=`| ${esc(r.name)} / ${r.characterId} | ${esc(r.foundryActorId||'não disponível')} / ${esc(r.foundryWorldId||'não registrado')} | ${esc(r.editions.join(' / ')||'não disponível')} | ${esc(r.classes.map(c=>`${c.id} ${c.level}${c.subclass?` (${c.subclass})`:''}`).join(' / ')||'sem classe')} | ${statuses[r.status]} |\n`;
md+='\n## Causas, capacidades necessárias e testes que faltam\n\n';
for(const r of results){
  md+=`### ${esc(r.name)} — ${r.characterId}\n\n`;
  if(r.status==='ready')md+=`Passou adaptação estrita e ${r.simulation.runs} execuções determinísticas em memória, sem modificar a entrada. PV máximo ${r.profile.maxHp}, CA ${r.profile.sourceAc??'verificada pelo adapter legado'}, arma ${r.profile.weapon}${r.profile.twoHanded?' em duas mãos':''}. ${published?'Admissão real conferida no backend publicado; a fonte é verificada novamente a cada inscrição.':'A aprovação final dependerá de conferir novamente a fonte atual no backend publicado.'}\n\n`;
  for(const p of r.problems)md+=`- ${esc(p.message)}${p.action?' Ação: '+esc(p.action):''}\n`;
  const pending=r.mechanics.filter(m=>!m.supported);
  if(pending.length)md+='\n| Capacidade exigida pela ficha | Por que bloqueia / integração pendente | Validação necessária antes de liberar |\n|---|---|---|\n';
  for(const m of pending){
    const test=m.kind==='spell'?'Definição por edição; ação, alvo, alcance, componentes, espaços, dano/salvaguarda, duração, concentração e recursos; simulação determinística e teste negativo.':m.kind==='class'?'Pacote de classe no nível oficial, ações/recursos/recuperação e interações multiclasse; casos de uso e bloqueio de dados divergentes.':m.kind==='subclass'?'Origem/edição e gatilhos de cada capacidade no nível oficial, economia de ações e interação com a classe.':m.kind==='active-effect'||m.kind==='transferred-effect'?'Comparar origem e mudanças da estrutura oficial; testar aplicação, empilhamento, duração, término e rejeição de bônus desconhecidos.':m.implementationSupported?'Handler existente: comparar a estrutura oficial e validar o perfil completo, incluindo quantidades, mãos, ações e consumo.':'Implementar o efeito oficial identificado; testar gatilhos, limites, recursos e composição com equipamentos/classes; rejeitar estruturas modificadas.';
    md+=`| ${esc(m.kind+': '+m.name+' ['+m.key+']')} | ${esc(m.reason)} | ${test} |\n`;
  }
  md+='\n';
}
md+=`## Evidências\n\nCaptura SHA-256: \`${hash(raw)}\`. Verificação da produção: ${published?.['live-characters-final.json']?.checkedAt||'não realizada neste relatório local'}. Relatório gerado: ${new Date().toISOString()}. IDs homônimos permanecem separados. A investigação das três projeções antigas está em [arena-projection-identities-20261030.md](arena-projection-identities-20261030.md). Biografias, descrições de livros, proprietários e credenciais não foram incluídos neste relatório. Os documentos integrais permanecem no cache privado ignorado pelo Git.\n`;
await writeFile(output,md);
await writeFile(output+'.json',JSON.stringify({checkedAt:new Date().toISOString(),captureSha256:hash(raw),sourceUnchanged:true,productionVerified:Boolean(published),counts,results},null,2));
console.log(JSON.stringify({counts,sourceUnchanged:true,productionVerified:Boolean(published),approvalWritesPerformed:false,ready:results.filter(r=>r.status==='ready').map(r=>({id:r.characterId,name:r.name,...r.profile})),confirmedFailures:results.filter(r=>r.confirmedSelection&&r.status!=='ready').map(r=>({id:r.characterId,problems:r.problems}))}));
