import { randomUUID } from 'node:crypto';
import {runSimulation} from '../services/arena/simulationRunner.js';
export {runSimulation} from '../services/arena/simulationRunner.js';
import { transaction } from '../db/index.js';
import { finishMatch, cancelUnpaidMatch } from '../services/arena/arenaService.js';
import { rejectedPaymentMatches } from '../services/arena/currencyService.js';
import {finalizeMatchImages} from '../services/arena/mediaService.js';
import {driveTournaments} from '../services/arena/tournamentService.js';

export async function claimMatch() {
  return transaction(async db=> {
    const row=(await db.query(`SELECT * FROM arena_matches m WHERE (status='queued'
      OR (status='running' AND leased_until<now())) AND NOT EXISTS
      (SELECT 1 FROM arena_currency_operations o WHERE o.match_id=m.id AND o.kind='entry' AND o.status<>'applied')
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`)).rows[0];
    if(!row) return null;
    return (await db.query(`UPDATE arena_matches SET status='running',attempts=attempts+1,lease=$2,
      leased_until=now()+interval '60 seconds',started_at=COALESCE(started_at,now()) WHERE id=$1 RETURNING *`,[row.id,randomUUID()])).rows[0];
  });
}

export async function processNextMatch() {
  for(const blocked of await rejectedPaymentMatches()) await cancelUnpaidMatch(blocked.id);
  const match=await claimMatch(); if(!match) return false;
  const start=performance.now(); let result=null,error=null;
  try {
    if(match.attempts>3) throw new Error('Execução interrompida repetidamente; inscrição estornada.');
    await finalizeMatchImages(match.snapshots);
    result=await runSimulation(match);
  } catch(e) { error=e.message; }
  await finishMatch(match.id,match.lease,result,error,Math.round(performance.now()-start));
  return true;
}

export function startArenaWorker(log=console) {
  let stopped=false,timer,inFlight;
  const tick=async()=> {
    if(stopped) return;
    inFlight=(async()=>{
      try{await driveTournaments();}catch(error){log.error(error,'Tournament progression remains pending for retry.');}
      if(stopped)return [];
      return Promise.allSettled([processNextMatch(),processNextMatch()]);
    })();
    for(const result of await inFlight) if(result.status==='rejected') log.error(result.reason,'Arena worker failure; durable lease will recover.');
    if(!stopped) timer=setTimeout(tick,500);
  };
  void tick();
  return async()=> { stopped=true; clearTimeout(timer); await inFlight; };
}
