import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {buildNpcTemplate,templateCatalog} from '../src/services/arena/npcTemplates.js';
import {fromLegacy} from '../src/services/arena/v2/rules.js';

// This exercises integration and distribution, not substitutes for rule tests.
const models=[...new Map(templateCatalog().map(t=>[t.class,t])).values()];
const strategies=['aggressive','balanced','defensive'],trials=20,rows=[];
const profile=(id,level)=>{const p=buildNpcTemplate(id,level).profile;return p.format===2?p:fromLegacy(p);};
for(let level=1;level<=20;level++)for(const [index,model] of models.entries()){
  let wins=0,losses=0,draws=0,rounds=0,events=0,damage=0;
  for(let trial=0;trial<trials;trial++){
    const opponent=models[(index+trial)%models.length],left=trial%2;
    const snapshots=[{profile:profile(model.id,level),strategy:strategies[trial%3]},{profile:profile(opponent.id,level),strategy:strategies[(trial+1)%3]}];
    if(left)snapshots.reverse();
    const input={snapshots,engineVersion:'arena-2.0.0',maxRounds:100,seed:createHash('sha256').update(`nimrod-arena-v2-matrix:${level}:${model.id}:${opponent.id}:${trial}`).digest('hex')};
    const before=JSON.stringify(input);let result;try{result=simulate(input);}catch(error){error.message=`${model.id} vs ${opponent.id}, level ${level}, trial ${trial}: ${error.message}`;throw error;}
    assert.equal(JSON.stringify(input),before,'Simulation mutated its snapshot');
    assert(result.rounds>=1&&result.rounds<=100);
    assert(result.remainingHp.every(Number.isFinite));assert(result.remainingHp.every(n=>n>=0));
    assert(result.events.every((e,i)=>e.sequence===i),'Audit order');
    if(trial===0)assert.deepEqual(simulate(input),result,'Deterministic replay');
    wins+=+(result.winner===left);losses+=+(result.winner!=null&&result.winner!==left);draws+=+(result.winner==null);rounds+=result.rounds;events+=result.events.length;
    damage+=result.events.filter(e=>e.type==='damage').reduce((n,e)=>n+e.damage,0);
  }
  rows.push({class:model.class,level,trials,wins,losses,draws,meanRounds:rounds/trials,meanEvents:events/trials,meanTotalDamage:damage/trials});
}
const output=new URL('../../docs/verification/arena-v2-matrix-20261029.json',import.meta.url);await mkdir(new URL('./',output),{recursive:true});
await writeFile(output,JSON.stringify({engine:'arena-2.0.0',rules:'SRD-5.1-2014',seedScheme:'SHA256(nimrod-arena-v2-matrix:level:model:opponent:trial)',matches:rows.length*trials,replayed:rows.length,classes:models.map(m=>m.class),levels:[1,20],note:'Controlled-seed integration exercise; not a class balance guarantee or substitute for rule tests.',rows},null,2)+'\n');
console.log(JSON.stringify({matches:rows.length*trials,replayed:rows.length,rows:rows.length,output:output.pathname}));
