import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {simulate} from '../src/services/arena/engine.js';
import {STRATEGIES} from '../src/services/arena/catalog.js';
import {profile} from '../tests/arenaFixtures.js';

const trials=1000,rows=[];
for(const level of [1,2])for(const left of STRATEGIES)for(const right of STRATEGIES){
  const p=profile({level,maxHp:level===1?12:20}),snapshots=[{profile:p,strategy:left},{profile:p,strategy:right}];
  let wins=0,draws=0,rounds=0,damage=0,attacks=0,criticals=0,firstWins=0,secondWind=0,actionSurge=0,healing=0,surgeDamage=0;
  for(let i=0;i<trials;i++){
    const seed=createHash('sha256').update(`nimrod-arena-balance-v1:${level}:${left}:${right}:${i}`).digest('hex');
    const result=simulate({snapshots,seed});
    wins+=+(result.winner===0);draws+=+(result.winner===null);rounds+=result.rounds;firstWins+=+(result.winner===result.order[0]);
    for(const [index,e] of result.events.entries()){
      if(e.type==='attack'){damage+=e.damage;attacks++;criticals+=+e.critical;}
      if(e.type==='second-wind'){secondWind++;healing+=e.healed;}
      if(e.type==='action-surge'){actionSurge++;surgeDamage+=result.events[index+1].damage;}
    }
  }
  rows.push({level,left,right,trials,leftWinPercent:100*wins/trials,drawPercent:100*draws/trials,meanRounds:rounds/trials,meanTotalDamage:damage/trials,criticalPercent:100*criticals/attacks,initiativeWinPercent:100*firstWins/(trials-draws),meanSecondWindUses:secondWind/trials,meanHealing:healing/trials,meanActionSurgeUses:actionSurge/trials,meanSurgeDamage:surgeDamage/trials});
}
const file=new URL('../../docs/arena-balance.json',import.meta.url);
await writeFile(file,JSON.stringify({engine:'arena-1.0.0',seedScheme:'SHA256(nimrod-arena-balance-v1:level:left:right:index)',totalMatches:rows.length*trials,rows},null,2)+'\n');
console.table(rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='number'?Number(v.toFixed(2)):v]))));
for(const r of rows.filter(r=>r.left===r.right))if(r.leftWinPercent<43 || r.leftWinPercent>57)throw new Error(`Mirror distortion detected at level ${r.level} ${r.left}`);
