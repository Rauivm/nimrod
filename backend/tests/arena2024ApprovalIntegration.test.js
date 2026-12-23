import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {serializeActor} from '../../foundry-module/nimrod-sync/collector.js';
import {syncRoutes} from '../../foundry-module/foundry-bridge/src/syncRoutes.js';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection){const u=new URL(connection);if(u.hostname!=='127.0.0.1'||u.port!=='55439'||u.pathname!=='/arena_test')throw Error('Disposable Arena database required.');}
describe.runIf(Boolean(connection))('2024 automatic approval with strict source, persisted GM choices, real transport and PostgreSQL',()=>{
  let db,app,bridge,gm,player,c,selection;
  const request=(user,method,url,payload)=>app.inject({method,url,payload,headers:{'x-test-user':user?.id||''}});
  beforeAll(async()=>{
    const {default:pg}=await import('pg'),setup=new pg.Client({connectionString:connection});await setup.connect();const schema='arena_2024_'+randomUUID().replaceAll('-','');await setup.query('CREATE SCHEMA '+schema);await setup.end();
    const url=new URL(connection);url.searchParams.set('options','-csearch_path='+schema);vi.stubEnv('DATABASE_URL',url.toString());vi.stubEnv('FOUNDRY_API_KEY','synthetic-2024-source-key');
    db=await import('../src/db/index.js');await db.runMigrations();
    const user=async role=>(await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *',[randomUUID(),randomUUID()+'@arena.invalid','Synthetic 2024 approval',role])).rows[0];gm=await user('GM');player=await user('PLAYER');
    app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e.statusCode||500).send({error:e.message}));app.addHook('preHandler',async r=>{r.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[r.headers['x-test-user']||''])).rows[0];});
    await app.register((await import('../src/routes/arena.js')).arenaRoutes);await app.register((await import('../src/routes/foundry.js')).foundryRoutes);
    bridge=Fastify();await bridge.register(syncRoutes,{queue:{add:async(_name,data)=>{
      const response=await app.inject({method:'POST',url:'/foundry/push-actors',headers:{'x-nimrod-key':'synthetic-2024-source-key'},payload:data});expect(response.statusCode,response.body).toBe(200);
    }}});
    vi.stubGlobal('game',{world:{id:'test-world-2024'},system:{id:'dnd5e',version:'5.3.2'},version:'14'});
    const source=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters[6].arena_source;
    const actor={id:randomUUID(),name:'Synthetic 2024 original source',system:structuredClone(source.system),flags:{dnd5e:source.combatFlags},items:source.items.map(i=>({...i,toObject:()=>structuredClone(i)})),effects:[],statuses:new Set()};
    const before=JSON.stringify(actor),pushed=await bridge.inject({method:'POST',url:'/sync',payload:{actors:[serializeActor(actor)]}});expect(pushed.statusCode,pushed.body).toBe(200);expect(JSON.stringify(actor)).toBe(before);
    c=(await db.query('UPDATE player_characters SET user_id=$1 WHERE foundry_actor_id=$2 RETURNING *',[player.id,actor.id])).rows[0];
    selection={weaponItemId:source.items.find(i=>i.system.identifier==='greataxe')._id,twoHanded:true,masteries:['shortbow','javelin','greataxe'],alternativeItemIds:source.items.filter(i=>['shortbow','javelin'].includes(i.system.identifier)).map(i=>i._id)};
  });
  afterAll(async()=>{await bridge?.close();await app?.close();await db?.pool.end();vi.unstubAllGlobals();vi.unstubAllEnvs();});
  it('requires GM choices and ownership/GM authorization; viewing cannot invent unrecorded choices',async()=>{
    const overview=await request(player,'GET','/arena');expect(overview.statusCode,overview.body).toBe(200);expect(overview.json().characters.find(x=>x.id===c.id).profile).toBeNull();
    expect((await db.query('SELECT 1 FROM arena_combatants')).rowCount).toBe(0);
    expect((await request(player,'POST',`/arena/admin/characters/${c.id}/choices`,selection)).statusCode).toBe(403);
    expect((await request(player,'GET',`/arena/admin/characters/${c.id}/validation`)).statusCode).toBe(403);
    expect((await request(gm,'POST',`/arena/admin/characters/${c.id}/choices`,{...selection,forceApprove:true})).statusCode).toBe(400);
  });
  it('persists only Nimrod choices with GM attribution, automatically approves after full validation and preserves the Foundry projection',async()=>{
    const response=await request(gm,'POST',`/arena/admin/characters/${c.id}/choices`,selection);expect(response.statusCode,response.body).toBe(200);expect(response.json()).toMatchObject({status:'ready',validation:{deterministic:true,runs:6}});
    const review=(await db.query('SELECT * FROM arena_character_choices WHERE character_id=$1',[c.id])).rows[0];expect(review).toMatchObject({confirmed_by:gm.id,confirmation_channel:'nimrod-gm',foundry_actor_id:c.foundry_actor_id,foundry_world_id:c.foundry_world_id});
    expect((await db.query('SELECT 1 FROM arena_combatants')).rowCount).toBe(0);
    const overview=await request(player,'GET','/arena');expect(overview.statusCode,overview.body).toBe(200);expect(overview.json().characters.find(x=>x.id===c.id)).toMatchObject({reason:null,profile:{format:3,maxHp:37,sourceAc:17,weapon:'greataxe'}});
    const approval=(await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0];expect(approval).toMatchObject({approval_mode:'automatic',approved_by:null,validation:{deterministic:true,engineVersion:'arena-3.1.0'}});
    expect((await db.query('SELECT arena_source FROM player_characters WHERE id=$1',[c.id])).rows[0].arena_source).toEqual(c.arena_source);
    await request(player,'GET','/arena');expect((await db.query('SELECT approved_at FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0].approved_at).toEqual(approval.approved_at);
  });
  it('revalidates with pure SELECTs and memory simulations; new choices invalidate the prior proof without deleting reputation',async()=>{
    const before=(await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0];
    const validation=await request(gm,'GET',`/arena/admin/characters/${c.id}/validation`);expect(validation.statusCode,validation.body).toBe(200);expect(validation.json()).toMatchObject({status:'ready',simulation:{runs:6}});
    expect((await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0]).toEqual(before);
    await db.query('UPDATE arena_combatants SET reputation=11 WHERE character_id=$1',[c.id]);
    const bow=c.arena_source.items.find(i=>i.system.identifier==='shortbow')._id;
    const changed=await request(gm,'POST',`/arena/admin/characters/${c.id}/choices`,{...selection,weaponItemId:bow,alternativeItemIds:[]});expect(changed.statusCode,changed.body).toBe(200);
    expect((await db.query('SELECT validation,reputation FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0]).toEqual({validation:null,reputation:11});
    const overview=await request(player,'GET','/arena');expect(overview.json().characters.find(x=>x.id===c.id).profile.weapon).toBe('shortbow');expect((await db.query('SELECT reputation FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0].reputation).toBe(11);
  });
  it('does not create matches, consent, currency operations, rewards, or history as a side effect of validation',async()=>{
    for(const table of ['arena_matches','arena_registrations','arena_currency_operations','arena_reward_ledger'])expect((await db.query('SELECT count(*)::int n FROM '+table)).rows[0].n).toBe(0);
    const admin=await request(gm,'GET','/arena/admin');expect(admin.statusCode,admin.body).toBe(200);expect(admin.json().characters.find(x=>x.id===c.id)).toMatchObject({foundry_actor_id:c.foundry_actor_id,foundry_world_id:c.foundry_world_id,verification:{status:'ready'}});
  });
  it('pairs a validated 2024 source only with a same-level 2024 NPC and the real local worker settles the versioned result',async()=>{
    // Match execution is restricted to this guarded disposable schema. The
    // production site, economy, official sheets and existing history are absent.
    const settings=(await db.query('SELECT config FROM arena_settings WHERE id=TRUE')).rows[0].config;
    await db.query('UPDATE arena_settings SET config=$1 WHERE id=TRUE',[JSON.stringify({...settings,currencyMode:'nimrod',entryGold:0,winGold:0,winXp:0,winReputation:0,lossReputation:0,items:[]})]);
    const create=async(templateId,level)=>{
      const npc=buildNpcTemplate(templateId,level),response=await request(gm,'POST','/arena/admin/npcs',{name:npc.name,profile:npc.profile,strategy:npc.strategy,active:true,categories:npc.categories});expect(response.statusCode,response.body).toBe(200);return response.json();
    };
    await create('fighter-bulwark',3);await create('fighter-champion-2024',2);const correct=await create('fighter-champion-2024',3);
    const overview=await request(player,'GET','/arena'),enrolled=await request(player,'POST','/arena/matches',{characterId:c.id,strategy:'balanced',requestKey:randomUUID(),quoteHash:overview.json().quoteHash});expect(enrolled.statusCode,enrolled.body).toBe(202);
    const match=enrolled.json();expect(match).toMatchObject({level:3,engine_version:'arena-3.1.0',rules_version:'SRD-5.2.1-2024'});expect(match.snapshots[1].npcId).toBe(correct.id);
    const worker=await import('../src/jobs/arenaWorker.js');expect(await worker.processNextMatch()).toBe(true);
    const completed=(await db.query('SELECT * FROM arena_matches WHERE id=$1',[match.id])).rows[0];expect(completed.status).toBe('completed');expect(completed.result).toMatchObject({engineVersion:'arena-3.1.0',rulesVersion:'SRD-5.2.1-2024'});
    expect((await db.query('SELECT 1 FROM arena_match_events WHERE match_id=$1',[match.id])).rowCount).toBeGreaterThan(0);
  });
  it('pairs two independently approved 2024 characters only after the opponent gives explicit consent, preserving independent Actor IDs',async()=>{
    const owner=(await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,\'PLAYER\') RETURNING *',[randomUUID(),randomUUID()+'@arena.invalid','Synthetic opponent'])).rows[0];
    const other=(await db.query(`INSERT INTO player_characters(id,user_id,name,level,arena_source,foundry_actor_id,foundry_world_id,active)
      VALUES($1,$2,$3,$4,$5,$6,$7,TRUE) RETURNING *`,[randomUUID(),owner.id,c.name,c.level,JSON.stringify(c.arena_source),randomUUID(),c.foundry_world_id])).rows[0];
    const choices=await request(gm,'POST',`/arena/admin/characters/${other.id}/choices`,selection);expect(choices.statusCode,choices.body).toBe(200);
    const view=await request(owner,'GET','/arena'),consent=await request(owner,'POST','/arena/consent',{characterId:other.id,strategy:'balanced',active:true,quoteHash:view.json().quoteHash});expect(consent.statusCode,consent.body).toBe(200);
    const own=await request(player,'GET','/arena'),response=await request(player,'POST','/arena/matches',{characterId:c.id,strategy:'balanced',requestKey:randomUUID(),quoteHash:own.json().quoteHash});expect(response.statusCode,response.body).toBe(202);
    const match=response.json();expect(match.snapshots[1].characterId).toBe(other.id);expect(match.snapshots.every(s=>s.profile.format===3)).toBe(true);
    expect((await db.query('SELECT foundry_actor_id FROM player_characters WHERE id=$1',[c.id])).rows[0].foundry_actor_id).not.toBe(other.foundry_actor_id);
    const worker=await import('../src/jobs/arenaWorker.js');expect(await worker.processNextMatch()).toBe(true);expect((await db.query('SELECT status FROM arena_matches WHERE id=$1',[match.id])).rows[0].status).toBe('completed');
  });
  it('extends the choice constraint to the new engine while retaining legacy choices and rejecting null/unknown versions',async()=>{
    const original=(await db.query('SELECT selection FROM arena_character_choices WHERE character_id=$1',[c.id])).rows[0].selection;
    try{
      for(const engineVersion of ['arena-3.0.0','arena-3.1.0']){await db.query('UPDATE arena_character_choices SET selection=$1 WHERE character_id=$2',[JSON.stringify({...original,engineVersion}),c.id]);expect((await db.query('SELECT selection FROM arena_character_choices WHERE character_id=$1',[c.id])).rows[0].selection.engineVersion).toBe(engineVersion);}
      for(const bad of [{...original,engineVersion:'arena-9.0.0'},{...original,rules:'SRD-5.1-2014'},{...original,engineVersion:null},{...original,rules:null},{},[]])await expect(db.query('UPDATE arena_character_choices SET selection=$1 WHERE character_id=$2',[JSON.stringify(bad),c.id])).rejects.toMatchObject({code:'23514'});
    }finally{await db.query('UPDATE arena_character_choices SET selection=$1 WHERE character_id=$2',[JSON.stringify(original),c.id]);}
  });
});
