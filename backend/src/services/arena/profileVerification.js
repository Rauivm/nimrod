import {createHash} from 'node:crypto';
import {simulate} from './engineDispatcher.js';
import {matchEngineVersion} from './profileValidation.js';
import {canonicalJson} from './canonical.js';
// Pure, reproducible probes. The regular engine is run twice for each seed;
// there is no database, queue, reward, consent, or Foundry mutation here.
export function verifyDeterministicProfile(profile){
  const before=JSON.stringify(profile),snapshots=[{profile,strategy:'aggressive'},{profile,strategy:'balanced'}],engineVersion=matchEngineVersion(snapshots),fingerprints=[];
  for(let n=0;n<3;n++){
    const seed=createHash('sha256').update(`pure-character-validation:${canonicalJson(profile)}:${n}`).digest('hex'),input={snapshots,engineVersion,seed,maxRounds:30};
    const first=JSON.stringify(simulate(input)),second=JSON.stringify(simulate(input));
    if(first!==second||JSON.stringify(profile)!==before)throw Error('Simulação não determinística ou com mutação da projeção.');
    fingerprints.push(createHash('sha256').update(first).digest('hex'));
  }
  return {engineVersion,runs:6,deterministic:true,inputUnchanged:true,fingerprints};
}
