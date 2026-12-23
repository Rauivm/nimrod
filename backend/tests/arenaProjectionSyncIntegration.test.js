import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {serializeActor} from '../../foundry-module/nimrod-sync/collector.js';
import {syncRoutes} from '../../foundry-module/foundry-bridge/src/syncRoutes.js';
import {combatSourceHash,eligibleProfile} from '../src/services/arena/characterAdapter.js';
import {automaticCharacterProfile} from '../src/services/arena/automaticApproval.js';
const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection){const u=new URL(connection);if(u.hostname!=='127.0.0.1'||u.port!=='55439'||u.pathname!=='/arena_test')throw Error('Disposable Arena database required.');}
describe.runIf(Boolean(connection))('Foundry projection provenance on actual PostgreSQL and bridge transport',()=>{
  let db,sync,app,bridge,schema;
  const now=Date.now(),id=()=>randomUUID();
  const source=()=>({combatSchema:2,systemId:'dnd5e',systemVersion:'5.3.2',foundryVersion:'14',system:{details:{race:null},abilities:{},attributes:{hp:{max:30}}},items:[],effects:[],statuses:[]});
  const row=async actorId=>(await db.query('SELECT * FROM player_characters WHERE foundry_actor_id=$1',[actorId])).rows[0];
  const push=async data=>{const r=await bridge.inject({method:'POST',url:'/sync',payload:{actors:[data]}});expect(r.statusCode,r.body).toBe(200);};
  beforeAll(async()=>{
    const {default:pg}=await import('pg'),setup=new pg.Client({connectionString:connection});await setup.connect();schema='arena_provenance_'+id().replaceAll('-','');await setup.query('CREATE SCHEMA '+schema);await setup.end();
    const url=new URL(connection);url.searchParams.set('options','-csearch_path='+schema);vi.stubEnv('DATABASE_URL',url.toString());vi.stubEnv('FOUNDRY_API_KEY','synthetic-provenance-key');
    db=await import('../src/db/index.js');await db.runMigrations();sync=await import('../src/services/foundrySync.js');
    app=Fastify();await app.register((await import('../src/routes/foundry.js')).foundryRoutes);
    bridge=Fastify();await bridge.register(syncRoutes,{queue:{add:async(_name,data)=>{
      const r=await app.inject({method:'POST',url:'/foundry/push-actors',headers:{'x-nimrod-key':'synthetic-provenance-key'},payload:data});expect(r.statusCode,r.body).toBe(200);
    }}});
    vi.stubGlobal('game',{world:{id:'official-world'},system:{id:'dnd5e',version:'5.3.2'},version:'14'});
  });
  afterAll(async()=>{await bridge?.close();await app?.close();await db?.pool.end();vi.unstubAllGlobals();vi.unstubAllEnvs();});
  it('preserves first-class evidence and embedded revision through collector → bridge → backend without an Actor write',async()=>{
    const actor={id:id(),name:'Synthetic MC provenance',_stats:{modifiedTime:now-30},system:{details:{originalClass:'class-a',level:4}},
      items:[{type:'class',name:'Fighter',system:{levels:2},_stats:{modifiedTime:now-10},toObject:()=>({_id:'class-a',type:'class',system:{identifier:'fighter',levels:2,source:{rules:'2024'}}})}],effects:[],statuses:new Set()};
    const before=JSON.stringify(actor),serialized=serializeActor(actor);expect(serialized.documentModifiedAt).toBe(now-10);expect(serialized.arenaSource.system.details.originalClass).toBe('class-a');
    await push(serialized);const c=await row(actor.id);expect(c.arena_source).toEqual(serialized.arenaSource);expect(c.foundry_document_modified_at).toBe(String(now-10));expect(c.arena_projection_status).toBe('ready');expect(JSON.stringify(actor)).toBe(before);
    expect(combatSourceHash(serialized.arenaSource,2)).toBe(combatSourceHash({...serialized.arenaSource,system:{...serialized.arenaSource.system,details:{race:null}}},2));
  });
  it('keeps the latest v2 snapshot and blocks approvals when a newer null/legacy projection arrives, then recovers idempotently',async()=>{
    const actorId=id(),s=source(),base={id:actorId,name:'Synthetic duplicate name',worldId:'official-world',level:3,modifiedAt:now+100,documentModifiedAt:now+50,arenaSource:s};
    await push(base);const original=await row(actorId);
    await sync.upsertFoundryActors([{...base,arenaSource:null,modifiedAt:now+200,documentModifiedAt:now+60}]);const stale=await row(actorId);
    expect(stale.arena_source).toEqual(s);expect(stale.arena_projection_status).toBe('awaiting-sync');expect(stale.arena_projection_modified_at).toBe(String(now+50));
    expect(()=>eligibleProfile(stale,null)).toThrow('Aguardando projeção');expect(()=>automaticCharacterProfile(stale)).toThrow('Aguardando projeção');
    const repaired={...base,modifiedAt:now+300,documentModifiedAt:now+60,arenaSource:{...s,system:{...s.system,attributes:{hp:{max:31}}}}};
    await push(repaired);await push(repaired);const current=await row(actorId);expect(current.id).toBe(original.id);expect(current.arena_projection_status).toBe('ready');expect(current.arena_source.system.attributes.hp.max).toBe(31);
    expect((await db.query('SELECT count(*)::int n FROM player_characters WHERE foundry_actor_id=$1',[actorId])).rows[0].n).toBe(1);
  });
  it('rejects out-of-order document revisions even if their observer clock is newer, and orders equal revisions by observation',async()=>{
    const actorId=id(),base={id:actorId,name:'Revision guard',worldId:'official-world',arenaSource:source(),modifiedAt:now+500,documentModifiedAt:now+500};await push(base);
    const old={...base,name:'Stale must not replace',arenaSource:{...source(),items:[{_id:'stale'}]}};
    expect((await sync.upsertFoundryActors([{...old,modifiedAt:now+900,documentModifiedAt:now+400}])).skipped).toBe(1);
    expect((await sync.upsertFoundryActors([{...old,modifiedAt:now+400,documentModifiedAt:now+500}])).skipped).toBe(1);
    expect((await row(actorId)).name).toBe('Revision guard');
  });
  it('preserves same-name actors as distinct IDs and refuses cross-world or worldless overwrite of an existing identity',async()=>{
    const actorId=id(),otherId=id(),base={name:'Same public name',worldId:'official-world',arenaSource:source(),modifiedAt:now+1000,documentModifiedAt:now+1000};
    await push({...base,id:actorId});await push({...base,id:otherId});expect((await row(actorId)).id).not.toBe((await row(otherId)).id);
    expect((await sync.upsertFoundryActors([{...base,id:actorId,worldId:'foreign-world',name:'Wrong world',modifiedAt:now+2000,documentModifiedAt:now+2000}])).skipped).toBe(1);
    expect((await sync.upsertFoundryActors([{...base,id:actorId,worldId:null,name:'Unknown world',modifiedAt:now+2000}])).skipped).toBe(1);
    expect((await row(actorId))).toMatchObject({name:'Same public name',foundry_world_id:'official-world'});
    await sync.upsertFoundryActors([{...base,id:actorId,worldId:null}],{markMissingInactive:true});expect((await row(otherId)).active).toBe(true);
  });
  it('cannot downgrade known document provenance through an old client that still labels its incomplete fields as schema 2',async()=>{
    const actorId=id(),s=source();s.system.details.originalClass='official-first-class';
    const base={id:actorId,name:'Old client guard',worldId:'official-world',arenaSource:s,modifiedAt:now+3000,documentModifiedAt:now+2500};await push(base);
    await push({...base,modifiedAt:now+3100,documentModifiedAt:undefined,arenaSource:{...s,system:{...s.system,details:{race:null}}}});
    const duplicate=await row(actorId);expect(duplicate.arena_projection_status).toBe('ready');expect(duplicate.arena_source).toEqual(s);
    await push({...base,modifiedAt:now+3150,documentModifiedAt:undefined,arenaSource:{...s,system:{...s.system,details:{race:null},attributes:{hp:{max:31}}}}});
    const quarantined=await row(actorId);expect(quarantined.arena_source).toEqual(s);expect(quarantined.arena_projection_status).toBe('awaiting-sync');expect(quarantined.foundry_document_modified_at).toBe(String(now+2500));
    await push({...base,modifiedAt:now+3175,documentModifiedAt:undefined});expect((await row(actorId)).arena_projection_status).toBe('awaiting-sync');
    await push({...base,modifiedAt:now+3200});expect((await row(actorId)).arena_projection_status).toBe('ready');expect((await row(actorId)).id).toBe(quarantined.id);
  });
  it('never creates combats, currency operations or approvals while synchronizing and quarantining',async()=>{
    for(const table of ['arena_matches','arena_registrations','arena_combatants','arena_reward_ledger','arena_currency_operations'])expect((await db.query('SELECT count(*)::int n FROM '+table)).rows[0].n).toBe(0);
  });
});
