import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {templateCatalog,buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {simulateV2} from '../src/services/arena/v2/engine.js';
if(process.argv[2]!=='--capture-baseline')throw Error('Explicit --capture-baseline required. Never regenerate to hide a regression.');
const output=new URL('../tests/fixtures/arena-v2-fingerprints.json',import.meta.url);
try{await readFile(output);throw Error('A historical baseline already exists; do not overwrite it.');}catch(e){if(e.code!=='ENOENT')throw e;}
const hash=value=>createHash('sha256').update(value).digest('hex');
const models=templateCatalog(),cases=[];
for(let n=0;n<models.length;n++)for(let level=1;level<=20;level++){
  const model=models[n].id,opponent=models[(n+7)%models.length].id,strategies=[['aggressive','defensive'],['balanced','aggressive'],['defensive','balanced']][(n+level)%3];
  const seed=hash(`arena-v2-baseline:${model}:${level}`),snapshots=[model,opponent].map((id,i)=>({profile:buildNpcTemplate(id,level).profile,strategy:strategies[i]}));
  const result=simulateV2({snapshots,seed,maxRounds:20,engineVersion:'arena-2.0.0'});
  cases.push({model,opponent,level,strategies,seed,maxRounds:20,sha256:hash(JSON.stringify(result))});
}
await writeFile(output,JSON.stringify({version:'arena-2.0.0',engineSourceSha256:hash(await readFile(new URL('../src/services/arena/v2/engine.js',import.meta.url))),description:'Captured before shared-core/2024 changes; numerical replay fingerprints of public NPC templates, no player data.',cases}),{flag:'wx'});
console.log(JSON.stringify({goldenCases:cases.length,output:output.pathname}));
