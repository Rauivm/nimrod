import {sourceHash} from '../canonical.js';
import {validateCombatProfile} from '../profileValidation.js';
import {buildNpcTemplate} from '../npcTemplates.js';
import {buildNpc2024,NPC_TEMPLATES_2024} from '../rules2024/npcTemplates.js';
import {buildRegulationProfile} from '../regulation/profile.js';
import {runSimulation} from '../simulationRunner.js';
import {logistic,SCALE,clamp} from './math.js';
import {arenaError} from '../catalog.js';
import {competitiveEngineVersion} from './versions.js';
export const POWER_VERSION='engine-anchors-bt-1.0.0';
export const powerKey=(profile,strategy)=>{
  const mechanical=structuredClone(profile);delete mechanical.name;
  if(mechanical.identity){delete mechanical.identity.name;delete mechanical.identity.origin;}
  if(mechanical.combat)delete mechanical.combat.name;
  delete mechanical.sourceFingerprint;
  return sourceHash({profile:mechanical,strategy,version:POWER_VERSION});
};
const anchorClasses=['fighter','wizard','cleric'];
const templates={fighter:'fighter-bulwark',wizard:'wizard-evoker',cleric:'cleric-life'};
export function referenceProfiles(mode){
  return Array.from({length:20},(_,i)=>i+1).flatMap(level=>anchorClasses.map(classId=>{
    if(mode==='regulation')return buildRegulationProfile({name:`Referência ${classId} ${level}`,level,classes:[{id:classId,level,rules:'2024',book:'Arena calibration',subclass:''}],initialClassId:classId,origin:{kind:'npc',id:`reference-${classId}-${level}`}});
    if(mode==='2024')return buildNpc2024(NPC_TEMPLATES_2024.find(t=>t.class===classId).id,level).profile;
    if(mode==='2014')return buildNpcTemplate(templates[classId],level).profile;
    throw arenaError('Conjunto de calibração inválido.');
  }));
}
export function fitBradleyTerry(size,games){
  // Logistic likelihood, weak centered Gaussian prior; never adds a second
  // level/HP/DPR bonus on top of the strength already measured by simulation.
  const ratings=Array(size).fill(1500);
  for(let iteration=0;iteration<120;iteration++){
    const gradient=ratings.map(r=>-(r-1500)/2000**2),information=Array(size).fill(1/2000**2);
    for(const {a,b,score} of games){const p=logistic(ratings[a]-ratings[b]),d=(score-p)/SCALE,h=p*(1-p)/SCALE**2;gradient[a]+=d;gradient[b]-=d;information[a]+=h;information[b]+=h;}
    for(let j=0;j<size;j++)ratings[j]+=clamp(.35*gradient[j]/information[j],-60,60);
    const mean=ratings.reduce((a,b)=>a+b)/size;for(let j=0;j<size;j++)ratings[j]-=mean-1500;
  }
  return ratings;
}
export async function calibrateModel(mode,{games=1200,seed='nimrod-power-v1',simulate=runSimulation,onProgress=()=>{}}={}){
  if(!Number.isInteger(games)||games<120||games>20000)throw arenaError('Use entre 120 e 20000 simulações.');
  const profiles=referenceProfiles(mode),engine=competitiveEngineVersion(profiles.slice(0,2).map(profile=>({profile}))),observations=[];
  for(let n=0;n<games;n++){
    const a=n%profiles.length,step=1+(Math.floor(n/profiles.length)%Math.min(15,profiles.length-1)),b=(a+step)%profiles.length,swap=Math.floor(n/profiles.length)%2;
    const snapshots=(swap?[profiles[b],profiles[a]]:[profiles[a],profiles[b]]).map(profile=>({profile,strategy:'balanced'}));
    const r=await simulate({snapshots,seed:sourceHash({seed,n,mode}),settings:{maxRounds:50},engine_version:engine});
    observations.push({a,b,score:r.winner===null?.5:r.winner===swap?1:0});
    if(n%100===0)onProgress({mode,completed:n+1,total:games});
  }
  const train=observations.filter((_,i)=>i%5!==0),holdout=observations.filter((_,i)=>i%5===0),ratings=fitBradleyTerry(profiles.length,train);
  const brier=holdout.reduce((sum,g)=>sum+(logistic(ratings[g.a]-ratings[g.b])-g.score)**2,0)/holdout.length;
  const definition={version:POWER_VERSION,mode,engine,rules:profiles[0].rules,seed,games,brier,holdout:holdout.length,anchors:profiles.map((profile,i)=>({profile,rating:ratings[i]}))};
  return {id:sourceHash(definition),definition};
}
export function checkedModel(model){
  const d=model?.definition;
  if(!d||sourceHash(d)!==model.id||d.version!==POWER_VERSION||!['regulation','2014','2024'].includes(d.mode)||!Number.isFinite(d.brier)||d.brier>.30||d.games<120||d.anchors?.length!==60)throw arenaError('Modelo ausente, não calibrado ou incompatível.');
  for(const a of d.anchors){validateCombatProfile(a.profile);if(!Number.isFinite(a.rating)||a.profile.rules!==d.rules||competitiveEngineVersion([{profile:a.profile}])!==d.engine)throw arenaError('Referência incompatível com o motor atual.');}
  return model;
}
export async function measurePower(profile,strategy,model,{simulate=runSimulation}={}){
  checkedModel(model);const d=model.definition;
  if(profile.rules!==d.rules||competitiveEngineVersion([{profile}])!==d.engine)throw arenaError('Sem modelo calibrado para esta versão do motor.',409);
  const references=d.anchors.filter(a=>Math.abs(a.profile.level-profile.level)<=1),observations=[];
  for(const [i,anchor] of references.entries())for(let swap=0;swap<2;swap++){
    const snapshots=[{profile,strategy},{profile:anchor.profile,strategy:'balanced'}];if(swap)snapshots.reverse();
    const r=await simulate({snapshots,seed:sourceHash({key:powerKey(profile,strategy),model:model.id,i,swap}),settings:{maxRounds:50},engine_version:d.engine});
    observations.push({rating:anchor.rating,score:r.winner===null?.5:r.winner===swap?1:0});
  }
  const same=d.anchors.filter(a=>a.profile.level===profile.level),base=same.reduce((sum,a)=>sum+a.rating,0)/same.length;
  let power=base,information=0;
  for(let n=0;n<50;n++){
    let gradient=-(power-base)/500**2;information=1/500**2;
    for(const o of observations){const p=logistic(power-o.rating);gradient+=(o.score-p)/SCALE;information+=p*(1-p)/SCALE**2;}
    power+=clamp(gradient/information,-100,100);
  }
  return {power,basePower:base,sheetPower:power-base,samples:observations.length,uncertainty:Math.sqrt(1/information)};
}
