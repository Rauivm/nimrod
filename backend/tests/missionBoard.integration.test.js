import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';

// Opt in only to the disposable DB; never load the developer's .env.
const connection = process.env.MISSION_TEST_DATABASE_URL;
const enabled = Boolean(connection);
if (enabled) {
  const url = new URL(connection);
  if (url.hostname !== '127.0.0.1' || url.port !== '55438' || url.pathname !== '/mission_audit_test') throw new Error('Unsafe mission test database');
  process.env.DATABASE_URL = connection;
  process.env.FOUNDRY_JWT_SECRET = 'mission-audit-synthetic-secret-only';
  process.env.FOUNDRY_API_KEY = 'mission-audit-synthetic-key-only';
  process.env.DISCORD_WEBHOOK_URL = '';
}
describe.runIf(enabled)('Mission board — real routes and PostgreSQL transactions', () => {
  let db, board, attendance, app, gm, creator, players;
  const request = (user, method, url, payload) => app.inject({
    method,
    url,
    payload,
    headers: {
      'x-test-user': user.id
    }
  });
  beforeAll(async () => {
    db = await import('../src/db/index.js');
    await db.runMigrations();
    board = await import('../src/services/missionBoard.js');
    attendance = await import('../src/services/missionAttendance.js');
    app = Fastify();
    app.setErrorHandler((err, _req, reply) => reply.code(err.statusCode || 500).send({
      error: err.message
    }));
    app.addHook('preHandler', async req => {
      req.user = (await db.query('SELECT * FROM users WHERE id=$1', [req.headers['x-test-user']])).rows[0];
    });
    await app.register((await import('../src/routes/missions.js')).missionRoutes);
    await app.register((await import('../src/routes/missionIntegration.js')).missionIntegrationRoutes);
    await app.register((await import('../src/routes/sessions.js')).sessionRoutes);
    await app.register((await import('../src/routes/sessionEvents.js')).sessionEventRoutes);
    process.env.FOUNDRY_PUBLIC_URL='http://127.0.0.1:53187';
    await app.register((await import('../src/routes/foundry.js')).foundryRoutes);
    await app.ready();
  }, 30000);
  afterAll(async () => {
    await app?.close();
    await db?.pool.end();
  });
  beforeEach(async () => {
    creator = await user('PLAYER');
    gm = await user('GM');
    players = await Promise.all(Array.from({
      length: 8
    }, () => user('PLAYER')));
  });
  async function user(role) {
    const id = randomUUID();
    return (await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *', [id, `${id}@example.test`, 'Synthetic user', role])).rows[0];
  }
  async function mission(overrides = {}, author = creator) {
    const res = await request(author, 'POST', '/missions', {
      title: 'Audit mission',
      description: 'Synthetic mission',
      minPlayers: 1,
      minLevel: 1,
      maxLevel: 10,
      maxPlayers: 1,
      maxReserves: 2,
      ...overrides
    });
    expect(res.statusCode, res.body).toBe(201);
    return res.json();
  }
  async function assign(m, user = gm) {
    const entry = await board.gmRequest(m.id, creator, {
      userId: user.id,
      kind: 'INVITE'
    });
    await board.resolveGmRequest(m.id, user, entry.id, {
      accept: true
    });
  }
  it('prioritizes booked sessions before the home limit and keeps the regular board chronological', async () => {
    const date = days => new Date(Date.now() + days * 86400000).toISOString();
    const later = await mission({ datetime: date(5) });
    const next = await mission({ datetime: date(2) });
    await board.joinMission(later.id, players[0], {});
    await board.joinMission(next.id, players[0], {});
    await assign(next);
    const pending = await mission({ datetime: date(1), approvalRequired: true });
    await board.joinMission(pending.id, players[0], {});
    const reserve = await mission({ datetime: date(1) });
    await board.joinMission(reserve.id, players[1], {});
    await board.joinMission(reserve.id, players[0], {});
    const recommended = await mission({ minLevel: 4, maxLevel: 6, datetime: date(3) });
    await db.query("INSERT INTO player_characters(user_id,name,level) VALUES($1,'Liora',5)", [players[0].id]);
    await mission({ minLevel: 8 });
    await mission({ registrationDeadline: date(-1) }, players[2]);
    const newest = await mission({ kind: 'NOTICE' }, players[2]);
    const home = async (user, limit) => {
      const res = await request(user, 'GET', '/missions?view=home&status=OPEN,CLOSED,RUNNING,PAUSED&limit=' + limit);
      expect(res.statusCode, res.body).toBe(200);
      return res.json();
    };
    expect((await home(players[0], 2)).map(m => m.id)).toEqual([next.id, later.id]);
    expect((await home(gm, 1))[0]).toMatchObject({ id: next.id, confirmed: true });
    const rows = await home(players[0], 5);
    expect(rows.slice(2,4).every(m => !m.confirmed && !m.recommended_character)).toBe(true);
    expect(rows[4]).toMatchObject({ id: recommended.id, recommended_character: 'Liora' });
    expect((await home(players[3], 10)).every(m => !m.recommended_character)).toBe(true);
    expect((await request(players[0], 'GET', '/missions?limit=1')).json()[0].id).toBe(newest.id);
  });
  it('lists a narrator mesa with a single verified world despite a legacy mapping, rejects ambiguous links', async () => {
    const m=await mission(); await assign(m);
    const worldId='verified-'+randomUUID();
    await db.query("INSERT INTO user_foundry_map(email,role,world) VALUES($1,'GM','old-world')",[gm.email]);
    const helpers=await import('../src/services/foundryIdentity.js');
    async function link(world) {
      const proof=await helpers.createIdentityProof({worldId:world,foundryUserId:'gm-'+randomUUID(),isGM:true});
      await helpers.approveIdentityProof(proof.proofId,gm);
      await helpers.redeemIdentityProof(proof.proofId,proof.secret);
    }
    await link(worldId);
    const choices=await request(gm,'GET','/foundry/choices');
    expect(choices.statusCode,choices.body).toBe(200);
    expect(choices.json().some(row=>row.id===m.id)).toBe(true);
    await link('other-'+randomUUID());
    expect((await request(gm,'GET','/foundry/choices')).statusCode).toBe(409);
    await db.query('UPDATE user_foundry_map SET world=$2 WHERE email=$1',[gm.email,worldId]);
    expect((await request(gm,'GET','/foundry/choices')).statusCode).toBe(200);
  });
  it('creates for PLAYER without date, narrator or implicit enrollment; defaults two reserves', async () => {
    const m = await mission();
    expect(m.gm_id).toBeNull();
    expect(m.datetime).toBeNull();
    expect(m.max_reserves).toBe(2);
    expect(Number(m.player_count)).toBe(0);
  });
  it('last slots are not duplicated under concurrent requests; retries are idempotent', async () => {
    const m = await mission({
      maxReserves: 0
    });
    const results = await Promise.all(players.map(p => request(p, 'POST', `/missions/${m.id}/join`, {})));
    expect(results.filter(r => r.statusCode === 200)).toHaveLength(1);
    expect(results.filter(r => r.statusCode === 409)).toHaveLength(7);
    const winner = players[results.findIndex(r => r.statusCode === 200)];
    expect((await request(winner, 'POST', `/missions/${m.id}/join`, {})).statusCode).toBe(200);
    expect((await board.slotCounts(db.pool, m.id)).players).toBe(1);
  });
  it('manual requests occupy no slot and approval rejects full capacity', async () => {
    const m = await mission({
      approvalRequired: true,
      maxReserves: 0
    });
    await Promise.all(players.slice(0, 2).map(p => board.joinMission(m.id, p, {})));
    expect((await board.slotCounts(db.pool, m.id)).players).toBe(0);
    await board.participantAction(m.id, creator, players[0].id, 'APPROVE');
    await expect(board.participantAction(m.id, creator, players[1].id, 'APPROVE')).rejects.toMatchObject({
      statusCode: 409
    });
  });
  it('promotes FIFO after deadline/closure without rechecking changed levels; alerts after promotion', async () => {
    const m = await mission();
    for (const p of players.slice(0, 3)) await board.joinMission(m.id, p, {});
    await board.vacancyAlert(m.id, players[3], true);
    await board.participantAction(m.id, players[0], players[0].id, 'LEAVE');
    const p = (await db.query('SELECT type FROM mission_participants WHERE mission_id=$1 AND user_id=$2', [m.id, players[1].id])).rows[0];
    expect(p.type).toBe('PLAYER');
    expect((await db.query("SELECT 1 FROM user_notifications WHERE user_id=$1 AND type='VACANCY'", [players[3].id])).rows.length).toBe(1);
    await board.editMission(m.id, creator, {
      minLevel: 5,
      maxLevel: 10,
      registrationDeadline: '2000-01-01T00:00:00Z'
    });
    await board.transitionMission(m.id, creator, 'CLOSE_REGISTRATIONS');
    await board.participantAction(m.id, players[1], players[1].id, 'LEAVE');
    expect((await db.query('SELECT type FROM mission_participants WHERE mission_id=$1 AND user_id=$2', [m.id, players[2].id])).rows[0].type).toBe('PLAYER');
  });
  it('requires owned compatible character at min level four; allows later optional selection', async () => {
    const m = await mission({
      minLevel: 4
    });
    await expect(board.joinMission(m.id, players[0], {})).rejects.toMatchObject({
      statusCode: 400
    });
    const pc = (await db.query('INSERT INTO player_characters(user_id,name,level) VALUES($1,$2,4) RETURNING *', [players[0].id, 'Synthetic actor'])).rows[0];
    await expect(board.joinMission(m.id, players[1], {
      characterId: pc.id
    })).rejects.toMatchObject({
      statusCode: 400
    });
    await board.joinMission(m.id, players[0], {
      characterId: pc.id
    });
    const optional = await mission();
    await board.joinMission(optional.id, players[0], {});
    await board.participantAction(optional.id, players[0], players[0].id, 'CHARACTER', {
      characterId: pc.id
    });
  });
  it('only associated users administer; GM invitation requires acceptance', async () => {
    const m = await mission();
    const stranger = await user('GM');
    await expect(board.editMission(m.id, stranger, {
      title: 'Denied'
    })).rejects.toMatchObject({
      statusCode: 403
    });
    await expect(board.transitionMission(m.id, creator, 'START')).rejects.toMatchObject({
      statusCode: 409
    });
    await assign(m);
    expect((await db.query('SELECT gm_id FROM missions WHERE id=$1', [m.id])).rows[0].gm_id).toBe(gm.id);
    await expect(board.gmRequest(m.id, players[0], {
      kind: 'APPLICATION'
    })).rejects.toMatchObject({
      statusCode: 400
    });
  });
  async function openTable() {
    const m=await mission(); await assign(m);await board.joinMission(m.id,players[0],{});
    return (await board.transitionMission(m.id,gm,'START')).session;
  }
  it('deduplicates a concurrent standalone manual registration',async()=>{
    const principal=await user('GM_PRINCIPAL'), body={title:'Registro de teste',requestId:randomUUID()};
    const send=()=>request(principal,'POST','/sessions',body);
    const [a,b]=await Promise.all([send(),send()]);
    expect([a.statusCode,b.statusCode].sort()).toEqual([200,201]);
    expect(a.json().id).toBe(b.json().id);
  });
  it('paginates 605 tied events, authorizes actual sockets and rejects foreign replays',async()=>{
    const s=await openTable(), url='/sessions/'+s.id+'/session-events';
    await db.query(`INSERT INTO session_events(session_id,event_type,occurred_at,payload)
      SELECT $1,'SCENE_CHANGED','2025-01-01'::timestamp,jsonb_build_object('n',n) FROM generate_series(1,605) n`,[s.id]);
    const {registerClient}=await import('../src/ws/broadcast.js');
    const {EventEmitter}=await import('node:events');
    const principal=await user('GM_PRINCIPAL'), other=await user('GM');
    const sockets=[gm,principal,other,players[0]].map(u=>{
      const socket=Object.assign(new EventEmitter(),{readyState:1,log:[],send(msg){this.log.push(JSON.parse(msg).type);}});
      registerClient(socket,u.id);return socket;
    });
    try{
      const body={eventType:'SCENE_CHANGED',foundryEventId:randomUUID(),payload:{sceneName:'Vale'}};
      const post=data=>request(gm,'POST',url,data);
      const saved=await post(body);
      expect(saved.statusCode,saved.body).toBe(201);
      expect((await post(body)).json().duplicate).toBe(true);
      expect((await post({...body,payload:{}})).json().duplicate).toBeUndefined();
      const resource={playerId:players[0].id,actorName:'Lira',resourceType:'gold',delta:2,foundryEventId:randomUUID()};
      const r=await request(gm,'POST','/sessions/'+s.id+'/events',resource);
      expect(r.statusCode,r.body).toBe(201);
      const replay=await request(gm,'POST','/sessions/'+s.id+'/events',resource);
      expect(replay.json().duplicate,replay.body).toBe(true);
      for(const kind of ['SESSION_EVENT_LOGGED','SESSION_EVENT_CREATED'])
        expect(sockets.map(socket=>socket.log.filter(t=>t===kind).length)).toEqual([1,1,0,0]);
      for(const u of [other,players[0]])expect((await request(u,'GET',url)).statusCode).toBe(403);
      const legacy=(await request(gm,'GET',url)).json();
      expect(legacy).toHaveLength(500);expect(legacy.at(-1).id).toBe(saved.json().id);
      const ids=[];let next;
      do{
        const page=(await request(gm,'GET',url+'?page=1&limit=100'+(next?'&beforeId='+next:''))).json();
        ids.push(...page.items.map(e=>e.id));next=page.next;
      }while(next);
      expect(new Set(ids).size).toBe(606);expect(ids).toHaveLength(606);
      const b=await openTable();
      expect((await request(gm,'POST','/sessions/'+b.id+'/session-events',body)).json().duplicate).toBeUndefined();
    }finally{sockets.forEach(s=>s.emit('close'));}
  });
  it('does not regress presence when a delayed disconnect follows a reconnection',async()=>{
    const s=await openTable();
    for(const [type,sec] of [['CONNECTED',1],['RECONNECTED',4],['DISCONNECTED',3],['HEARTBEAT',2]]){
      const r=await request(gm,'POST','/sessions/'+s.id+'/session-events',{eventType:'PLAYER_'+type,playerId:players[0].id,occurredAt:'2026-01-01T00:00:0'+sec+'Z'});
      expect(r.statusCode,r.body).toBe(201);
    }
    const [row]=await attendance.attendanceList(s.id,gm);
    expect(row.left_at).toBeNull();expect(row.last_seen_at.toISOString()).toBe('2026-01-01T00:00:04.000Z');
  });
  it('Tharley must choose Vale or Farol explicitly, including retries, world contention and co-narration',async()=>{
    const a=await openTable(), b=await openTable(), other=await user('GM');
    const {selectTable,tableChoices}=await import('../src/services/sessionContext.js');
    const worldId='test-'+randomUUID(), identity={user:gm,worldId};
    const pick=(s,u=gm,extra={})=>selectTable(s.id,{user:u,worldId},{missionId:s.mission_id,worldId,...extra});
    expect((await tableChoices(gm,worldId)).map(m=>m.active_session_id)).toEqual(expect.arrayContaining([a.id,b.id]));
    await expect(pick(a,other)).rejects.toMatchObject({statusCode:403});
    await expect(pick(a,gm,{missionId:b.mission_id})).rejects.toMatchObject({statusCode:409});
    const both=await Promise.allSettled([pick(a),pick(b)]);
    expect(both.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    const [s,t]=both[0].status==='fulfilled'?[a,b]:[b,a];
    const ctx=await pick(s);
    expect(ctx.contextId).toBe(both.find(r=>r.status==='fulfilled').value.contextId);
    expect((await tableChoices(players[0],worldId)).map(m=>m.id)).toEqual([s.mission_id]);
    await db.query('UPDATE session_logs SET narrator_ids=array_append(narrator_ids,$1) WHERE id=$2',[other.id,s.id]);
    await expect(pick(s,other)).rejects.toMatchObject({statusCode:409});
    await selectTable(s.id,identity,ctx,true);
    const co=await pick(s,other);
    expect(co.contextId).not.toBe(ctx.contextId);
    await selectTable(s.id,{worldId,user:other},co,true);
    await pick(t);
    await expect(pick(s,gm,{contextId:ctx.contextId})).rejects.toMatchObject({statusCode:409});
    await board.transitionMission(s.mission_id,gm,'PAUSE');
    await expect(pick(s)).rejects.toMatchObject({statusCode:409});
    await expect(board.transitionMission(s.mission_id,gm,'START',{intent:'create',previousSessionId:null})).rejects.toMatchObject({statusCode:409});
  });
  it('keeps the roster, submitting GM and player actions isolated by world and active binding',async()=>{
    const worldId='world-'+randomUUID(), actorId='pc-'+randomUUID();
    const m=await mission();await assign(m);
    const pc=(await db.query("INSERT INTO player_characters(user_id,name,level,foundry_actor_id,foundry_world_id) VALUES($1,'Lira',4,$2,$3) RETURNING id",[players[0].id,actorId,worldId])).rows[0];
    await board.joinMission(m.id,players[0],{characterId:pc.id});
    const {session:s}=await board.transitionMission(m.id,gm,'START',{intent:'create',previousSessionId:null});
    const helpers=await import('../src/services/foundryIdentity.js');
    async function clientFor(u){
      const proof=await helpers.createIdentityProof({worldId,foundryUserId:u.id,isGM:u.id===gm.id});
      await helpers.approveIdentityProof(proof.proofId,u);
      const {token}=await helpers.redeemIdentityProof(proof.proofId,proof.secret);
      return (url,payload)=>app.inject({method:'POST',url,headers:{authorization:'Bearer '+token,'x-nimrod-key':'mission-audit-synthetic-key-only'},payload});
    }
    const lead=await clientFor(gm),player=await clientFor(players[0]);
    const select='/nimrod/sessions/'+s.id+'/select',url='/sessions/'+s.id+'/session-events';
    const ctx=(await lead(select,{missionId:m.id,worldId})).json();
    expect((await player(select,ctx)).json().actorId).toBe(actorId);
    expect((await request(players[0],'GET','/foundry/choices')).json().map(m=>m.id)).toEqual([m.id]);
    const snap=(await db.query("SELECT * FROM session_events WHERE session_id=$1 AND event_type='TABLE_SELECTED'",[s.id])).rows[0];
    expect(snap.payload.roster).toEqual([{userId:players[0].id,characterId:pc.id,levelAtStart:4}]);
    const event={...ctx,actorId,eventType:'PLAYER_CONNECTED',foundryEventId:randomUUID()};
    expect((await player(url,{...event,eventType:'SCENE_CHANGED'})).statusCode).toBe(403);
    expect((await player(url,{...event,actorId:'other'})).statusCode).toBe(403);
    expect((await player(url,{...event,worldId:'different'})).statusCode).toBe(403);
    const logged=await player(url,event);
    expect(logged.statusCode,logged.body).toBe(201);
    expect(logged.json()).toMatchObject({contextId:ctx.contextId,submittedBy:players[0].id,characterId:pc.id,schemaVersion:1});
    const delta={...ctx,actorId,foundryEventId:randomUUID(),resourceType:'gold',delta:2};
    const resource=await lead('/sessions/'+s.id+'/events',delta);
    expect(resource.statusCode,resource.body).toBe(201);
    expect(resource.json()).toMatchObject({registeredBy:gm.id,playerId:players[0].id,contextId:ctx.contextId});
    expect((await player('/sessions/'+s.id+'/events',delta)).json().duplicate).toBeUndefined();
    expect((await lead('/sessions/'+s.id+'/events',delta)).json().duplicate).toBe(true);
    await lead(select.replace('select','release'),ctx);
    const next=(await lead(select,{missionId:m.id,worldId})).json();
    expect((await player(url,{...event,contextId:next.contextId})).json().duplicate).toBeUndefined();
    expect((await player(url,event)).statusCode).toBe(409);
  });
  it('binds authenticated Foundry posts, handshakes, launches and retries to one epoch', async()=>{
    const s=await openTable(), other=await openTable();
    const helpers=await import('../src/services/foundryIdentity.js');
    const worldId='vale-'+randomUUID();
    await db.query("INSERT INTO user_foundry_map(email,role,world) VALUES ($1,'GM',$2),($3,'PLAYER',$2)",[gm.email,worldId,players[0].email]);
    const proof=await helpers.createIdentityProof({worldId,foundryUserId:'tharley',isGM:true});
    await helpers.approveIdentityProof(proof.proofId,gm);
    const client=await helpers.redeemIdentityProof(proof.proofId,proof.secret);
    const headers={authorization:'Bearer '+client.token,'x-nimrod-key':'mission-audit-synthetic-key-only'};
    const post=(url,payload)=>app.inject({method:'POST',url,headers,payload});
    const key='/nimrod/sessions/'+s.id;
    const hint='/foundry/launch?sessionId='+s.id+'&missionId='+s.mission_id;
    expect((await request(players[1],'GET',hint)).statusCode).toBe(403);
    expect((await request(players[0],'GET',hint)).statusCode).toBe(409);
    expect((await request(gm,'GET',hint.replace(s.mission_id,other.mission_id))).statusCode).toBe(409);
    expect((await request(gm,'GET','/foundry/launch')).statusCode).toBe(400);
    const hs=await post('/nimrod/handshake',{worldId});
    expect(hs.statusCode,hs.body).toBeLessThan(300);
    const {code}=hs.json();
    await board.linkMissionFoundrySession(s.id,gm,code);
    const linked=await app.inject({url:'/nimrod/handshake/status?code='+code,headers});
    expect(linked.json().sessionId).toBe(s.id);
    expect((await app.inject({url:'/nimrod/handshake/status?code='+code+'&worldId=wrong',headers})).statusCode).toBe(404);
    await db.query("UPDATE foundry_handshakes SET expires_at=NOW()-INTERVAL '1 hour' WHERE code=$1",[code]);
    expect((await app.inject({url:'/nimrod/handshake/status?code='+code,headers})).statusCode).toBe(404);
    await expect(board.linkMissionFoundrySession(s.id,gm,code)).rejects.toMatchObject({statusCode:409});
    expect((await post(key+'/select',{missionId:s.mission_id,worldId:'wrong'})).statusCode).toBe(403);
    const selected=await post(key+'/select',{missionId:s.mission_id,worldId});
    expect(selected.statusCode,selected.body).toBe(200);
    const ctx=selected.json();
    const url='/sessions/'+s.id+'/session-events';
    const event={...ctx,foundryEventId:randomUUID(),eventType:'SCENE_CHANGED',payload:{scene_id:'vale'}};
    const send=await post(url,event);
    expect(send.statusCode,send.body).toBe(201);
    expect((await post(url,event)).json().duplicate).toBe(true);
    expect((await post(url.replace(s.id,other.id),event)).statusCode).toBe(409);
    expect((await request(gm,'GET','/foundry/launch?sessionId='+other.id+'&missionId='+other.mission_id)).statusCode).toBe(409);
    const launched=await request(players[0],'GET',hint);
    expect(launched.statusCode,launched.body).toBe(200);
    const token=new URL(launched.json().url).searchParams.get('t');
    expect((await post('/nimrod/verify',{token})).statusCode).toBe(200);
    expect((await post(key+'/release',ctx)).statusCode).toBe(200);
    expect((await post('/nimrod/verify',{token})).statusCode).not.toBe(200);
    expect((await post(url,event)).json().duplicate).toBeUndefined();
    expect((await post(url,{...event,contextId:null})).statusCode).toBe(409);
    expect((await db.query('SELECT context_id FROM session_events WHERE foundry_event_id=$1',[event.foundryEventId])).rows).toEqual([{context_id:ctx.contextId}]);
  });
  it('site and Foundry simultaneous start reuse one session, pause/resume keep identities and history', async () => {
    const m = await mission();
    await assign(m);
    await board.joinMission(m.id, players[0], {});
    const results = await Promise.all([board.transitionMission(m.id, creator, 'START'), board.transitionMission(m.id, gm, 'START')]);
    expect(results[0].session.id).toBe(results[1].session.id);
    await expect(board.joinMission(m.id, players[1], {})).rejects.toMatchObject({
      statusCode: 409
    });
    await expect(board.transitionMission(m.id, creator, 'CANCEL', {
      reason: 'x'
    })).rejects.toMatchObject({
      statusCode: 409
    });
    const close = await request(creator, 'POST', `/sessions/${results[0].session.id}/close`, {});
    expect(close.statusCode, close.body).toBe(200);
    expect((await db.query('SELECT status FROM missions WHERE id=$1', [m.id])).rows[0].status).toBe('PAUSED');
    const replacement = await user('GM');
    await assign(m, replacement);
    await expect(board.transitionMission(m.id, gm, 'START')).rejects.toMatchObject({
      statusCode: 403
    });
    const next = await board.transitionMission(m.id, replacement, 'START');
    expect(next.session.id).not.toBe(results[0].session.id);
    expect(next.session.session_number).toBe(2);
    await expect(board.transitionMission(m.id, creator, 'FINISH', {})).rejects.toMatchObject({
      statusCode: 400
    });
    await board.transitionMission(m.id, creator, 'FINISH', {
      confirmed: true
    });
    await board.transitionMission(m.id, creator, 'REOPEN', {
      confirmed: true,
      reason: 'Continue'
    });
    expect((await db.query('SELECT COUNT(*)::int AS n FROM session_logs WHERE mission_id=$1', [m.id])).rows[0].n).toBe(2);
  });
  it('connection/reconnection does not confirm; duplicate confirmations have one audit event', async () => {
    const m = await mission();
    await assign(m);
    await board.joinMission(m.id, players[0], {});
    const {
      session
    } = await board.transitionMission(m.id, creator, 'START');
    await expect(attendance.recordConnection(session.id,{userId:players[0].id,eventType:'enter'})).rejects.toMatchObject({statusCode:409});
    const {selectTable}=await import('../src/services/sessionContext.js');
    const worldId='presence-'+randomUUID();
    const binding=await selectTable(session.id,{worldId,user:gm},{worldId,missionId:m.id});
    await attendance.recordConnection(session.id, {
      worldId,contextId:binding.contextId,userId: players[0].id,
      eventType: 'enter'
    });
    let rows = await attendance.attendanceList(session.id, players[0]);
    expect(rows[0].confirmed_at).toBeNull();
    expect(rows[0].connected).toBe(true);
    await Promise.all([attendance.confirmAttendance(session.id, players[0], players[0].id, true), attendance.confirmAttendance(session.id, players[0], players[0].id, true)]);
    await attendance.recordConnection(session.id, {
      worldId,contextId:binding.contextId,userId: players[0].id,
      eventType: 'leave'
    });
    await attendance.recordConnection(session.id, {
      worldId,contextId:binding.contextId,userId: players[0].id,
      eventType: 'reconnect'
    });
    rows = await attendance.attendanceList(session.id, players[0]);
    expect(rows[0].confirmed_at).not.toBeNull();
    expect((await db.query("SELECT COUNT(*)::int AS n FROM session_events WHERE session_id=$1 AND event_type='ATTENDANCE_CONFIRMED'", [session.id])).rows[0].n).toBe(1);
    await expect(attendance.confirmAttendance(session.id, players[1], players[0].id, true)).rejects.toMatchObject({
      statusCode: 403
    });
    await attendance.confirmAttendance(session.id, gm, players[0].id, false, 'Correction');
  });
  it('cancel/reactivate preserves participants, notifications and controlled state', async () => {
    const m = await mission();
    await board.joinMission(m.id, players[0], {});
    await expect(board.transitionMission(m.id, creator, 'CANCEL', {})).rejects.toMatchObject({
      statusCode: 400
    });
    await board.transitionMission(m.id, creator, 'CANCEL', {
      reason: 'Schedule conflict'
    });
    await board.transitionMission(m.id, creator, 'REACTIVATE', {
      reason: 'Resolved',
      confirmed: true
    });
    expect((await board.slotCounts(db.pool, m.id)).players).toBe(1);
    expect((await db.query("SELECT 1 FROM user_notifications WHERE mission_id=$1 AND type='CANCELLED'", [m.id])).rows.length).toBe(1);
  });
  it('Foundry identity requires authenticated approval and a one-use secret; code alone grants nothing', async () => {
    const identity = await import('../src/services/foundryIdentity.js');
    const proof = await identity.createIdentityProof({
      worldId: randomUUID(),
      foundryUserId: 'foundry-gm',
      isGM: true
    });
    expect(await identity.redeemIdentityProof(proof.proofId, proof.secret)).toEqual({
      pending: true
    });
    await expect(identity.approveIdentityProof(proof.proofId, players[0])).rejects.toMatchObject({
      statusCode: 403
    });
    await identity.approveIdentityProof(proof.proofId, gm);
    await expect(identity.redeemIdentityProof(proof.proofId, '0'.repeat(64))).rejects.toMatchObject({
      statusCode: 401
    });
    const result = await identity.redeemIdentityProof(proof.proofId, proof.secret);
    await expect(identity.redeemIdentityProof(proof.proofId, proof.secret)).rejects.toMatchObject({
      statusCode: 410
    });
    const context = await identity.foundryClient({
      headers: {
        authorization: `Bearer ${result.token}`
      }
    });
    expect(context.user.id).toBe(gm.id);
    const m = await mission();
    await assign(m);
    await board.joinMission(m.id, players[0], {});
    const [web, foundry] = await Promise.all([request(creator, 'POST', `/missions/${m.id}/start`, {}), app.inject({
      method: 'POST',
      url: `/nimrod/missions/${m.id}/start`,
      payload: {},
      headers: {
        authorization: `Bearer ${result.token}`
      }
    })]);
    expect(web.statusCode, web.body).toBe(200);
    expect(foundry.statusCode, foundry.body).toBe(200);
    expect(web.json().session.id).toBe(foundry.json().session.id);
    const denied = await app.inject({
      method: 'POST',
      url: `/nimrod/missions/${m.id}/start`,
      payload: {
        code: 'ANYCODE'
      }
    });
    expect(denied.statusCode).toBe(401);
    await db.query('DELETE FROM foundry_user_links WHERE world_id=$1', [result.worldId]);
    await expect(identity.foundryClient({
      headers: {
        authorization: `Bearer ${result.token}`
      }
    })).rejects.toMatchObject({
      statusCode: 401
    });
  });
  it('reopening and cancellation do not erase roster; late alerts do not reserve a seat', async () => {
    const m = await mission({
      maxReserves: 0
    });
    await board.joinMission(m.id, players[0], {});
    await board.vacancyAlert(m.id, players[1], true);
    await board.vacancyAlert(m.id, players[1], false);
    await board.vacancyAlert(m.id, players[2], true);
    await board.transitionMission(m.id, creator, 'CLOSE_REGISTRATIONS');
    await board.participantAction(m.id, players[0], players[0].id, 'LEAVE');
    expect((await board.slotCounts(db.pool, m.id)).players).toBe(0);
    expect((await db.query("SELECT user_id FROM user_notifications WHERE mission_id=$1 AND type='VACANCY'", [m.id])).rows.map(r => r.user_id)).toEqual([players[2].id]);
    await board.transitionMission(m.id, creator, 'OPEN_REGISTRATIONS');
    await board.joinMission(m.id, players[3], {});
  });
  it('unconfigured email is explicit and internal inbox remains private and persistent', async () => {
    const m = await mission({
      maxReserves: 0
    });
    await board.joinMission(m.id, players[0], {});
    await expect(board.vacancyAlert(m.id, players[1], true, true)).rejects.toMatchObject({
      statusCode: 503
    });
    await board.vacancyAlert(m.id, players[1], true, false);
    await board.participantAction(m.id, players[0], players[0].id, 'LEAVE');
    const mine = await request(players[1], 'GET', '/notifications');
    expect(mine.json().items.length).toBe(1);
    expect(mine.json().items[0]).toMatchObject({ mission_title: m.title, unread_count: 1 });
    expect((await request(players[2], 'GET', '/notifications')).json().items.length).toBe(0);
    expect((await request(players[2], 'PATCH', `/notifications/${mine.json().items[0].id}`, {})).statusCode).toBe(404);
    expect((await request(players[1], 'PATCH', `/notifications/${mine.json().items[0].id}`, {})).statusCode).toBe(200);
    expect((await request(players[1], 'GET', '/notifications')).json().items[0].unread_count).toBe(0);
  });
  it('ratings never inflate counts and input is validated on the real API', async () => {
    const m = await mission();
    for (const p of players.slice(0, 3)) await board.joinMission(m.id, p, {});
    await db.query('INSERT INTO mission_ratings(mission_id,user_id,stars) VALUES($1,$2,3),($1,$3,5)', [m.id, players[0].id, players[1].id]);
    const item = (await request(creator, 'GET', `/missions/${m.id}`)).json();
    expect(Number(item.player_count)).toBe(1);
    expect(Number(item.reserve_count)).toBe(2);
    expect(Number(item.avg_rating)).toBe(4);
    expect((await request(creator, 'POST', '/missions', {
      title: 123,
      description: 'bad'
    })).statusCode).toBe(400);
    expect((await request(creator, 'PATCH', `/missions/${m.id}`, {
      maxPlayers: 0
    })).statusCode).toBe(400);
    expect((await request(players[0], 'POST', '/missions/not-a-uuid/join', {})).statusCode).toBe(400);
  });
  it('does not identify a heartbeat by visible name or forged payload IDs',async()=>{
    const m=await mission();await assign(m);await board.joinMission(m.id,players[0],{});
    const {session}=await board.transitionMission(m.id,creator,'START');
    // Existing session from before migration 055, never selected in the new panel.
    expect(session.context_required).toBe(true);
    await db.query('UPDATE session_logs SET context_required=false WHERE id=$1',[session.id]);
    const response=await app.inject({method:'POST',url:`/sessions/${session.id}/session-events`,headers:{'x-nimrod-key':'mission-audit-synthetic-key-only'},payload:{
      eventType:'PLAYER_HEARTBEAT',foundryName:players[0].display_name,
      payload:{user_id:players[0].id,display_name:players[0].display_name,is_gm:true}
    }});
    expect(response.statusCode,response.body).toBe(201);expect(response.json().playerId).toBeNull();expect(response.json().payload.user_id).toBeUndefined();expect(response.json().payload.is_gm).toBeUndefined();
    expect((await db.query('SELECT COUNT(*)::int AS n FROM session_attendance WHERE session_id=$1',[session.id])).rows[0].n).toBe(0);
  });
  it('keeps notices and linked polls compatible, and disallows forced enrollment by legacy invite',async()=>{
    const notice=await request(creator,'POST','/missions',{kind:'NOTICE',title:'Synthetic notice',description:'Keep existing notice',pollQuestion:'Synthetic question?',pollOptions:['Yes','No']});
    expect(notice.statusCode,notice.body).toBe(201);expect(notice.json().kind).toBe('NOTICE');expect(notice.json().datetime).toBeNull();expect(notice.json().poll.options.length).toBe(2);
    const m=await mission();
    const legacy=await request(creator,'POST',`/missions/${m.id}/invite`,{userId:gm.id});expect(legacy.statusCode).toBe(409);
    const invite=await request(creator,'POST',`/missions/${m.id}/invite`,{userId:gm.id,kind:'GM'});expect(invite.statusCode,invite.body).toBe(200);
    expect((await board.slotCounts(db.pool,m.id)).players).toBe(0);
  });
  it('opens registrations during PAUSED while preserving past session roster', async () => {
    const m = await mission({
      maxPlayers: 2
    });
    await assign(m);
    await board.joinMission(m.id, players[0], {});
    const first = await board.transitionMission(m.id, creator, 'START');
    await board.transitionMission(m.id, creator, 'PAUSE');
    await board.transitionMission(m.id, gm, 'OPEN_REGISTRATIONS');
    await board.joinMission(m.id, players[1], {});
    expect((await db.query('SELECT status,registrations_open FROM missions WHERE id=$1', [m.id])).rows[0]).toEqual({
      status: 'PAUSED',
      registrations_open: true
    });
    const second = await board.transitionMission(m.id, gm, 'START');
    expect(first.session.player_ids).toEqual([players[0].id]);
    expect(second.session.player_ids).toEqual([players[0].id, players[1].id]);
  });
  it('fallback code links only an authorized session and never grants administration', async () => {
    const m = await mission();
    await assign(m);
    await board.joinMission(m.id, players[0], {});
    const {
      session
    } = await board.transitionMission(m.id, creator, 'START');
    const code = randomUUID().slice(0, 7).toUpperCase();
    await db.query('INSERT INTO foundry_handshakes(code,world_id,expires_at) VALUES($1,$2,NOW()+INTERVAL \'10 minutes\')', [code, 'synthetic-world']);
    await expect(board.linkMissionFoundrySession(session.id, players[1], code)).rejects.toMatchObject({
      statusCode: 403
    });
    const linked = await request(creator, 'POST', `/sessions/${session.id}/link-foundry`, {
      code
    });
    expect(linked.statusCode, linked.body).toBe(200);
    expect((await db.query('SELECT gm_id FROM missions WHERE id=$1', [m.id])).rows[0].gm_id).toBe(gm.id);
    const second = await mission();
    await assign(second);
    await board.joinMission(second.id, players[0], {});
    await expect(board.transitionMission(second.id, creator, 'START', {
      code
    })).rejects.toMatchObject({
      statusCode: 400
    });
    expect((await db.query('SELECT COUNT(*)::int AS n FROM session_logs WHERE mission_id=$1', [second.id])).rows[0].n).toBe(0);
  });
  it('replays a closed session from real PostgreSQL without revealing the GM scene', async ()=>{
    const m=await mission();await assign(m);await board.joinMission(m.id,players[0],{});
    const {session}=await board.transitionMission(m.id,gm,'START');
    await db.query(`INSERT INTO session_events(session_id,mission_id,event_type,occurred_at,player_id,actor_name,payload) VALUES
      ($1,$2,'SCENE_SNAPSHOT',NOW(),NULL,'Hidden scene',$3),
      ($1,$2,'DICE_ROLLED',NOW()+INTERVAL '1 second',$4,'Own player',$5),
      ($1,$2,'DICE_ROLLED',NOW()+INTERVAL '2 seconds',NULL,'Secret roll',$6)`,
      [session.id,m.id,JSON.stringify({scene_id:'secret',scene_name:'Hidden scene',tokens:[]}),players[0].id,JSON.stringify({visibility:'public',rolls:[{formula:'1d20',total:16}]}),JSON.stringify({visibility:'blind',rolls:[{formula:'1d20',total:20}]})]);
    expect((await request(gm,'GET','/sessions/'+session.id+'/replay')).statusCode).toBe(409);
    await board.transitionMission(m.id,gm,'FINISH',{confirmed:true});
    const full=await request(gm,'GET','/sessions/'+session.id+'/replay');
    expect(full.statusCode,full.body).toBe(200);expect(full.json().events.some(e=>e.type==='SCENE_SNAPSHOT')).toBe(true);
    const own=await request(players[0],'GET','/sessions/'+session.id+'/replay');
    expect(own.statusCode,own.body).toBe(200);expect(own.json().events.filter(e=>e.type==='DICE_ROLLED')).toHaveLength(1);
    expect(own.body).not.toContain('Hidden scene');expect(own.body).not.toContain('Secret roll');
    expect((await request(players[1],'GET','/sessions/'+session.id+'/replay')).statusCode).toBe(403);
  });
  it('upgrades legacy rows without inventing narrator or levels; refuses duplicate open sessions', async () => {
    const client = await db.pool.connect();
    try {
      const schema = `migration_audit_${randomUUID().replaceAll('-', '')}`;
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET search_path TO ${schema}`);
      const directory = new URL('../migrations/', import.meta.url);
      const files = (await readdir(directory)).filter(f => f.endsWith('.sql') && Number(f.slice(0, 3)) < 34).sort();
      for (const file of files) await client.query(await readFile(new URL(file, directory), 'utf8'));
      const creatorId = randomUUID(),
        gmId = randomUUID(),
        missionId = randomUUID();
      await client.query("INSERT INTO users(id,email,name,display_name,role) VALUES($1,'creator@example.test','Creator','Creator','PLAYER'),($2,'gm@example.test','GM','GM','GM')", [creatorId, gmId]);
      await client.query("INSERT INTO missions(id,creator_id,title,description,datetime,level) VALUES($1,$2,'Legacy','Preserve',NOW(),'Veteranos')", [missionId, creatorId]);
      await client.query('INSERT INTO mission_participants(mission_id,user_id) VALUES($1,$2)', [missionId, creatorId]);
      const arc = (await client.query("INSERT INTO mission_arcs(mission_id,title,primary_gm_id) VALUES($1,'Legacy arc',$2) RETURNING id", [missionId, gmId])).rows[0];
      await client.query("INSERT INTO session_logs(title,opened_by,primary_gm_id,arc_id) VALUES('Legacy session',$1,$1,$2)", [gmId, arc.id]);
      await client.query(await readFile(new URL('034_mission_lifecycle_states.sql', directory), 'utf8'));
      const migration = await readFile(new URL('035_mission_board.sql', directory), 'utf8');
      await client.query(migration);
      const row = (await client.query('SELECT * FROM missions WHERE id=$1', [missionId])).rows[0];
      expect(row.gm_id).toBe(gmId);
      expect(row.min_level).toBeNull();
      expect(row.level).toBe('Veteranos');
      expect((await client.query('SELECT approval_status FROM mission_participants')).rows[0].approval_status).toBe('APPROVED');
      expect((await client.query('SELECT mission_id FROM session_logs')).rows[0].mission_id).toBe(missionId);
      await expect(client.query("INSERT INTO session_logs(title,opened_by,primary_gm_id,mission_id) VALUES('Duplicate',$1,$1,$2)", [gmId, missionId])).rejects.toMatchObject({
        code: '23505'
      });
      await client.query(migration); // migration itself remains repeatable
      await client.query('DROP INDEX uq_mission_open_session');
      await client.query("INSERT INTO session_logs(title,opened_by,primary_gm_id,mission_id) VALUES('Legacy duplicate',$1,$1,$2)", [gmId, missionId]);
      await expect(client.query(migration)).rejects.toThrow(/Multiple open sessions/);
      await client.query('ROLLBACK');
      expect((await client.query('SELECT COUNT(*)::int AS n FROM session_logs')).rows[0].n).toBe(2);
    } finally {
      await client.query('ROLLBACK');
      await client.query('SET search_path TO public');
      client.release();
    }
  });
});
