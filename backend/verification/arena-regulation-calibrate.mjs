// Explicit local draft calibration. Never run against a published rules version.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
if(process.argv[2]!=='--apply-draft')throw Error('Explicit --apply-draft is required; never alter published coefficients.');
const root=fileURLToPath(new URL('../',import.meta.url)),coeff=fileURLToPath(new URL('../src/services/arena/regulation/balance-v1.json',import.meta.url)),cache=fileURLToPath(new URL('../../node_modules/.cache/arena-regulation-20261126/',import.meta.url));mkdirSync(cache,{recursive:true});
for(let n=0;n<5;n++){
  const weights=JSON.parse(readFileSync(coeff,'utf8')),snapshot=path.join(cache,`calibration-${n}-weights.json`),output=path.join(cache,`calibration-${n}.json`);writeFileSync(snapshot,JSON.stringify(weights,null,2)+'\n');
  const child=spawnSync(process.execPath,['verification/arena-regulation-balance.mjs','calibration-draft-v3','6','2,4,6,10,12,16,18,20',output],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024});if(child.status!==0)throw Error(child.stderr||child.stdout);
  const result=JSON.parse(readFileSync(output,'utf8'));console.log(JSON.stringify({iteration:n,games:result.games,meanRounds:result.meanRounds,drawRate:result.drawRate,ranges:Object.fromEntries(Object.entries(result.tiers).map(([t,rows])=>[t,[Math.min(...Object.values(rows).map(r=>r.rate)),Math.max(...Object.values(rows).map(r=>r.rate))]]))}));
  if(n===4)break;
  for(const [tier,rows]of Object.entries(result.tiers)){
    const t=Number(tier),values=Object.fromEntries(Object.entries(rows).map(([id,r])=>[id,weights[id][t]*Math.exp((.5-r.rate/100)*1.8)])),mean=Math.exp(Object.values(values).reduce((n,v)=>n+Math.log(v),0)/12);
    for(const [id,v]of Object.entries(values))weights[id][t]=Math.round(Math.max(.25,Math.min(4,v/mean))*1000)/1000;
  }
  writeFileSync(coeff,JSON.stringify(weights,null,2)+'\n');
}
