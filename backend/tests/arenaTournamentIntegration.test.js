import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
import {source,profile,selection as legacySelection} from './arenaFixtures.js';
const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection){const u=new URL(connection);if(u.hostname!=='127.0.0.1'||u.port!=='55439'||u.pathname!=='/arena_test')throw Error('Disposable Arena database required.');}
describe.runIf(Boolean(connection))('Real tournament registration, brackets, shared worker and historical settlement in disposable PostgreSQL',()=>{
  let db,app,tournaments,worker,gm,player,other,config;
  const req=(user,method,url,payload)=>app.inject({method,url,payload,headers:{'x-test-user':user?.id||''}});
  const create=async(format='single',size=4,edition='2024',level=3)=>{const r=await req(gm,'POST','/arena/tournaments',{name:'Synthetic tournament',format,size,edition,level});expect(r.statusCode,r.body).toBe(201);return r.json();};
  const view=async id=>{const r=await req(gm,'GET',`/arena/tournaments/${id}`);expect(r.statusCode,r.body).toBe(200);return r.json();};
  const npc=async(level=3,edition='2024')=>{const n=buildNpcTemplate(edition==='2024'?'fighter-champion-2024':'fighter-bulwark',level);return (await db.query(`INSERT INTO arena_npcs(name,profile,strategy,active,categories,created_by,modes) VALUES($1,$2,'aggressive',TRUE,$3,$4,ARRAY['tournament']) RETURNING *`,[n.name,JSON.stringify(n.profile),n.categories,gm.id])).rows[0];};
  const fill=async t=>{for(let n=0;n<t.size;n++){const i=await npc(t.level,t.rules_version==='SRD-5.1-2014'?'2014':'2024'),r=await req(gm,'POST',`/arena/tournaments/${t.id}/npcs`,{npcId:i.id});expect(r.statusCode,r.body).toBe(200);}};
  beforeAll(async()=>{
    const {default:pg}=await import('pg'),setup=new pg.Client({connectionString:connection});await setup.connect();const schema='arena_tournament_'+randomUUID().replaceAll('-','');await setup.query('CREATE SCHEMA '+schema);await setup.end();
    const url=new URL(connection);url.searchParams.set('options','-csearch_path='+schema);vi.stubEnv('DATABASE_URL',url.toString());db=await import('../src/db/index.js');await db.runMigrations();
    const user=async role=>(await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *',[randomUUID(),randomUUID()+'@arena.invalid','Synthetic tournament user',role])).rows[0];gm=await user('GM');player=await user('PLAYER');other=await user('PLAYER');
    config={...(await db.query('SELECT config FROM arena_settings WHERE id=TRUE')).rows[0].config,currencyMode:'nimrod',entryGold:0,winGold:0,winXp:0,winReputation:0,lossReputation:0,dailyLimit:100,items:[],maxRounds:100};await db.query('UPDATE arena_settings SET config=$1 WHERE id=TRUE',[JSON.stringify(config)]);
    app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e.statusCode||500).send({error:e.message}));app.addHook('preHandler',async r=>{r.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[r.headers['x-test-user']||''])).rows[0];});await app.register((await import('../src/routes/arena.js')).arenaRoutes);
    tournaments=await import('../src/services/arena/tournamentService.js');worker=await import('../src/jobs/arenaWorker.js');
  });
  afterAll(async()=>{await app?.close();await db?.pool.end();vi.unstubAllEnvs();});
  it('requires authentication, GM administration, exact levels, edition and authorized tournament NPCs',async()=>{
    expect((await req(null,'GET','/arena/tournaments')).statusCode).toBe(401);expect((await req(player,'POST','/arena/tournaments',{name:'Not GM',format:'single',size:2,edition:'2024',level:3})).statusCode).toBe(403);
    const t=await create(),wrong=await npc(2),old=await npc(3,'2014');
    for(const n of [wrong,old])expect((await req(gm,'POST',`/arena/tournaments/${t.id}/npcs`,{npcId:n.id})).statusCode).toBe(400);
    expect((await req(player,'POST',`/arena/tournaments/${t.id}/start`)).statusCode).toBe(403);expect((await req(gm,'POST',`/arena/tournaments/${t.id}/start`)).statusCode).toBe(409);
    await req(gm,'POST',`/arena/tournaments/${t.id}/cancel`);
  });
  it('completes single and double elimination with the same real worker, without extra championship currency or fabricated matches',async()=>{
    for(const format of ['single','double']){
      const t=await create(format);await fill(t);expect((await req(gm,'POST',`/arena/tournaments/${t.id}/start`)).statusCode).toBe(200);
      for(let budget=0;budget<40;budget++){
        await tournaments.driveTournament(t.id);const state=await view(t.id);if(state.status==='completed')break;
        const ready=state.games.filter(g=>g.attempt?.status==='queued');if(ready.length)expect(await worker.processNextMatch()).toBe(true);
        else if(state.blocked_reason){const draw=state.games.find(g=>g.status==='ready'&&g.attempt?.status==='completed');expect(draw,state.blocked_reason).toBeTruthy();const retry=await req(gm,'POST',`/arena/tournaments/${t.id}/games/${draw.id}/retry`);expect(retry.statusCode,retry.body).toBe(200);}
      }
      const done=await view(t.id);expect(done.status).toBe('completed');expect(done.champion_id).toBeTruthy();
      const matches=(await db.query('SELECT m.* FROM arena_tournament_attempts a JOIN arena_matches m ON m.id=a.match_id WHERE a.tournament_id=$1',[t.id])).rows;
      expect(matches.length).toBeGreaterThanOrEqual(format==='single'?3:6);expect(matches.every(m=>m.status==='completed'&&m.engine_version==='arena-3.1.0'&&m.rules_version==='SRD-5.2.1-2024')).toBe(true);
      expect((await db.query('SELECT 1 FROM arena_reward_ledger WHERE match_id=ANY($1::uuid[])',[matches.map(m=>m.id)])).rowCount).toBe(0);
      await expect(db.query("UPDATE arena_tournaments SET level=4 WHERE id=$1",[t.id])).rejects.toThrow('terminal');
    }
  },30000);
  it('cannot cancel a queued/running duel, and never advances a cancelled duel without a new valid attempt',async()=>{
    const t=await create('single',2);await fill(t);await req(gm,'POST',`/arena/tournaments/${t.id}/start`);await tournaments.driveTournament(t.id);
    const before=await view(t.id),game=before.games.find(g=>g.attempt?.status==='queued');expect(game).toBeTruthy();expect((await req(gm,'POST',`/arena/tournaments/${t.id}/cancel`)).statusCode).toBe(409);
    const claimed=await worker.claimMatch();expect(claimed.id).toBe(game.attempt.matchId);const arena=await import('../src/services/arena/arenaService.js');await arena.finishMatch(claimed.id,claimed.lease,null,'Synthetic cancellation',0);
    await tournaments.driveTournament(t.id);const blocked=await view(t.id);expect(blocked.status).toBe('running');expect(blocked.champion_id).toBeNull();expect(blocked.blocked_reason).toContain('empatado ou cancelado');
    expect((await req(gm,'POST',`/arena/tournaments/${t.id}/games/${game.id}/retry`)).statusCode).toBe(200);expect(await worker.processNextMatch()).toBe(true);await tournaments.driveTournament(t.id);expect((await view(t.id)).status).toBe('completed');
  });
  it('requires the actual owner consent and allows withdrawal for future duels without changing the source or free-Arena consent',async()=>{
    const p=profile(),s=source(p),c=(await db.query(`INSERT INTO player_characters(id,user_id,name,level,gold,arena_source) VALUES($1,$2,$3,$4,17,$5) RETURNING *`,[randomUUID(),player.id,p.name,p.level,JSON.stringify(s)])).rows[0];
    const arena=await import('../src/services/arena/arenaService.js');await arena.approveCharacter(c.id,legacySelection,gm.id);
    const t=await create('single',2,'2014',p.level),v=await view(t.id),body={characterId:c.id,strategy:'balanced',quoteHash:v.quoteHash};
    expect((await req(other,'POST',`/arena/tournaments/${t.id}/entries`,body)).statusCode).toBe(403);expect((await req(player,'POST',`/arena/tournaments/${t.id}/entries`,{...body,quoteHash:'a'.repeat(64)})).statusCode).toBe(409);
    expect((await req(player,'POST',`/arena/tournaments/${t.id}/entries`,body)).statusCode).toBe(200);const n=await npc(p.level,'2014');await req(gm,'POST',`/arena/tournaments/${t.id}/npcs`,{npcId:n.id});await req(gm,'POST',`/arena/tournaments/${t.id}/start`);
    expect((await req(player,'POST',`/arena/tournaments/${t.id}/withdraw`,{characterId:c.id})).statusCode).toBe(200);await tournaments.driveTournament(t.id);expect((await view(t.id)).blocked_reason).toContain('Inscrição retirada');
    expect((await db.query('SELECT * FROM arena_registrations WHERE character_id=$1',[c.id])).rowCount).toBe(0);expect((await db.query('SELECT gold,arena_source FROM player_characters WHERE id=$1',[c.id])).rows[0]).toEqual({gold:17,arena_source:s});
    await req(gm,'POST',`/arena/tournaments/${t.id}/cancel`);
  });
});
