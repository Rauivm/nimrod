// Offline only: no database import, no matches, rewards, standings or players.
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {calibrateModel} from '../src/services/arena/competitive/power.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
const out=resolve(args.out||'verification/competitive-models'),games=Number(args.games||1200);
mkdirSync(out,{recursive:true});
const summary=[];
for(const mode of args.mode?[args.mode]:['2014','2024','regulation']){
  const model=await calibrateModel(mode,{games,simulate:async m=>simulate({snapshots:m.snapshots,seed:m.seed,maxRounds:m.settings.maxRounds,engineVersion:m.engine_version}),onProgress:console.log});
  writeFileSync(resolve(out,mode+'.json'),JSON.stringify(model,null,2)+'\n');
  summary.push({mode,id:model.id,engine:model.definition.engine,games:model.definition.games,brier:model.definition.brier,holdout:model.definition.holdout});
}
writeFileSync(resolve(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary));
