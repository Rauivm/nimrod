// Pure local balance experiment; no DB/network/match/reward persistence.
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {buildRegulationProfile,regulationPolicyHash} from '../src/services/arena/regulation/profile.js';
import {simulateRegulation} from '../src/services/arena/regulation/engine.js';
import {REGULATION_CLASSES,REGULATION_ENGINE,regulationTier} from '../src/services/arena/regulation/constants.js';
const [namespace='calibration-v1',countText='4',levelsText='2,4,6,10,12,16,18,20',output]=process.argv.slice(2),count=Number(countText),levels=levelsText.split(',').map(Number);
if(!Number.isInteger(count)||count<1||count>100||levels.some(n=>!Number.isInteger(n)||n<1||n>20))throw Error('Invalid experiment limits');
const result={namespace,policyHash:regulationPolicyHash,seedsPerPair:count,levels,sideEffects:false,games:0,draws:0,totalRounds:0,tiers:{},byLevel:{}};
const strategies=['balanced','aggressive','defensive'];
for(const level of levels){
  const tier=regulationTier(level),statistics=()=>Object.fromEntries(REGULATION_CLASSES.map(id=>[id,{wins:0,losses:0,draws:0,score:0,games:0}]));
  const rows=result.byLevel[level]=statistics();result.tiers[tier]??=statistics();
  const profiles=Object.fromEntries(REGULATION_CLASSES.map(id=>[id,buildRegulationProfile({name:id,level,classes:[{id,level,rules:'2024',book:'synthetic balance fixture',subclass:'normalized'}],initialClassId:id,origin:{kind:'npc',id:`balance-${id}`}})]));
  for(let i=0;i<12;i++)for(let j=i+1;j<12;j++)for(let n=0;n<count;n++)for(const reverse of [false,true]){
    const ids=reverse?[REGULATION_CLASSES[j],REGULATION_CLASSES[i]]:[REGULATION_CLASSES[i],REGULATION_CLASSES[j]],policies=reverse?[strategies[(n+1)%3],strategies[n%3]]:[strategies[n%3],strategies[(n+1)%3]];
    const seed=createHash('sha256').update(`${namespace}:${level}:${i}:${j}:${n}`).digest('hex'),r=simulateRegulation({snapshots:ids.map((id,slot)=>({profile:profiles[id],strategy:policies[slot]})),engineVersion:REGULATION_ENGINE,seed,maxRounds:50});
    result.games++;result.totalRounds+=r.rounds;if(r.winner===null)result.draws++;
    for(const [slot,id]of ids.entries())for(const row of [rows[id],result.tiers[tier][id]]){row.games++;if(r.winner===null){row.draws++;row.score+=.5;}else if(r.winner===slot){row.wins++;row.score++;}else row.losses++;}
  }
}
for(const section of [result.tiers,result.byLevel])for(const rows of Object.values(section))for(const row of Object.values(rows))row.rate=Math.round(row.score/row.games*10000)/100;
result.meanRounds=result.totalRounds/result.games;result.drawRate=result.draws/result.games;
if(output)await writeFile(output,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({namespace,games:result.games,meanRounds:result.meanRounds,drawRate:result.drawRate,tiers:Object.fromEntries(Object.entries(result.tiers).map(([tier,rows])=>[tier,Object.fromEntries(Object.entries(rows).map(([id,r])=>[id,r.rate]))]))}));
