// Explicit offline capture only. No DB, queue, approval or Foundry writes.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {regulationProfileFromCharacter,regulationPolicyHash} from '../src/services/arena/regulation/profile.js';
import {verifyDeterministicProfile} from '../src/services/arena/profileVerification.js';
import {REGULATION_ENGINE,REGULATION_VERSION} from '../src/services/arena/regulation/constants.js';
const [input,markdownOutput,jsonOutput]=process.argv.slice(2);
if(!input||!markdownOutput||!jsonOutput||new Set([input,markdownOutput,jsonOutput]).size!==3)throw Error('Provide distinct explicit capture, Markdown and private JSON paths.');
const raw=await readFile(input),capture=JSON.parse(raw.toString().replace(/^\uFEFF/,''));
if(!capture.capturedAt||!Array.isArray(capture.rows)||capture.rows.length!==39||new Set(capture.rows.map(c=>c.id)).size!==39)throw Error('Expected dated capture of 39 distinct official identities.');
const digest=value=>createHash('sha256').update(value).digest('hex'),reports=[];
for(const character of capture.rows){
  const before=JSON.stringify(character),report={characterId:character.id,name:character.name,actorId:character.foundry_actor_id,worldId:character.foundry_world_id};
  try{
    const profile=regulationProfileFromCharacter(character);
    report.simulation=verifyDeterministicProfile(profile);
    Object.assign(report,{status:'adapted-ready',classes:profile.classes,level:profile.level,profile});
  }catch(error){if(!error.statusCode)throw error;Object.assign(report,{status:'blocked',reason:error.message});}
  if(before!==JSON.stringify(character))throw Error('Input mutated.');
  reports.push(report);
}
if(digest(raw)!==digest(await readFile(input)))throw Error('Capture changed.');
const counts={};for(const r of reports)counts[r.status]=(counts[r.status]||0)+1;
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('|','\\|').replace(/[\r\n]/g,' ');
const result={version:REGULATION_VERSION,engineVersion:REGULATION_ENGINE,policyHash:regulationPolicyHash,capturedAt:capture.capturedAt,checkedAt:new Date().toISOString(),captureSha256:digest(raw),offline:true,productionVerified:false,sourceUnchanged:true,approvalWritesPerformed:false,counts,reports};
let md=`# Captura das 39 fichas — Regulamento Arena v1\n\nVerificação local de 26/11/2026 sobre **a captura de ${esc(capture.capturedAt)}**, SHA-256 \`${result.captureSha256}\`. Não é uma consulta atual à produção.\n\n**${counts['adapted-ready']||0} pacotes adaptados válidos; ${counts.blocked||0} bloqueados.** Cada pacote válido passou em seis simulações puras, repetíveis e sem mutação. O aceite do jogador continua obrigatório no torneio. Isso não aprova a ficha no modo oficial: o [diagnóstico estrito anterior](arena-all-classes-offline-20261126.md) permanece separado.\n\n| Ficha / ID Nimrod | Actor / mundo | Classes oficiais e níveis | Resultado no regulamento |\n|---|---|---|---|\n`;
for(const r of reports)md+=`| ${esc(r.name)} / ${esc(r.characterId)} | ${esc(r.actorId)} / ${esc(r.worldId)} | ${esc(r.classes?.map(c=>`${c.id} ${c.level} (${c.rules})`).join(' / '))} | ${r.status==='adapted-ready'?`Pacote válido: ${r.profile.maxHp} PV, CA ${r.profile.sourceAc}, dano ×${r.profile.damageScale}`:esc(r.reason)} |\n`;
md+=`\nMotor: \`${REGULATION_ENGINE}\`; política: \`${regulationPolicyHash}\`. Foram preservados os IDs oficiais, inclusive entre nomes iguais. O arquivo de origem foi conferido antes e depois; nenhum documento, aprovação, consentimento, duelo persistido ou saldo foi alterado. Os pacotes completos derivados ficam apenas no cache local privado, sem biografias ou descrições de livros.\n`;
await writeFile(markdownOutput,md);await writeFile(jsonOutput,JSON.stringify(result,null,2));
console.log(JSON.stringify({offline:true,counts,simulations:reports.filter(r=>r.status==='adapted-ready').length*6,sourceUnchanged:true,captureSha256:result.captureSha256,policyHash:regulationPolicyHash}));
