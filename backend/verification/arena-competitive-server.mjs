// Disposable, loopback-only real API/UI fixture. Uses the existing guarded host.
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {startArenaTestServer} from './arena-server.mjs';
import {measurePower,powerKey} from '../src/services/arena/competitive/power.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {regulationProfileFromCharacter} from '../src/services/arena/regulation/profile.js';
import {DEFAULT_CONFIG} from '../src/services/arena/competitive/config.js';
export async function startCompetitiveTestServer(){
  const server=await startArenaTestServer(),db=await import('../src/db/index.js'),service=await import('../src/services/arena/competitive/service.js');
  let stop=async()=>{};
  try{
    const model=JSON.parse(readFileSync(new URL('./competitive-models/regulation.json',import.meta.url)));
    await service.configureCompetitive(server.gm.id,{...DEFAULT_CONFIG,enabled:true,placements:1},'Disposable UI competition');await service.importPowerModel(server.gm.id,model,'Disposable calibrated model');await service.manageSeason(server.gm.id,{action:'start',name:'Temporada de verificação',reason:'Disposable UI season'});
    const current=(await db.query('SELECT * FROM player_characters WHERE id=$1',[server.regulationCharacter.id])).rows[0];
    const owner=(await db.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'UI competitor','PLAYER') RETURNING *",[randomUUID(),randomUUID()+'@arena.invalid'])).rows[0];
    const opponent=(await db.query("INSERT INTO player_characters(id,user_id,name,level,arena_source,foundry_actor_id,foundry_world_id) VALUES($1,$2,'Rival competitivo da interface',$3,$4,$5,'competitive-ui') RETURNING *",[randomUUID(),owner.id,current.level,JSON.stringify(current.arena_source),randomUUID()])).rows[0];
    for(const character of [current,opponent]){
      const profile=regulationProfileFromCharacter(character),p=await measurePower(profile,'balanced',model,{simulate:async m=>simulate({snapshots:m.snapshots,seed:m.seed,maxRounds:50,engineVersion:m.engine_version})});
      await db.query('INSERT INTO arena_character_power(profile_hash,model_id,power,base_power,samples,uncertainty) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[powerKey(profile,'balanced'),model.id,p.power,p.basePower,p.samples,p.uncertainty]);
    }
    stop=(await import('../src/jobs/arenaCompetitiveWorker.js')).startCompetitiveWorker();
    return {...server,enqueueOpponent:async()=>{await service.enqueueCompetitive(owner.id,{characterId:opponent.id,requestKey:randomUUID(),strategy:'balanced',rulesMode:'regulation',acceptRules:true,acceptPackage:true,acceptNpc:false});await db.query("UPDATE arena_competitive_queue SET created_at=now()-interval '4 minutes' WHERE status='waiting'");await service.driveCompetitiveQueue();},close:async()=>{await stop();await server.close();}};
  }catch(error){await stop();await server.close();throw error;}
}
