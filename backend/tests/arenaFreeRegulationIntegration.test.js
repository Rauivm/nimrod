import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';

const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection){const u=new URL(connection);if(u.hostname!=='127.0.0.1'||u.port!=='55439'||u.pathname!=='/arena_test')throw Error('Disposable Arena database required.');}
describe.runIf(Boolean(connection))('Adapted Free Arena: real HTTP, consent, PostgreSQL and worker',()=>{
  let db,app,worker,gm,player,other,c1,c2,config;
  const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
  const req=(user,method,url,payload)=>app.inject({method,url,payload,headers:{'x-test-user':user?.id||''}});
  const view=async(user,c)=>(await req(user,'GET','/arena')).json().characters.find(row=>row.id===c.id);
  const enroll=async(c=c1,user=player,extra={})=>req(user,'POST','/arena/regulation/free/matches',{characterId:c.id,strategy:'balanced',requestKey:randomUUID(),quoteHash:(await view(user,c))?.regulation.free.quoteHash,acceptPackage:true,...extra});
  const consent=async(c=c2,user=other,extra={})=>req(user,'POST','/arena/regulation/free/consent',{characterId:c.id,strategy:'defensive',active:true,quoteHash:(await view(user,c))?.regulation.free.quoteHash,acceptPackage:true,...extra});
  const npc=async(level=6,modes=['free'])=>{
    const model=buildNpcTemplate('fighter-bulwark',level);
    return (await db.query(`INSERT INTO arena_npcs(name,profile,strategy,active,categories,created_by,modes) VALUES($1,$2,'balanced',TRUE,$3,$4,$5) RETURNING *`,[model.name,JSON.stringify(model.profile),model.categories,gm.id,modes])).rows[0];
  };
  beforeAll(async()=>{
    const {default:pg}=await import('pg'),setup=new pg.Client({connectionString:connection});await setup.connect();const schema='arena_free_regulation_'+randomUUID().replaceAll('-','');await setup.query('CREATE SCHEMA '+schema);await setup.end();
    const url=new URL(connection);url.searchParams.set('options','-csearch_path='+schema);vi.stubEnv('DATABASE_URL',url.toString());db=await import('../src/db/index.js');await db.runMigrations();worker=await import('../src/jobs/arenaWorker.js');
    const user=async role=>(await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *',[randomUUID(),randomUUID()+'@arena.invalid','Adapted free test',role])).rows[0];gm=await user('GM');player=await user('PLAYER');other=await user('PLAYER');
    config={...(await db.query('SELECT config FROM arena_settings')).rows[0].config,currencyMode:'foundry-gp',entryGold:7,winGold:13,winXp:9,winReputation:4,lossReputation:2,dailyLimit:1,allowCasual:false,items:[{name:'official prize',quantity:1}]};await db.query('UPDATE arena_settings SET config=$1',[JSON.stringify(config)]);
    app=Fastify();app.setErrorHandler((e,_req,reply)=>reply.code(e.statusCode||500).send({error:e.message}));app.addHook('preHandler',async r=>{r.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[r.headers['x-test-user']||''])).rows[0];});await app.register((await import('../src/routes/arena.js')).arenaRoutes);
  });
  beforeEach(async()=>{
    await db.query('UPDATE arena_npcs SET active=FALSE');await db.query('UPDATE arena_regulation_registrations SET active=FALSE');await db.query('UPDATE arena_registrations SET active=FALSE');
    const add=async(classId,user)=>{
      const source=corpus.find(c=>c.level===6&&c.arena_source?.items.filter(i=>i.type==='class').length===1&&c.arena_source.items.some(i=>i.type==='class'&&i.system.identifier===classId));
      return (await db.query(`INSERT INTO player_characters(id,user_id,name,level,gold,arena_source,foundry_actor_id,foundry_world_id) VALUES($1,$2,$3,6,37,$4,$5,'free-regulation-test') RETURNING *`,[randomUUID(),user.id,'Adapted '+classId,JSON.stringify(source.arena_source),randomUUID()])).rows[0];
    };c1=await add('barbarian',player);c2=await add('wizard',other);
  });
  afterAll(async()=>{await app?.close();await db?.pool.end();vi.unstubAllEnvs();});
  it('requires authentication, current ownership and explicit acceptance, and rejects injected profiles',async()=>{
    const body={characterId:c1.id,strategy:'balanced',requestKey:randomUUID(),quoteHash:(await view(player,c1)).regulation.free.quoteHash,acceptPackage:true};
    expect((await req(null,'POST','/arena/regulation/free/matches',body)).statusCode).toBe(401);
    expect((await req(other,'POST','/arena/regulation/free/matches',body)).statusCode).toBe(403);
    for(const change of [{acceptPackage:false},{acceptPackage:undefined},{profile:{format:4,maxHp:999}},{ranked:true},{entryGold:0}])expect((await req(player,'POST','/arena/regulation/free/matches',{...body,...change})).statusCode).toBe(400);
    expect((await consent(c2,other,{acceptPackage:false})).statusCode).toBe(400);
    expect((await consent(c2,other,{quoteHash:'a'.repeat(64)})).statusCode).toBe(409);
    expect((await db.query('SELECT 1 FROM arena_regulation_registrations WHERE active')).rowCount).toBe(0);
  });
  it('does not reuse official opponent consent and reports the lack of an eligible opponent',async()=>{
    const {sourceHash}=await import('../src/services/arena/canonical.js');
    await db.query(`INSERT INTO arena_registrations(character_id,owner_id,strategy,active,settings_hash) VALUES($1,$2,'balanced',TRUE,$3)`,[c2.id,other.id,sourceHash(config)]);
    const r=await enroll();expect(r.statusCode,r.body).toBe(409);expect(r.json().error).toContain('Nenhum adversário do regulamento');
    expect((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1',[c1.id])).rowCount).toBe(0);
  });
  it('runs two unsupported official characters with adapted snapshots and leaves sources, economy and official ranking intact',async()=>{
    const official=(await view(player,c1));expect(official.profile).toBeNull();expect(official.regulation.profile.format).toBe(4);
    expect((await consent()).statusCode).toBe(200);const r=await enroll();expect(r.statusCode,r.body).toBe(202);const m=r.json();
    expect(m.snapshots[1].characterId).toBe(c2.id);expect(m).toMatchObject({rules_version:'NIMROD-ARENA-1',engine_version:'arena-regulation-1.0.0',ranked:false,settings:{entryGold:0,winGold:0,winXp:0,winReputation:0,lossReputation:0,items:[]}});
    expect(m.snapshots.every(s=>s.profile.format===4&&s.profile.level===6)).toBe(true);
    expect(await worker.processNextMatch()).toBe(true);const report=await req(player,'GET',`/arena/matches/${m.id}`);expect(report.statusCode).toBe(200);expect(report.json().status).toBe('completed');expect(report.json().events.length).toBeGreaterThan(0);
    for(const table of ['arena_currency_operations','arena_reward_ledger','arena_rankings','arena_combatants'])expect((await db.query('SELECT 1 FROM '+table)).rowCount).toBe(0);
    for(const c of [c1,c2])expect((await db.query('SELECT gold,arena_source FROM player_characters WHERE id=$1',[c.id])).rows[0]).toEqual({gold:37,arena_source:c.arena_source});
    expect((await view(player,c1)).remaining).toBe(1);expect((await db.query('SELECT config FROM arena_settings')).rows[0].config).toEqual(config);
    const history=(await req(player,'GET','/arena/history')).json();expect(history.rows.find(h=>h.id===m.id).rules_version).toBe('NIMROD-ARENA-1');
  });
  it('notifies only the challenged account after settlement and synchronizes dismissal across tabs', async () => {
    const { registerClient } = await import('../src/ws/broadcast.js');
    const { EventEmitter } = await import('node:events');
    const sockets = [player, other, other, gm].map(user => {
      const socket = Object.assign(new EventEmitter(), { readyState: 1, alerts: [] });
      socket.send = raw => {
        const msg = JSON.parse(raw);
        if (msg.type === 'ARENA_ALERTS_CHANGED') socket.alerts.push(msg.data);
      };
      registerClient(socket, user.id);
      return socket;
    });
    try {
      await consent();
      const response = await enroll();
      expect(response.statusCode, response.body).toBe(202);
      const { id } = response.json();
      expect(sockets.every(s => !s.alerts.length)).toBe(true);
      expect(await worker.processNextMatch()).toBe(true);
      expect(sockets.map(s => s.alerts)).toEqual([[], [{}], [{}], []]);
      const url = '/arena/community/alerts';
      const list = async () => (await req(other, 'GET', url)).json();
      expect(await list()).toContainEqual(expect.objectContaining({ id }));
      const before = (await req(other, 'GET', url + '?view=inbox')).json();
      expect(before).toContainEqual(expect.objectContaining({ id, seen: false }));
      expect(before[0].unread_count).toEqual(before.filter(item => !item.seen).length);
      expect((await req(other, 'POST', url + '/' + id + '/dismiss', {})).statusCode).toBe(200);
      expect(sockets.map(s => s.alerts.length)).toEqual([0, 2, 2, 0]);
      expect(await list()).not.toContainEqual(expect.objectContaining({ id }));
      const history = (await req(other, 'GET', url + '?view=inbox')).json();
      expect(history).toContainEqual(expect.objectContaining({ id, seen: true, unread_count: before[0].unread_count - 1 }));
      expect((await req(gm, 'GET', url + '?view=inbox')).json()).toEqual([]);
    } finally { sockets.forEach(s => s.emit('close')); }
  });
  it.each([0, 1])('publishes one actionable reminder only for the eligible loser in slot %i', async slot => {
    const { publishRematchNotices } = await import('../src/services/arena/rematchNotices.js');
    const loser = slot === 0 ? player : other;
    const winner = slot === 0 ? other : player;
    const rival = slot === 0 ? c2 : c1;
    const own = slot === 0 ? c1 : c2;
    const alerts = async user => (await req(user, 'GET', '/arena/community/alerts?view=inbox')).json();
    const addResult = async (winnerSlot, flags = {}) => {
      const id = randomUUID();
      await db.query(`INSERT INTO arena_matches(id, requester_id, request_key, request_data, season_id,
        level, ranked, engine_version, rules_version, seed, snapshots, settings, status, finished_at, result)
        VALUES ($1,$2,$3,$4,'mvp',6,false,'fixture','fixture','test','[]','{}','completed',now(),$5)`,
      [id, player.id, randomUUID(), { mode: 'free-regulation', ...flags }, { winner: winnerSlot }]);
      await db.query(`INSERT INTO arena_participants(match_id,slot,character_id,owner_id,ranked,entry_gold,active)
        VALUES ($1,0,$2,$3,false,0,false),($1,1,$4,$5,false,0,false)`, [id,c1.id,player.id,c2.id,other.id]);
      return id;
    };
    await addResult(1-slot);
    await addResult(null);
    await consent(rival, winner);
    expect((await publishRematchNotices()).eligible).toBe(0);
    const id = await addResult(1-slot);
    for (const flag of ['automatedTest','batchId','tournamentId']) await addResult(1-slot, { [flag]: true });
    await db.query('UPDATE player_characters SET dead=true WHERE id=$1', [own.id]);
    expect((await publishRematchNotices()).eligible).toBe(0);
    await db.query('UPDATE player_characters SET dead=false WHERE id=$1', [own.id]);
    await db.query("UPDATE arena_regulation_registrations SET active=false WHERE character_id=$1", [rival.id]);
    expect((await publishRematchNotices()).eligible).toBe(0);
    await consent(rival, winner);
    await db.query("UPDATE player_characters SET level=7 WHERE id=$1", [rival.id]);
    expect((await publishRematchNotices()).eligible).toBe(0);
    await db.query("UPDATE player_characters SET level=6 WHERE id=$1", [rival.id]);
    await db.query("UPDATE arena_regulation_registrations SET consent_hash=repeat('a',64) WHERE character_id=$1", [rival.id]);
    expect((await publishRematchNotices()).eligible).toBe(0);
    await consent(rival, winner);
    if (slot === 1) await req(loser, 'POST', '/arena/community/alerts/' + id + '/dismiss', {});
    expect(await publishRematchNotices()).toMatchObject({ eligible: 1, inserted: 0 });
    expect((await alerts(loser)).some(a => a.reminderAt)).toBe(false);
    const results = await Promise.all([true,true].map(publish => publishRematchNotices({ publish })));
    expect(results.map(r => r.inserted).sort()).toEqual([0,1]);
    const reminders = (await alerts(loser)).filter(a => a.reminderAt);
    expect(reminders).toEqual([expect.objectContaining({ id, seen: false, outcome: 'loss', canRematch: true })]);
    expect((await alerts(winner)).some(a => a.id === id && a.reminderAt)).toBe(false);
    expect((await req(loser, 'GET', '/arena/community/rematch/' + id)).json().characterId).toBe(own.id);
    await req(loser, 'POST', '/arena/community/alerts/' + id + '/dismiss', {});
    expect((await alerts(loser)).find(a => a.id === id).seen).toBe(true);
    expect((await publishRematchNotices({ publish: true })).inserted).toBe(0);
  });
  it('limits community highlights to recent profile badges of other players and respects hidden showcases', async () => {
    await db.query(`INSERT INTO arena_badges(character_id,code,reason) VALUES ($1,'sportsmanship','private text')`, [c2.id]);
    const url = '/arena/community/highlights';
    const list = async user => (await req(user, 'GET', url)).json();
    const visible = (await list(player)).find(item => item.userId === other.id);
    expect(visible).toEqual({ userId: other.id, character: c2.name, name: 'Espírito esportivo', earnedAt: expect.any(String) });
    expect((await list(other)).some(item => item.userId === other.id)).toBe(false);
    await req(other, 'PATCH', '/arena/community/showcase', { ids: [] });
    expect((await list(player)).some(item => item.userId === other.id)).toBe(false);
  });
  it('matches exact-level active free NPCs through adaptation without editing their original profiles',async()=>{
    await npc(5);await npc(6,['tournament']);expect((await enroll()).statusCode).toBe(409);
    const n=await npc(),r=await enroll();expect(r.statusCode,r.body).toBe(202);expect(r.json().snapshots[1]).toMatchObject({npcId:n.id,profile:{format:4,level:6}});
    expect((await db.query('SELECT profile FROM arena_npcs WHERE id=$1',[n.id])).rows[0].profile).toEqual(n.profile);expect(await worker.processNextMatch()).toBe(true);
  });
  it('keeps retries idempotent across concurrent calls and refuses reuse through official enrollment',async()=>{
    await npc();const requestKey=randomUUID();const responses=await Promise.all([enroll(c1,player,{requestKey}),enroll(c1,player,{requestKey})]);expect(responses.map(r=>r.statusCode)).toEqual([202,202]);expect(responses[0].json().id).toBe(responses[1].json().id);
    const conflict=await enroll(c1,player,{requestKey,strategy:'aggressive'});expect(conflict.statusCode).toBe(409);
    const official=await req(player,'POST','/arena/matches',{characterId:c1.id,strategy:'balanced',requestKey,quoteHash:(await req(player,'GET','/arena')).json().quoteHash});expect(official.statusCode).toBe(409);
    expect((await enroll()).statusCode).toBe(409);expect(await worker.processNextMatch()).toBe(true);
  });
  it('invalidates source-specific acceptance and opponent consent when a package changes',async()=>{
    await consent();const oldQuote=(await view(player,c1)).regulation.free.quoteHash;
    await db.query('UPDATE player_characters SET name=$2 WHERE id=$1',[c1.id,'Changed package name']);expect((await enroll(c1,player,{quoteHash:oldQuote})).statusCode).toBe(409);
    await db.query('UPDATE player_characters SET name=$2 WHERE id=$1',[c2.id,'Changed opponent name']);expect((await view(other,c2)).regulation.free.registration.active).toBe(false);
    expect((await enroll()).statusCode).toBe(409);expect((await consent()).statusCode).toBe(200);const r=await enroll();expect(r.statusCode,r.body).toBe(202);expect(await worker.processNextMatch()).toBe(true);
  });
  it('allows withdrawal without a new package, and excludes inactive, transferred or same-owner opponents',async()=>{
    await consent();await db.query('UPDATE player_characters SET active=FALSE WHERE id=$1',[c2.id]);
    const withdraw=await req(other,'POST','/arena/regulation/free/consent',{characterId:c2.id,strategy:'balanced',active:false});expect(withdraw.statusCode).toBe(200);
    await db.query('UPDATE player_characters SET active=TRUE WHERE id=$1',[c2.id]);expect((await enroll()).statusCode).toBe(409);
    await consent();await db.query('UPDATE player_characters SET user_id=$2 WHERE id=$1',[c2.id,player.id]);expect((await enroll()).statusCode).toBe(409);
  });
  it('keeps incomplete and unsynchronized identities blocked before submitting any adapted duel',async()=>{
    await npc();await db.query('UPDATE player_characters SET arena_source=NULL WHERE id=$1',[c1.id]);const r=await enroll(c1,player,{quoteHash:'a'.repeat(64)});expect(r.statusCode,r.body).toBe(400);expect(r.json().error).toContain('projeção oficial v2');
    expect((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1',[c1.id])).rowCount).toBe(0);
  });
  it('rotates a stable daily opponent by date, including across a year boundary', async () => {
    const { dailyOpponent } = await import('../src/services/arena/freeNpcs.js');
    const pool = ['first','second'];
    expect(dailyOpponent('2026-12-31',pool)).not.toBe(dailyOpponent('2027-01-01',pool));
    expect(dailyOpponent('2027-01-02',pool)).toBe(dailyOpponent('2026-12-31',pool));
    expect(dailyOpponent('2027-01-02',[])).toBeNull();
  });
  it('reserves one daily fight per character in Brasília and never substitutes a player', async () => {
    const daily = async () => (await view(player,c1)).regulation.free.daily;
    await npc(5); await npc(6,['tournament']); await consent();
    expect((await daily()).status).toBe('unavailable');
    const target = await npc();
    const offer = await daily();
    expect(offer).toMatchObject({ status:'available', npcId:target.id, opponent:target.name });
    expect(offer.day).toBe((await db.query("SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS day")).rows[0].day);
    expect(new Date(offer.reset).getUTCHours()).toBe(3);
    const dailyKey = offer.key;
    expect((await enroll(c2,other,{dailyKey})).statusCode).toBe(409);
    expect((await enroll(c1,player,{dailyKey,acceptPackage:false})).statusCode).toBe(400);
    expect((await enroll(c1,player,{dailyKey,rematchMatchId:randomUUID()})).statusCode).toBe(400);
    const keys = [randomUUID(),randomUUID()];
    const tries = await Promise.all(keys.map(requestKey => enroll(c1,player,{dailyKey,requestKey})));
    expect(tries.map(r=>r.statusCode).sort()).toEqual([202,409]);
    const first = tries.findIndex(r=>r.statusCode===202), match=tries[first].json();
    expect(match.snapshots[1].npcId).toBe(target.id);
    expect(match.request_data.dailyDay).toBe(offer.day);
    expect((await daily()).matchId).toBe(match.id);
    expect(await worker.processNextMatch()).toBe(true);
    expect(await daily()).toMatchObject({ status:'completed', matchId:match.id, opponent:target.name });
    expect((await enroll(c1,player,{dailyKey})).statusCode).toBe(409);
    expect((await enroll(c1,player,{dailyKey,requestKey:keys[first]})).json().id).toBe(match.id);
    expect((await enroll(c1,player,{requestKey:keys[first]})).statusCode).toBe(409);
    expect((await db.query('SELECT 1 FROM arena_season_character_scores WHERE character_id=$1',[c1.id])).rowCount).toBe(0);
    expect((await db.query('SELECT 1 FROM arena_reward_ledger WHERE match_id=$1',[match.id])).rowCount).toBe(0);
    expect((await db.query('SELECT legendary_wins,legendary_losses FROM arena_npcs WHERE id=$1',[target.id])).rows[0]).toEqual({legendary_wins:0,legendary_losses:0});
    expect((await view(other,c2)).regulation.free.daily.status).toBe('available');
    const overview=await req(player,'GET','/arena/v2/overview');
    expect(overview.statusCode,overview.body).toBe(200);
    expect(overview.json().matches.find(row=>row.id===match.id)).toMatchObject({pointsAwarded:0,legendaryBonusApplied:false});
  });
  it('rejects a stale daily offer without starting a different fight', async () => {
    const target=await npc();
    const {key:dailyKey}=(await view(player,c1)).regulation.free.daily;
    await db.query('UPDATE arena_npcs SET active=false WHERE id=$1',[target.id]);
    await npc();
    expect((await enroll(c1,player,{dailyKey})).statusCode).toBe(409);
    expect((await db.query('SELECT 1 FROM arena_participants WHERE character_id=$1',[c1.id])).rowCount).toBe(0);
  });
  it('offers a real NPC loss only to its owner and pins the exact rival through confirmation', async () => {
    const { publishRematchNotices } = await import('../src/services/arena/rematchNotices.js');
    const user=(await db.query("INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,'Guest','Guest','PLAYER') RETURNING *",[randomUUID(),randomUUID()+'@arena.invalid'])).rows[0];
    await db.query('UPDATE player_characters SET user_id=$1 WHERE id=$2',[user.id,c1.id]);
    const target=await npc(); await npc(); await consent();
    const seed = async (winner, flags={}) => {
      const id=randomUUID();
      await db.query(`INSERT INTO arena_matches(id,requester_id,request_key,request_data,season_id,level,ranked,engine_version,rules_version,seed,snapshots,settings,status,finished_at,result)
        VALUES($1,$2,$3,$4,'mvp',6,false,'test','test','test','[]','{}','completed',now(),$5)`,
        [id,user.id,randomUUID(),{mode:'free-regulation',...flags},{winner}]);
      await db.query(`INSERT INTO arena_participants(match_id,slot,character_id,npc_id,owner_id,ranked,entry_gold,active)
        VALUES ($1,0,$2,NULL,$3,false,0,false),($1,1,NULL,$4,NULL,false,0,false)`,[id,c1.id,user.id,target.id]);
      return id;
    };
    const get=(id,viewer=user)=>req(viewer,'GET','/arena/community/rematch/'+id);
    for (const args of [[0],[null],[1,{batchId:'bulk'}],[1,{automatedTest:true}],[1,{tournamentId:'cup'}],[1,{mode:'official'}]]) {
      expect((await get(await seed(...args))).statusCode).toBe(404);
    }
    const rematchMatchId=await seed(1);
    expect((await get(rematchMatchId,other)).statusCode).toBe(404);
    expect((await get(rematchMatchId)).json()).toMatchObject({characterId:c1.id,opponent:target.name,isNpc:true});
    expect((await req(user,'GET','/arena/matches/'+rematchMatchId)).json().canRematch).toBe(true);
    const inbox=async()=> (await req(user,'GET','/arena/community/alerts?view=inbox')).json();
    expect(await inbox()).toEqual([]);
    expect((await publishRematchNotices({publish:true})).inserted).toBe(1);
    expect(await inbox()).toEqual([expect.objectContaining({id:rematchMatchId,canRematch:true,opponent:target.name,seen:false})]);
    await req(user,'POST','/arena/community/alerts/'+rematchMatchId+'/dismiss',{});
    expect((await inbox())[0].seen).toBe(true);
    await db.query('UPDATE arena_npcs SET active=false WHERE id=$1',[target.id]);
    expect((await enroll(c1,user,{rematchMatchId})).statusCode).toBe(404);
    await db.query('UPDATE arena_npcs SET active=true WHERE id=$1',[target.id]);
    const response=await enroll(c1,user,{rematchMatchId});
    expect(response.statusCode,response.body).toBe(202);
    expect(response.json().snapshots[1].npcId).toBe(target.id);
    expect(await worker.processNextMatch()).toBe(true);
    expect((await db.query('SELECT 1 FROM arena_season_character_scores WHERE character_id=$1',[c1.id])).rowCount).toBe(0);
  });
});
