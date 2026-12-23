import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import Fastify from 'fastify';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection){const u=new URL(connection);if(u.hostname!=='127.0.0.1'||u.port!=='55439'||u.pathname!=='/arena_test')throw Error('Disposable Arena database required.');}
describe.runIf(Boolean(connection))('Explicit adapted tournament rules through the actual API, PostgreSQL and worker',()=>{
  let db,app,gm,player,other,c1,c2,tournaments,worker,originalConfig;
  const req=(user,method,url,payload)=>app.inject({method,url,payload,headers:{'x-test-user':user?.id||''}});
  const create=async(format='single',size=2,edition='arena')=>{const r=await req(gm,'POST','/arena/tournaments',{name:'Regulamento sintético',level:6,edition,format,size});expect(r.statusCode,r.body).toBe(201);return r.json();};
  const view=async id=>(await req(gm,'GET',`/arena/tournaments/${id}`)).json();
  const register=async(t,c,user)=>req(user,'POST',`/arena/tournaments/${t.id}/entries`,{characterId:c.id,strategy:'balanced',quoteHash:(await view(t.id)).quoteHash});
  beforeAll(async()=>{
    const {default:pg}=await import('pg'),setup=new pg.Client({connectionString:connection});await setup.connect();const schema='arena_regulation_'+randomUUID().replaceAll('-','');await setup.query('CREATE SCHEMA '+schema);await setup.end();
    const url=new URL(connection);url.searchParams.set('options','-csearch_path='+schema);vi.stubEnv('DATABASE_URL',url.toString());db=await import('../src/db/index.js');await db.runMigrations();
    const user=async role=>(await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *',[randomUUID(),randomUUID()+'@arena.invalid','Synthetic regulation user',role])).rows[0];gm=await user('GM');player=await user('PLAYER');other=await user('PLAYER');
    originalConfig={...(await db.query('SELECT config FROM arena_settings')).rows[0].config,currencyMode:'foundry-gp',entryGold:7,winGold:13,winXp:9,winReputation:4,lossReputation:2,items:[{name:'synthetic prize',quantity:1}]};await db.query('UPDATE arena_settings SET config=$1',[JSON.stringify(originalConfig)]);
    const corpus=JSON.parse(readFileSync(new URL('./fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
    const add=async(classId,user)=>{const c=corpus.find(c=>c.level===6&&c.arena_source?.items.filter(i=>i.type==='class').length===1&&c.arena_source.items.some(i=>i.type==='class'&&i.system.identifier===classId));expect(c).toBeTruthy();return (await db.query(`INSERT INTO player_characters(id,user_id,name,level,gold,arena_source,foundry_actor_id,foundry_world_id) VALUES($1,$2,$3,6,37,$4,$5,'synthetic-regulation-world') RETURNING *`,[randomUUID(),user.id,'Synthetic '+classId,JSON.stringify(c.arena_source),randomUUID()])).rows[0];};
    c1=await add('barbarian',player);c2=await add('wizard',other);
    app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e.statusCode||500).send({error:e.message}));app.addHook('preHandler',async r=>{r.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[r.headers['x-test-user']||''])).rows[0];});await app.register((await import('../src/routes/arena.js')).arenaRoutes);
    tournaments=await import('../src/services/arena/tournamentService.js');worker=await import('../src/jobs/arenaWorker.js');
  });
  afterAll(async()=>{await app?.close();await db?.pool.end();vi.unstubAllEnvs();});
  it('exposes the actual versioned terms, preserves official admission, and leaves settings and sources intact',async()=>{
    expect((await req(null,'GET','/arena/regulation')).statusCode).toBe(401);const terms=await req(player,'GET','/arena/regulation');expect(terms.statusCode).toBe(200);expect(terms.json().classes).toHaveLength(12);
    const overview=await req(player,'GET','/arena');expect(overview.statusCode,overview.body).toBe(200);const c=overview.json().characters.find(c=>c.id===c1.id);expect(c.profile).toBeNull();expect(c.regulation.profile).toMatchObject({format:4,rules:'NIMROD-ARENA-1',level:6});
    const official=await create('single',2,'2024');expect((await register(official,c1,player)).statusCode).toBe(400);
    expect((await db.query('SELECT config FROM arena_settings')).rows[0].config).toEqual(originalConfig);expect((await db.query('SELECT arena_source,gold FROM player_characters WHERE id=$1',[c1.id])).rows[0]).toEqual({arena_source:c1.arena_source,gold:37});
  });
  it('requires ownership and explicit current consent, accepts complete classes without official approval and refuses profile injection',async()=>{
    const t=await create(),quote=(await view(t.id)).quoteHash;
    expect((await register(t,c1,other)).statusCode).toBe(403);expect((await req(player,'POST',`/arena/tournaments/${t.id}/entries`,{characterId:c1.id,strategy:'balanced',quoteHash:'a'.repeat(64)})).statusCode).toBe(409);
    expect((await req(player,'POST',`/arena/tournaments/${t.id}/entries`,{characterId:c1.id,strategy:'balanced',quoteHash:quote,profile:{format:4,maxHp:999}})).statusCode).toBe(400);
    expect((await register(t,c1,player)).statusCode).toBe(200);expect((await register(t,c2,other)).statusCode).toBe(200);
    expect((await db.query('SELECT 1 FROM arena_combatants WHERE character_id=ANY($1::uuid[])',[[c1.id,c2.id]])).rowCount).toBe(0);expect((await db.query('SELECT 1 FROM arena_registrations')).rowCount).toBe(0);
  });
  it('rejects incomplete regulation terms and nonzero fees in PostgreSQL without changing existing or global settings',async()=>{
    const t=await create();for(const change of [s=>{s.arenaRegulation.version=null;},s=>{s.arenaRegulation.policyHash=null;},s=>{s.entryGold=1;},s=>{s.items=[{name:'not allowed',quantity:1}];}]){const settings=structuredClone(t.settings);change(settings);await expect(db.query('UPDATE arena_tournaments SET settings=$1 WHERE id=$2',[JSON.stringify(settings),t.id])).rejects.toMatchObject({code:'23514'});}
    expect((await view(t.id)).settings).toEqual(t.settings);expect((await db.query('SELECT config FROM arena_settings')).rows[0].config).toEqual(originalConfig);
  });
  it('completes adapted single and double elimination with real character/NPC snapshots and no money, official ranking, reputation or approval writes',async()=>{
    for(const format of ['single','double']){
      const t=await create(format,4);expect(t).toMatchObject({rules_version:'NIMROD-ARENA-1',settings:{entryGold:0,winGold:0,winXp:0,winReputation:0,lossReputation:0,items:[]}});
      for(const [c,u]of [[c1,player],[c2,other]]){const r=await register(t,c,u);expect(r.statusCode,r.body).toBe(200);}
      for(const id of ['fighter-bulwark','rogue-duelist']){
        const model=buildNpcTemplate(id,6),n=(await db.query(`INSERT INTO arena_npcs(name,profile,strategy,active,categories,created_by,modes) VALUES($1,$2,'balanced',TRUE,$3,$4,ARRAY['tournament']) RETURNING *`,[model.name,JSON.stringify(model.profile),model.categories,gm.id])).rows[0];
        const added=await req(gm,'POST',`/arena/tournaments/${t.id}/npcs`,{npcId:n.id});expect(added.statusCode,added.body).toBe(200);expect((await db.query('SELECT profile FROM arena_npcs WHERE id=$1',[n.id])).rows[0].profile).toEqual(n.profile);
        const entry=(await db.query('SELECT profile FROM arena_tournament_entries WHERE tournament_id=$1 AND npc_id=$2',[t.id,n.id])).rows[0].profile;
        expect(entry).toMatchObject(id==='fighter-bulwark'?{baseMaxHp:66,hpBonus:3,maxHp:69}:{baseMaxHp:66,hpBonus:0,maxHp:66});
      }
      const started=await req(gm,'POST',`/arena/tournaments/${t.id}/start`);expect(started.statusCode,started.body).toBe(200);
      for(let budget=0;budget<45;budget++){
        await tournaments.driveTournament(t.id);const state=await view(t.id);if(state.status==='completed')break;
        if(state.games.some(g=>g.attempt?.status==='queued'))expect(await worker.processNextMatch()).toBe(true);
        else {const draw=state.games.find(g=>g.status==='ready'&&g.attempt?.status==='completed');expect(draw,state.blocked_reason).toBeTruthy();expect((await req(gm,'POST',`/arena/tournaments/${t.id}/games/${draw.id}/retry`)).statusCode).toBe(200);}
      }
      expect((await view(t.id)).status).toBe('completed');
      const matches=(await db.query('SELECT m.* FROM arena_tournament_attempts a JOIN arena_matches m ON m.id=a.match_id WHERE a.tournament_id=$1',[t.id])).rows;expect(matches.length).toBeGreaterThan(0);expect(matches.every(m=>m.engine_version==='arena-regulation-1.0.0'&&!m.ranked&&m.status==='completed'&&m.snapshots.every(s=>s.profile.format===4))).toBe(true);
      for(const table of ['arena_currency_operations','arena_reward_ledger','arena_rankings','arena_combatants'])expect((await db.query('SELECT 1 FROM '+table)).rowCount).toBe(0);
      for(const c of [c1,c2])expect((await db.query('SELECT gold,arena_source FROM player_characters WHERE id=$1',[c.id])).rows[0]).toEqual({gold:37,arena_source:c.arena_source});expect((await db.query('SELECT config FROM arena_settings')).rows[0].config).toEqual(originalConfig);
    }
  },30000);
  it('rechecks the authoritative class identity before each duel, while excluded inventory changes do not change the normalized package',async()=>{
    const t=await create();await register(t,c1,player);await register(t,c2,other);await req(gm,'POST',`/arena/tournaments/${t.id}/start`);
    const source=structuredClone(c1.arena_source);source.items.find(i=>i.type==='class').system.identifier='fighter';await db.query('UPDATE player_characters SET arena_source=$1 WHERE id=$2',[JSON.stringify(source),c1.id]);await tournaments.driveTournament(t.id);expect((await view(t.id)).blocked_reason).toContain('ficha mudou');
    await db.query('UPDATE player_characters SET arena_source=$1 WHERE id=$2',[JSON.stringify(c1.arena_source),c1.id]);expect((await req(player,'POST',`/arena/tournaments/${t.id}/withdraw`,{characterId:c1.id})).statusCode).toBe(200);await tournaments.driveTournament(t.id);expect((await view(t.id)).blocked_reason).toContain('Inscrição retirada');
  });
});
