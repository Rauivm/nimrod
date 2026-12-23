import {Worker} from 'node:worker_threads';
// Shared bounded worker; calibration never calls claimMatch or finishMatch.
export function runSimulation(match){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./simulationThread.js',import.meta.url),{workerData:{snapshots:match.snapshots,seed:match.seed,maxRounds:match.settings.maxRounds,engineVersion:match.engine_version},resourceLimits:{maxOldGenerationSizeMb:64},execArgv:[]});
    let settled=false;
    const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);void worker.terminate();error?reject(error):resolve(value);};
    const timer=setTimeout(()=>finish(new Error('Tempo máximo de execução excedido.')),30000);
    worker.once('message',value=>finish(null,value));worker.once('error',error=>finish(error));worker.once('exit',code=>{if(!settled)finish(new Error(`Worker encerrado sem resultado (${code}).`));});
  });
}
