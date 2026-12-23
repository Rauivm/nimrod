// Offline audit only: explicit capture + previously confirmed Nimrod choices.
// No database import, network, Foundry update, match or approval persistence.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inspectCharacterMechanics} from '../src/services/arena/characterVerification.js';
import {profileFromCharacter} from '../src/services/arena/characterAdapter.js';
import {validateSourceItem2024} from '../src/services/arena/rules2024/sourceValidation.js';
import {ENGINE_2024,RULES_2024} from '../src/services/arena/rules2024/progression.js';
const [input,choicesPath,output]=process.argv.slice(2);
if(!input||!choicesPath||!output)throw Error('Provide an explicit capture, confirmed choices and new report path.');
const raw=await readFile(input),capture=JSON.parse(raw.toString().replace(/^\uFEFF/,'')),characters=capture.rows,choices=JSON.parse((await readFile(choicesPath,'utf8')).replace(/^\uFEFF/,'')).choices;
if(!Array.isArray(characters)||characters.length!==39||new Set(characters.map(c=>c.id)).size!==39||!capture.capturedAt)throw Error('Expected a dated capture of exactly 39 distinct characters.');
const reports=[];
for(const character of characters){
  const before=JSON.stringify(character),items=character.arena_source?.items||[],confirmed=choices.find(c=>c.characterId===character.id);
  const itemId=key=>{const matches=items.filter(i=>i.type==='weapon'&&i.system?.identifier===key&&i.system.equipped);if(matches.length!==1)throw Error('Confirmed item is absent or ambiguous.');return matches[0]._id;};
  let selection=null,approval=null;
  if(confirmed)selection={rules:RULES_2024,engineVersion:ENGINE_2024,weaponItemId:itemId(confirmed.loadout.weapon),twoHanded:confirmed.loadout.twoHanded,...confirmed.masteries?{masteries:confirmed.masteries}:{},...confirmed.loadout.alternatives?{alternativeItemIds:confirmed.loadout.alternatives.map(itemId)}:{}};
  // This exact legacy approval was already confirmed/preserved in the original
  // publication. Keep its explicit choices; never associate an Actor by name.
  if(character.id==='1268a1ff-509e-44ff-8051-19505160fcd9'){
    const one=(key,type)=>{const found=items.filter(i=>i.type===type&&i.system?.identifier===key&&i.system.equipped);if(found.length!==1)throw Error('Legacy approved item became ambiguous.');return found[0]._id;};
    const legacy={rules:'SRD-5.1-2014',engineVersion:'arena-1.0.0',weaponItemId:one('longsword','weapon'),armorItemId:one('chain-mail','equipment'),shieldItemId:one('shield','equipment'),offhandItemId:null,style:'protection',twoHanded:false},p=profileFromCharacter(character,legacy);
    approval={...p,source_hash:p.sourceHash,selection:legacy};
  }
  const result=inspectCharacterMechanics(character,{selection,approval}),sourceDefinitions=[];
  if(result.editions.includes('2024'))for(const item of items){
    try{validateSourceItem2024(item,items);}catch(error){if(!error.statusCode)throw error;sourceDefinitions.push({itemId:item._id,type:item.type,key:item.system?.identifier||'',name:item.name,reason:error.message});}
  }
  if(JSON.stringify(character)!==before)throw Error('Audit modified its input.');
  reports.push({...result,foundryActorId:character.foundry_actor_id,foundryWorldId:character.foundry_world_id,documentRevision:character.foundry_document_modified_at,sourceDefinitions});
}
const digest=buffer=>createHash('sha256').update(buffer).digest('hex');
if(digest(raw)!==digest(await readFile(input)))throw Error('Capture changed during the audit.');
const counts={};for(const r of reports)counts[r.status]=(counts[r.status]||0)+1;
const labels={ready:'Apto na simulação local','unsupported-mechanic':'Mecânica não suportada','validation-failed':'Falha de validação',incomplete:'Ficha incompleta','awaiting-sync':'Aguardando sincronização'},esc=value=>String(value??'').replaceAll('|','\\|').replaceAll('\n',' ');
let md=`# Revisão local das 39 fichas com o motor ${ENGINE_2024}\n\nExecução de desenvolvimento em 26/11/2026, usando **a captura de ${capture.capturedAt}**. Não houve nova consulta ao servidor: este relatório não representa o estado atual da produção. Nenhum documento do Foundry foi alterado e nenhuma aprovação, partida, moeda ou consentimento foi persistido.\n\nO núcleo executa as 12 classes SRD 2024, mas as capacidades, magias, subclasses, escolhas e estruturas oficiais precisam passar individualmente. O nome de uma classe/feature não libera a ficha. Os motores históricos coexistem sem conversão de edição.\n\n`;
md+='## Resultado dessa captura\n\n'+Object.entries(counts).map(([key,n])=>`- ${labels[key]}: **${n}**.`).join('\n')+'\n\n';
md+='| Ficha / ID Nimrod | Actor / mundo | Edições | Classes / níveis | Estado local |\n|---|---|---|---|---|\n';
for(const r of reports)md+=`| ${esc(r.name)} / ${r.characterId} | ${esc(r.foundryActorId)} / ${esc(r.foundryWorldId)} | ${esc(r.editions.join('/'))} | ${esc(r.classes.map(c=>`${c.id} ${c.level}${c.subclass?` (${c.subclass})`:''}`).join(' / '))} | ${labels[r.status]} |\n`;
for(const r of reports){
  md+=`\n## ${esc(r.name)} — ${r.characterId}\n\n`;
  if(r.status==='ready')md+=`Adaptação estrita e ${r.simulation.runs} simulações puras passaram, com input inalterado. ${r.profile.maxHp} PV, CA ${r.profile.sourceAc??'conferida pelo adapter legado'}, arma ${esc(r.profile.weapon)}. Não é uma nova aprovação em produção.\n\n`;
  for(const p of r.problems)md+=`- ${esc(p.message)}${p.action?' '+esc(p.action):''}\n`;
  const pending=r.mechanics.filter(m=>!m.supported);
  if(pending.length){md+='\n| Mecânica exigida / item | Bloqueio | Teste necessário para liberar |\n|---|---|---|\n';for(const m of pending)md+=`| ${esc(m.kind+': '+m.key+' / '+(m.itemId||''))} | ${esc(m.reason)} | Regra de origem/edição, gatilho e ação, consumo/recuperação, interação com as classes/equipamento e testes positivos/negativos determinísticos. A simulação completa deve passar sem alterar a fonte. |\n`;}
  if(r.sourceDefinitions.length){md+='\nEstruturas oficiais ainda não correspondentes aos 65 blueprints revisados. Cada item abaixo requer revisão de fórmulas, atividades, progressões e efeitos, associação a um handler e testes do adapter com a estrutura válida e com alterações indevidas. A assinatura desconhecida é necessária à admissão estrita, mesmo que o nome da mecânica já seja conhecido. Não copiar itens do corpus para a whitelist automaticamente.\n\n| Item / ID | Motivo estrutural |\n|---|---|\n';for(const s of r.sourceDefinitions)md+=`| ${esc(s.type+': '+s.name+' ['+s.key+'] / '+s.itemId)} | ${esc(s.reason)} |\n`;}
}
md+=`\nCaptura SHA-256: \`${digest(raw)}\`. Histórico de produção preservado em [arena-compatibility-39-20261030.md](arena-compatibility-39-20261030.md). Cobertura/pendências da implementação em [arena-all-classes-20261126.md](../operations/arena-all-classes-20261126.md). Este relatório omite biografias, descrições de livros, proprietários e credenciais.\n`;
await writeFile(output,md);
await writeFile(output+'.json',JSON.stringify({engineVersion:ENGINE_2024,capturedAt:capture.capturedAt,checkedAt:new Date().toISOString(),captureSha256:digest(raw),sourceUnchanged:true,offline:true,productionVerified:false,approvalWritesPerformed:false,counts,reports},null,2));
console.log(JSON.stringify({offline:true,capturedAt:capture.capturedAt,sourceUnchanged:true,counts,approvalWritesPerformed:false}));
