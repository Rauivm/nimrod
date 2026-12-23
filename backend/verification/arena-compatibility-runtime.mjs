// Pure verification inside the release image. No database or network access.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {adapt2024} from '../src/services/arena/rules2024/characterAdapter.js';
import {verifyDeterministicProfile} from '../src/services/arena/profileVerification.js';
import {classProgression2024} from '../src/services/arena/rules2024/progression.js';
const fixtureRoot=process.argv[2]||new URL('../tests/fixtures/',import.meta.url);
const read=name=>JSON.parse(readFileSync(new URL(name,typeof fixtureRoot==='string'?'file://'+fixtureRoot.replace(/\/$/,'')+'/':fixtureRoot),'utf8'));
const historical=read('arena-v2-fingerprints.json');assert.equal(historical.cases.length,520);
for(const c of historical.cases){
  const snapshots=[c.model,c.opponent].map((id,i)=>({profile:buildNpcTemplate(id,c.level).profile,strategy:c.strategies[i]})),before=JSON.stringify(snapshots);
  const result=simulate({snapshots,seed:c.seed,maxRounds:c.maxRounds,engineVersion:historical.version});
  assert.equal(createHash('sha256').update(JSON.stringify(result)).digest('hex'),c.sha256,c.model+' '+c.level);assert.equal(JSON.stringify(snapshots),before);
}
const corpus=read('arena-corpus-20261030.json').characters;
for(const index of [6,37]){
  const c=corpus[index],before=JSON.stringify(c),weapon=index===6?'greataxe':'quarterstaff',item=id=>c.arena_source.items.find(i=>i.system.identifier===id)._id;
  const p=adapt2024(c,{weaponItemId:item(weapon),twoHanded:true,...(index===6?{masteries:['shortbow','javelin','greataxe'],alternativeItemIds:['shortbow','javelin'].map(item)}:{})});
  assert.equal(p.maxHp,index===6?37:17);assert.equal(p.sourceAc,index===6?17:15);assert.equal(verifyDeterministicProfile(p).runs,6);assert.equal(JSON.stringify(c),before);
}
for(let level=1;level<=20;level++){
  const profile=buildNpcTemplate('fighter-champion-2024',level).profile;assert.equal(profile.level,level);assert.equal(verifyDeterministicProfile(profile).runs,6);
}
const multi=classProgression2024([{id:'fighter',rules:'2024',level:2},{id:'monk',rules:'2024',level:2}],{primaryClassId:'fighter',abilities:{str:16,dex:16,wis:14}});assert.equal(multi.level,4);assert.equal(multi.resources.focus,2);assert.equal(multi.resources['second-wind'],2);
console.log(JSON.stringify({historicalExactReplays:520,originalMechanicalProfiles:2,modernNpcLevels:20,multiclassProgression:true,databaseAccess:false,sideEffects:false}));
