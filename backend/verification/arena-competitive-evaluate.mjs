// Independent, deterministic all-class holdout. No database or player mutation.
import {readFileSync,writeFileSync} from 'node:fs';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {buildNpc2024,NPC_TEMPLATES_2024} from '../src/services/arena/rules2024/npcTemplates.js';
import {buildRegulationProfile} from '../src/services/arena/regulation/profile.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {measurePower} from '../src/services/arena/competitive/power.js';
import {competitiveEngineVersion} from '../src/services/arena/competitive/versions.js';
import {sourceHash} from '../src/services/arena/canonical.js';
import {expected,pairing} from '../src/services/arena/competitive/math.js';
import {DEFAULT_CONFIG} from '../src/services/arena/competitive/config.js';
const templates={fighter:'fighter-bulwark',barbarian:'barbarian-berserker',rogue:'rogue-duelist',monk:'monk-openhand',wizard:'wizard-evoker',cleric:'cleric-life',paladin:'paladin-devotion',ranger:'ranger-hunter',bard:'bard-lore',sorcerer:'sorcerer-draconic',warlock:'warlock-fiend',druid:'druid-arctic'};
const direct=async m=>simulate({snapshots:m.snapshots,seed:m.seed,maxRounds:m.settings.maxRounds,engineVersion:m.engine_version});
const report={version:'competitive-independent-audit-1',seed:'nimrod-independent-20261128',productionWrites:0,modes:[]};
for(const mode of ['2014','2024','regulation']){
  const model=JSON.parse(readFileSync(new URL('./competitive-models/'+mode+'.json',import.meta.url))),profiles=[],powers=[];
  for(const level of [1,5,11,17,20])for(const id of Object.keys(templates)){
    const profile=mode==='2014'?buildNpcTemplate(templates[id],level).profile:mode==='2024'?buildNpc2024(NPC_TEMPLATES_2024.find(t=>t.class===id).id,level).profile:buildRegulationProfile({name:'Auditoria '+id+' '+level,level,classes:[{id,level,rules:'2024',book:'Arena independent audit',subclass:''}],initialClassId:id,origin:{kind:'npc',id:'audit-'+id+'-'+level}});
    profiles.push(profile);powers.push(await measurePower(profile,'balanced',model,{simulate:direct}));
  }
  let sum=0,acceptedSum=0,accepted=0,crossLevel=0;
  const byClass={};
  for(let n=0;n<600;n++){
    const a=n%profiles.length,b=(a+1+Math.floor(n/profiles.length)*7)%profiles.length;
    const snapshots=[profiles[a],profiles[b]].map(profile=>({profile,strategy:'balanced'}));
    const result=await direct({snapshots,seed:sourceHash({seed:report.seed,mode,n}),engine_version:competitiveEngineVersion(snapshots),settings:{maxRounds:50}});
    const score=result.winner===null?.5:result.winner===0?1:0;
    const ca={rating:powers[a].power,deviation:350,volatility:.06,level:profiles[a].level,rules:profiles[a].rules,engine:model.definition.engine},cb={...ca,rating:powers[b].power,level:profiles[b].level};
    const p=expected(ca,cb),error=(p-score)**2;sum+=error;
    if(pairing(ca,cb,180,DEFAULT_CONFIG).allowed){accepted++;acceptedSum+=error;if(ca.level!==cb.level)crossLevel++;}
    const id=profiles[a].class;const bucket=byClass[id]??={games:0,wins:0,draws:0};bucket.games++;bucket.wins+=score===1;bucket.draws+=score===.5;
  }
  const summary={mode,modelId:model.id,profiles:profiles.length,classes:Object.keys(templates).length,levels:[1,5,11,17,20],powerSimulations:powers.reduce((n,p)=>n+p.samples,0),holdoutGames:600,brier:sum/600,acceptedPairs:accepted,acceptedBrier:accepted?acceptedSum/accepted:null,crossLevelAccepted:crossLevel,byClass};report.modes.push(summary);console.log(JSON.stringify(summary));
}
writeFileSync(new URL('../../docs/verification/arena-competitive-simulation-20261128.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
