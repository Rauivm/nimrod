import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {measurePower,powerKey,checkedModel} from '../src/services/arena/competitive/power.js';
import {regulationProfileFromCharacter} from '../src/services/arena/regulation/profile.js';
import {simulate} from '../src/services/arena/engineDispatcher.js';
import {DEFAULT_CONFIG} from '../src/services/arena/competitive/config.js';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection){const u=new URL(connection);if(u.hostname!=='127.0.0.1'||u.port!=='55439'||u.pathname!=='/arena_test')throw Error('Disposable Arena DB required');}
const model=JSON.parse(readFileSync(new URL('../verification/competitive-models/regulation.json',import.meta.url)));
describe.runIf(Boolean(connection))('Competitive Arena and badges: real PostgreSQL, HTTP and worker',()=>{
  let db,app,service,worker,gm,player,other,c1,c2;
  const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url))).characters;
  const req=(user,method,url,payload)=>app.inject({method,url,payload,headers:{'x-test-user':user?.id||''}});
  const enroll=(c=c1,u=player,extra={})=>req(u,'POST','/arena/competitive/queue',{characterId:c.id,requestKey:randomUUID(),strategy:'balanced',rulesMode:'regulation',acceptRules:true,acceptPackage:true,acceptNpc:false,...extra});
  const fresh=async c=>(await db.query('SELECT * FROM player_characters WHERE id=$1',[c.id])).rows[0];
  const cache=async c=>{
    const profile=regulationProfileFromCharacter(await fresh(c)),power=await measurePower(profile,'balanced',model,{simulate:async m=>simulate({snapshots:m.snapshots,seed:m.seed,maxRounds:m.settings.maxRounds,engineVersion:m.engine_version})});
    await db.query('INSERT INTO arena_character_power(profile_hash,model_id,power,base_power,samples,uncertainty) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[powerKey(profile,'balanced'),model.id,power.power,power.basePower,power.samples,power.uncertainty]);return power;
  };
  const age=()=>db.query("UPDATE arena_competitive_queue SET created_at=now()-interval '4 minutes' WHERE status='waiting'");
  const pair=async()=>{const a=await enroll(),b=await enroll(c2,other);expect(a.statusCode,a.body).toBe(202);expect(b.statusCode,b.body).toBe(202);await age();await service.driveCompetitiveQueue();const q=(await db.query('SELECT * FROM arena_competitive_queue WHERE id=$1',[a.json().id])).rows[0];expect(q.status).toBe('matched');return (await db.query('SELECT * FROM arena_matches WHERE id=$1',[q.match_id])).rows[0];};
  beforeAll(async()=>{
    checkedModel(model);const {default:pg}=await import('pg'),setup=new pg.Client({connectionString:connection});await setup.connect();const schema='competitive_'+randomUUID().replaceAll('-','');await setup.query('CREATE SCHEMA '+schema);await setup.end();
    const url=new URL(connection);url.searchParams.set('options','-csearch_path='+schema);vi.stubEnv('DATABASE_URL',url.toString());db=await import('../src/db/index.js');await db.runMigrations();service=await import('../src/services/arena/competitive/service.js');worker=await import('../src/jobs/arenaWorker.js');
    const user=async role=>(await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *',[randomUUID(),randomUUID()+'@arena.invalid','Competition test',role])).rows[0];gm=await user('GM');player=await user('PLAYER');other=await user('PLAYER');
    await service.configureCompetitive(gm.id,{...DEFAULT_CONFIG,enabled:true,placements:1},'Disposable integration verification');await service.importPowerModel(gm.id,model,'Import real calibrated references');await service.manageSeason(gm.id,{action:'start',name:'Test season',reason:'Disposable verification'});
    app=Fastify();app.setErrorHandler((e,_req,reply)=>reply.code(e.statusCode||500).send({error:e.message}));app.addHook('preHandler',async r=>{r.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[r.headers['x-test-user']||''])).rows[0];});await app.register((await import('../src/routes/arena.js')).arenaRoutes);
  });
  beforeEach(async()=>{
    await db.query("UPDATE arena_competitive_queue SET status='cancelled' WHERE status='waiting'");await db.query('UPDATE arena_npcs SET active=FALSE');
    const newPlayer=async()=> (await db.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'Competitive test player','PLAYER') RETURNING *",[randomUUID(),randomUUID()+'@arena.invalid'])).rows[0];player=await newPlayer();other=await newPlayer();
    const source=corpus.find(c=>c.level===6&&c.arena_source?.items.filter(i=>i.type==='class').length===1&&c.arena_source.items.some(i=>i.type==='class'&&i.system.identifier==='fighter'));
    const add=async owner=>(await db.query(`INSERT INTO player_characters(id,user_id,name,level,gold,arena_source,foundry_actor_id,foundry_world_id) VALUES($1,$2,'Competitive fighter',6,37,$3,$4,'competitive-test') RETURNING *`,[randomUUID(),owner.id,JSON.stringify(source.arena_source),randomUUID()])).rows[0];
    c1=await add(player);c2=await add(other);await cache(c1);await cache(c2);
  });
  afterAll(async()=>{await app?.close();await db?.pool.end();vi.unstubAllEnvs();});
  it('enforces auth, ownership, server authority and GM-only configuration',async()=>{
    expect((await enroll(c1,null)).statusCode).toBe(401);expect((await enroll(c1,other)).statusCode).toBe(403);expect((await enroll(c1,player,{rating:9000})).statusCode).toBe(400);expect((await enroll(c1,player,{acceptRules:false})).statusCode).toBe(400);
    expect((await req(player,'GET','/arena/admin/competitive')).statusCode).toBe(403);expect((await req(player,'POST','/arena/admin/badges',{characterId:c1.id,code:'sportsmanship',action:'grant',reason:'Fake award'})).statusCode).toBe(403);
    await expect(service.configureCompetitive(gm.id,{...DEFAULT_CONFIG,enabled:true,placements:2},'Cannot change an active placement period')).rejects.toThrow('fixado');
  });
  it('keeps concurrent retries idempotent, rejects conflicting requests, and cancels without a match',async()=>{
    const requestKey=randomUUID(),r=await Promise.all([enroll(c1,player,{requestKey}),enroll(c1,player,{requestKey})]);expect(r.map(x=>x.statusCode)).toEqual([202,202]);expect(r[0].json().id).toBe(r[1].json().id);
    expect((await enroll(c1,player,{requestKey,strategy:'defensive'})).statusCode).toBe(409);expect((await enroll()).statusCode).toBe(409);
    expect((await req(other,'DELETE','/arena/competitive/queue/'+r[0].json().id)).statusCode).toBe(404);expect((await req(player,'DELETE','/arena/competitive/queue/'+r[0].json().id)).statusCode).toBe(200);
  });
  it('runs an actual PvP match once, grants badges and PdL, and preserves the existing economy and ranking',async()=>{
    const old=await fresh(c1),m=await pair();expect(m.engine_version).toBe('arena-competitive-regulation-1.0.0');expect(m.ranked).toBe(false);
    expect(await worker.processNextMatch()).toBe(true);const completed=(await req(player,'GET','/arena/matches/'+m.id)).json();expect(completed.status).toBe('completed');expect(completed.events.length).toBeGreaterThan(0);
    expect((await db.query('SELECT * FROM arena_competitive_results WHERE match_id=$1',[m.id])).rowCount).toBe(2);
    expect(await (await import('../src/services/arena/arenaService.js')).finishMatch(m.id,m.lease,completed.result)).toBe(false);
    for(const table of ['arena_reward_ledger','arena_currency_operations','arena_rankings'])expect((await db.query('SELECT 1 FROM '+table)).rowCount).toBe(0);
    expect((await fresh(c1)).arena_source).toEqual(old.arena_source);expect((await fresh(c1)).gold).toBe(37);
    expect((await req(player,'GET',`/arena/characters/${c1.id}/badges`)).json().badges.some(b=>b.code==='arena-debut')).toBe(true);
    const ranking=(await req(player,'GET','/arena/competitive/ranking')).json();expect(ranking.rows.length).toBeGreaterThanOrEqual(2);expect(JSON.stringify(ranking)).not.toMatch(/residual|deviation|volatility|profile_hash|expected|1500|private_snapshot/);
    const state=(await req(player,'GET','/arena/competitive')).json();expect(JSON.stringify(state)).not.toMatch(/residual|deviation|volatility|profile_hash|private_snapshot/);
    const report=(await req(gm,'GET','/arena/admin/competitive')).json();expect(report.ratings.length).toBeGreaterThan(0);
  });
  it('invalidates an unavailable sheet without manufacturing a profile',async()=>{
    const a=await enroll();await db.query('UPDATE player_characters SET arena_source=NULL WHERE id=$1',[c1.id]);await service.driveCompetitiveQueue();expect((await db.query('SELECT status FROM arena_competitive_queue WHERE id=$1',[a.json().id])).rows[0].status).toBe('invalidated');
  });
  it('refreshes a level/equipment edit before confirmation without PdL and freezes the confirmed snapshots',async()=>{
    const old=await fresh(c1),a=await enroll(),changed=structuredClone(old.arena_source);changed.items.find(i=>i.type==='class').system.levels=7;
    await db.query('UPDATE player_characters SET level=7,arena_source=$2 WHERE id=$1',[c1.id,JSON.stringify(changed)]);await service.driveCompetitiveQueue();
    const q=(await db.query('SELECT * FROM arena_competitive_queue WHERE id=$1',[a.json().id])).rows[0];expect(q.profile.level).toBe(7);expect(q.source_hash).not.toBeNull();
    await cache(c1);await service.driveCompetitiveQueue();const rating=(await db.query('SELECT * FROM arena_competitive_ratings WHERE character_id=$1',[c1.id])).rows[0];expect(rating.league_points).toBe(0);
    const b=await enroll(c2,other);expect(b.statusCode).toBe(202);await service.driveCompetitiveQueue();
    const r2=(await db.query('SELECT * FROM arena_competitive_ratings WHERE character_id=$1',[c2.id])).rows[0];
    await db.query('UPDATE arena_competitive_ratings SET residual=$2 WHERE character_id=$1',[c2.id,rating.power-r2.power]);await age();await service.driveCompetitiveQueue();
    const m=(await db.query('SELECT m.* FROM arena_matches m JOIN arena_competitive_queue q ON q.match_id=m.id WHERE q.id=$1',[q.id])).rows[0];expect(m).toBeTruthy();expect(m.snapshots.map(s=>s.profile.level).sort()).toEqual([6,7]);
    await db.query('UPDATE player_characters SET level=6,arena_source=$2 WHERE id=$1',[c1.id,JSON.stringify(old.arena_source)]);expect(await worker.processNextMatch()).toBe(true);expect((await db.query('SELECT snapshots FROM arena_matches WHERE id=$1',[m.id])).rows[0].snapshots).toEqual(m.snapshots);
  });
  it('grants and revokes manual badges with audit and idempotency, without forging automatic achievements',async()=>{
    const grant=()=>req(gm,'POST','/arena/admin/badges',{characterId:c1.id,code:'sportsmanship',action:'grant',reason:'Fair competition'});expect((await grant()).statusCode).toBe(200);expect((await grant()).statusCode).toBe(200);
    expect((await db.query('SELECT 1 FROM arena_badge_events WHERE character_id=$1',[c1.id])).rowCount).toBe(1);
    expect((await req(gm,'POST','/arena/admin/badges',{characterId:c1.id,code:'first-pvp-win',action:'grant',reason:'Not earned'})).statusCode).toBe(400);
    expect((await req(gm,'POST','/arena/admin/badges',{characterId:c1.id,code:'sportsmanship',action:'revoke',reason:'Review decision'})).statusCode).toBe(200);
    expect((await req(player,'GET',`/arena/characters/${c1.id}/badges`)).json().badges).toEqual([]);
  });
  it('randomizes real eligible NPCs and avoids repeating the last opponent in adapted Free Arena',async()=>{
    const ids=[];for(let i=0;i<3;i++){const n=buildNpcTemplate('fighter-bulwark',6);ids.push((await db.query("INSERT INTO arena_npcs(name,profile,strategy,active,categories,created_by,modes) VALUES($1,$2,'balanced',TRUE,ARRAY[3],$3,ARRAY['free']) RETURNING id",['Rotation '+i,JSON.stringify(n.profile),gm.id])).rows[0].id);}
    const opponents=[];
    for(let i=0;i<4;i++){
      const v=(await req(player,'GET','/arena')).json().characters.find(c=>c.id===c1.id),r=await req(player,'POST','/arena/regulation/free/matches',{characterId:c1.id,strategy:'balanced',requestKey:randomUUID(),acceptPackage:true,quoteHash:v.regulation.free.quoteHash});expect(r.statusCode,r.body).toBe(202);opponents.push(r.json().snapshots[1].npcId);expect(await worker.processNextMatch()).toBe(true);
      if(!i)expect((await enroll(c1,player,{requestKey:r.json().request_key})).statusCode).toBe(409);
    }
    expect(new Set(opponents.slice(0,3)).size).toBe(3);for(let i=1;i<opponents.length;i++)expect(opponents[i]).not.toBe(opponents[i-1]);
    expect((await req(player,'GET',`/arena/characters/${c1.id}/badges`)).json().badges.map(b=>b.code)).toEqual(['arena-debut']);
  });
  it('serializes simultaneous matchmaking and forbids a second mode while searching',async()=>{
    await enroll();await enroll(c2,other);await age();await Promise.all([service.driveCompetitiveQueue(),service.driveCompetitiveQueue()]);const matches=(await db.query('SELECT DISTINCT match_id FROM arena_competitive_queue WHERE character_id=ANY($1::uuid[]) AND match_id IS NOT NULL',[[c1.id,c2.id]])).rows;expect(matches).toHaveLength(1);expect(await worker.processNextMatch()).toBe(true);
    const next=await enroll();expect(next.statusCode).toBe(202);
    const v=(await req(player,'GET','/arena')).json().characters.find(c=>c.id===c1.id),r=await req(player,'POST','/arena/regulation/free/matches',{characterId:c1.id,strategy:'balanced',requestKey:randomUUID(),acceptPackage:true,quoteHash:v.regulation.free.quoteHash});expect(r.statusCode).toBe(409);
  });
  it('measures uncached power using actual bounded simulation workers',async()=>{
    const p=regulationProfileFromCharacter(await fresh(c1));await db.query('DELETE FROM arena_character_power WHERE profile_hash=$1',[powerKey(p,'balanced')]);await enroll();expect(await service.prepareOnePower()).toBe(true);
    const saved=(await db.query('SELECT * FROM arena_character_power WHERE profile_hash=$1',[powerKey(p,'balanced')])).rows[0];expect(saved.samples).toBeGreaterThan(0);expect(saved.uncertainty).toBeGreaterThan(0);
  },30000);
  it('requires explicit NPC acceptance and excludes NPC results from rating, PdL and placement',async()=>{
    await service.configureCompetitive(gm.id,{...DEFAULT_CONFIG,enabled:true,placements:1,npcEnabled:true},'NPC policy integration verification');
    const n=buildNpcTemplate('fighter-bulwark',6),npc=(await db.query("INSERT INTO arena_npcs(name,profile,strategy,active,categories,created_by,modes) VALUES('Competitive NPC',$1,'balanced',TRUE,ARRAY[3],$2,ARRAY['free']) RETURNING *",[JSON.stringify(n.profile),gm.id])).rows[0];
    const {regulationProfileFromNpc}=await import('../src/services/arena/regulation/profile.js'),profile=regulationProfileFromNpc(npc),power=await measurePower(profile,'balanced',model,{simulate:async m=>simulate({snapshots:m.snapshots,seed:m.seed,maxRounds:50,engineVersion:m.engine_version})});
    await db.query('INSERT INTO arena_character_power(profile_hash,model_id,power,base_power,samples,uncertainty) VALUES($1,$2,$3,$4,$5,$6)',[powerKey(profile,'balanced'),model.id,power.power,power.basePower,power.samples,power.uncertainty]);
    let queued=(await enroll()).json();await age();await service.driveCompetitiveQueue();expect((await db.query('SELECT status FROM arena_competitive_queue WHERE id=$1',[queued.id])).rows[0].status).toBe('waiting');
    await req(player,'DELETE','/arena/competitive/queue/'+queued.id);queued=(await enroll(c1,player,{acceptNpc:true})).json();await age();await service.driveCompetitiveQueue();
    const state=(await db.query('SELECT * FROM arena_competitive_queue WHERE id=$1',[queued.id])).rows[0];expect(state.status).toBe('matched');expect(await worker.processNextMatch()).toBe(true);
    expect((await db.query('SELECT 1 FROM arena_competitive_results WHERE match_id=$1',[state.match_id])).rowCount).toBe(0);const rating=(await db.query('SELECT * FROM arena_competitive_ratings WHERE character_id=$1',[c1.id])).rows[0];expect(rating.wins+rating.losses+rating.draws).toBe(0);expect(rating.league_points).toBe(0);
    await service.configureCompetitive(gm.id,{...DEFAULT_CONFIG,enabled:true,placements:1},'Restore test policy');
  });
  it('rolls back partial settlement and recovers the normal worker lease without duplicate events or awards',async()=>{
    const m=await pair();await db.query("CREATE FUNCTION fail_competitive_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test partial settlement failure'; END $$");await db.query('CREATE TRIGGER fail_competitive_result BEFORE INSERT ON arena_competitive_results FOR EACH ROW EXECUTE FUNCTION fail_competitive_test()');
    await expect(worker.processNextMatch()).rejects.toThrow('test partial settlement failure');
    expect((await db.query('SELECT 1 FROM arena_match_events WHERE match_id=$1',[m.id])).rowCount).toBe(0);expect((await db.query('SELECT 1 FROM arena_competitive_results WHERE match_id=$1',[m.id])).rowCount).toBe(0);
    expect((await db.query('SELECT league_points FROM arena_competitive_ratings WHERE character_id=$1',[c1.id])).rows[0].league_points).toBe(0);
    await db.query('DROP TRIGGER fail_competitive_result ON arena_competitive_results');await db.query("UPDATE arena_matches SET leased_until=now()-interval '1 second' WHERE id=$1",[m.id]);expect(await worker.processNextMatch()).toBe(true);expect((await db.query('SELECT status FROM arena_matches WHERE id=$1',[m.id])).rows[0].status).toBe('completed');expect((await db.query('SELECT 1 FROM arena_competitive_results WHERE match_id=$1',[m.id])).rowCount).toBe(2);
  });
  it('recalibrates an accepted Foundry edit outside the queue, treats duplicate projections idempotently, and preserves PdL',async()=>{
    const registration=(await enroll()).json();await service.driveCompetitiveQueue();await req(player,'DELETE','/arena/competitive/queue/'+registration.id);
    const before=(await db.query('SELECT * FROM arena_competitive_ratings WHERE character_id=$1',[c1.id])).rows[0];
    await db.query('DELETE FROM arena_competitive_source_queue');const changed=structuredClone(c1.arena_source);changed.items.find(i=>i.type==='class').system.levels=7;
    await db.query('UPDATE player_characters SET level=7,arena_source=$2 WHERE id=$1',[c1.id,JSON.stringify(changed)]);await cache(c1);
    expect(await service.refreshOneChangedCharacter()).toBe(true);
    const after=(await db.query('SELECT * FROM arena_competitive_ratings WHERE character_id=$1',[c1.id])).rows[0];expect(after.profile.level).toBe(7);expect(after.league_points).toBe(before.league_points);expect(after.residual).toBe(before.residual);expect(after.profile_hash).not.toBe(before.profile_hash);
    await db.query('UPDATE player_characters SET arena_source=arena_source WHERE id=$1',[c1.id]);expect((await db.query('SELECT 1 FROM arena_competitive_source_queue WHERE character_id=$1',[c1.id])).rowCount).toBe(0);expect(await service.refreshOneChangedCharacter()).toBe(false);
  });
  it('caps repeated account pairings and preserves residual rating across season rollover without transferring PdL',async()=>{
    await service.configureCompetitive(gm.id,{...DEFAULT_CONFIG,enabled:true,placements:1,maxPairGames:1},'One account pair per window');const m=await pair();
    await expect(service.manageSeason(gm.id,{action:'close',reason:'Wait for active match'})).rejects.toThrow('confrontos');expect(await worker.processNextMatch()).toBe(true);
    const before=(await db.query('SELECT * FROM arena_competitive_ratings WHERE character_id=$1',[c1.id])).rows[0];
    await enroll();await enroll(c2,other);await age();expect((await service.driveCompetitiveQueue()).matched).toBe(0);
    await service.manageSeason(gm.id,{action:'close',reason:'Season rollover verification'});
    const oldSeason=before.season_id,changed=structuredClone(c1.arena_source);changed.items.find(i=>i.type==='class').system.levels=7;
    await db.query('UPDATE player_characters SET level=7,arena_source=$2 WHERE id=$1',[c1.id,JSON.stringify(changed)]);
    const historical=await service.competitiveLeaderboard({seasonId:oldSeason,level:6,userId:player.id});expect(historical.rows.some(r=>r.characterId===c1.id&&r.level===6)).toBe(true);
    await db.query('UPDATE player_characters SET level=6,arena_source=$2 WHERE id=$1',[c1.id,JSON.stringify(c1.arena_source)]);
    const next=await service.manageSeason(gm.id,{action:'start',name:'Second test season',reason:'Preserve residual history'});
    await enroll();await service.driveCompetitiveQueue();const after=(await db.query('SELECT * FROM arena_competitive_ratings WHERE character_id=$1 AND season_id=$2',[c1.id,next.id])).rows[0];expect(after.residual).toBeCloseTo(before.residual*.75,10);expect(after.league_points).toBe(0);expect(after.wins+after.losses+after.draws).toBe(0);expect((await db.query('SELECT status FROM arena_matches WHERE id=$1',[m.id])).rows[0].status).toBe('completed');
  });
});
