import {beforeAll,afterAll,beforeEach,describe,it,expect} from 'vitest';
import Fastify from 'fastify';
import {randomUUID} from 'node:crypto';
import {profile,strong,weak,harmless,source,selection} from './arenaFixtures.js';

const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection) {
  const u=new URL(connection);
  if(u.hostname!=='127.0.0.1' || u.port!=='55439' || u.pathname!=='/arena_test')throw new Error('Use only the disposable Arena test database on loopback:55439/arena_test.');
  process.env.DATABASE_URL=connection;
}
describe.runIf(Boolean(connection))('Arena — real PostgreSQL, HTTP routes and worker_threads',()=>{
  let db,arena,worker,ranking,app,gm,player,character,defaults;
  const req=(user,method,url,payload)=>app.inject({method,url,payload,headers:{'x-test-user':user?.id || ''}});
  const enroll=async(c=character,u=player,key=randomUUID(),strategy='aggressive')=>req(u,'POST','/arena/matches',{characterId:c.id,strategy,requestKey:key,quoteHash:(await arena.overview(u.id)).quoteHash});
  const getRow=async(id)=> (await db.query('SELECT * FROM arena_matches WHERE id=$1',[id])).rows[0];
  async function user(role='PLAYER') {
    const id=randomUUID();return (await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *',[id,`${id}@arena.invalid`,'Arena Test',role])).rows[0];
  }
  async function createCharacter(owner,p=strong()) {
    const id=randomUUID(),s=source(p);
    const c=(await db.query(`INSERT INTO player_characters(id,user_id,name,level,gold,arena_source) VALUES($1,$2,$3,$4,100,$5) RETURNING *`,[id,owner.id,p.name,p.level,JSON.stringify(s)])).rows[0];
    // Fixture approval uses the same hash/profile contract as the GM adapter.
    const {sourceHash}=await import('../src/services/arena/characterAdapter.js');
    await db.query('INSERT INTO arena_combatants(character_id,profile,source_hash,approved_by) VALUES($1,$2,$3,$4)',[id,JSON.stringify(p),sourceHash(s),gm.id]);
    return c;
  }
  const npc=async(p=weak())=>arena.saveNpc({name:'Validated Test Gladiator',profile:p,strategy:'aggressive',active:true,categories:[1]},gm.id);
  async function settings(changes) {const c={...defaults,...changes};await db.query('UPDATE arena_settings SET config=$1 WHERE id=TRUE',[JSON.stringify(c)]);return c;}
  async function complete(res) {
    expect(res.statusCode,res.body).toBe(202);
    expect(await worker.processNextMatch()).toBe(true);
    return getRow(res.json().id);
  }
  beforeAll(async()=>{
    const {default:pg}=await import('pg');
    const setup=new pg.Client({connectionString:connection});await setup.connect();
    const schema=`arena_run_${randomUUID().replaceAll('-','')}`;
    await setup.query(`CREATE SCHEMA ${schema}`);await setup.end();
    const isolated=new URL(connection);isolated.searchParams.set('options',`-csearch_path=${schema}`);process.env.DATABASE_URL=isolated.toString();
    db=await import('../src/db/index.js');await db.runMigrations();
    arena=await import('../src/services/arena/arenaService.js');worker=await import('../src/jobs/arenaWorker.js');ranking=await import('../src/services/arena/rankingService.js');
    defaults={...(await arena.getSettings()),currencyMode:'nimrod',entryGold:5,winGold:9,winXp:7,winReputation:4,lossReputation:2,dailyLimit:3,maxRounds:50,allowCasual:false,items:[{name:'Healing potion',quantity:1}]};
    app=Fastify();app.setErrorHandler((error,_req,reply)=>reply.code(error.statusCode || 500).send({error:error.message}));
    app.addHook('preHandler',async request=>{request.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[request.headers['x-test-user']])).rows[0];});
    await app.register((await import('../src/routes/arena.js')).arenaRoutes);
    await app.register((await import('../src/routes/arenaCurrency.js')).arenaCurrencyRoutes);await app.ready();
  });
  afterAll(async()=>{await app?.close();await db?.pool.end();});
  beforeEach(async()=>{
    // Guarded disposable database only; preserve all match history for audit.
    await db.query('UPDATE arena_npcs SET active=FALSE');await db.query('UPDATE arena_registrations SET active=FALSE');
    await settings({});gm=await user('GM');player=await user();character=await createCharacter(player);
  });
  it('authenticates all routes, validates strict bodies and requires explicit GM administration',async()=>{
    expect((await req(null,'GET','/arena')).statusCode).toBe(401);
    for(const url of ['/arena/admin','/arena/admin/npcs/'+randomUUID()+'/history'])expect((await req(player,'GET',url)).statusCode).toBe(403);
    expect((await req(player,'POST','/arena/admin/settings',{...defaults,currencyMode:'foundry-gp'})).statusCode).toBe(403);
    expect((await req(player,'POST','/arena/admin/npcs',{name:'Forbidden',profile:weak(),strategy:'aggressive',active:true,categories:[1]})).statusCode).toBe(403);
    expect((await req(gm,'POST','/arena/admin/settings',{...defaults,dailyLimit:-1})).statusCode).toBe(400);
  });
  it('registers an eligible linked fighter, selects a validated NPC and persists an immutable real report',async()=>{
    const n=await npc(),res=await enroll();expect(res.statusCode,res.body).toBe(202);
    const original=res.json();expect(original.snapshots[1].npcId).toBe(n.id);
    const report=await complete(res);expect(report.status).toBe('completed');expect(report.result.winner).toBe(0);
    const history=await req(player,'GET',`/arena/matches/${report.id}`);expect(history.statusCode).toBe(200);expect(history.json().events.length).toBeGreaterThan(5);
    const {simulate}=await import('../src/services/arena/engine.js');
    const replay=simulate({snapshots:original.snapshots,seed:original.seed,maxRounds:original.settings.maxRounds});
    expect(history.json().events).toEqual(replay.events);
    expect((await req(await user(),'GET',`/arena/matches/${report.id}`)).statusCode).toBe(404);
    await expect(db.query('UPDATE arena_matches SET seed=$2 WHERE id=$1',[report.id,'a'.repeat(64)])).rejects.toThrow('immutable');
    await expect(db.query('UPDATE arena_match_events SET event=$2 WHERE match_id=$1',[report.id,'{}'])).rejects.toThrow('immutable');
  });
  it('blocks incompatible, stale, inactive, foreign or unapproved characters before charging',async()=>{
    await npc();const other=await createCharacter(await user());expect((await enroll(other)).statusCode).toBe(403);
    await db.query("UPDATE player_characters SET arena_source=jsonb_set(arena_source,'{systemVersion}','\"5.0\"') WHERE id=$1",[character.id]);
    const res=await enroll();expect(res.statusCode).toBe(400);expect(res.json().error).toContain('projeção de combate v2');
    expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[character.id])).rows[0].gold).toBe(100);
  });
  it('GM approval uses synchronized real equipment and NPC import reuses the same adapter',async()=>{
    const c=await createCharacter(player,profile());
    const approved=await req(gm,'POST','/arena/admin/approve',{characterId:c.id,selection});expect(approved.statusCode,approved.body).toBe(200);
    const imported=await req(gm,'POST','/arena/admin/npcs',{characterId:c.id,selection,name:'Imported Fighter',strategy:'defensive',active:true,categories:[1]});
    expect(imported.statusCode,imported.body).toBe(200);expect(imported.json().profile.weapon).toBe('longsword');
  });
  it('never matches a real character without consent; withdrawing consent prevents new duels',async()=>{
    const enemyUser=await user(),enemy=await createCharacter(enemyUser,weak());
    expect((await enroll()).statusCode).toBe(409);
    await arena.setConsent(enemyUser.id,{characterId:enemy.id,strategy:'defensive',active:true,quoteHash:(await arena.overview(enemyUser.id)).quoteHash});
    const registered=await enroll();expect(registered.statusCode,registered.body).toBe(202);expect(registered.json().snapshots[1].characterId).toBe(enemy.id);
    await complete(registered);
    await arena.setConsent(enemyUser.id,{characterId:enemy.id,strategy:'defensive',active:false});
    expect((await enroll()).statusCode).toBe(409);
  });
  it('reserves entry fee and credits win Gold once, while XP/items remain explicitly pending',async()=>{
    await npc();const res=await enroll();expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[character.id])).rows[0].gold).toBe(95);
    const m=await complete(res);expect(m.result.winner).toBe(0);
    const c=(await db.query('SELECT * FROM player_characters WHERE id=$1',[character.id])).rows[0];expect(c.gold).toBe(104);expect(c.xp).toBe(0);expect(c.arena_source).toEqual(character.arena_source);
    const rewards=(await req(player,'GET',`/arena/matches/${m.id}`)).json().rewards;
    expect(rewards.find(r=>r.kind==='win-xp')).toMatchObject({amount:7,status:'pending'});expect(rewards.find(r=>r.kind==='item-0').status).toBe('pending');
  });
  it('win gives three points, preserves independent reputation, and NPC never enters public rankings',async()=>{
    await npc();await complete(await enroll());
    const r=await ranking.getRanking({level:1,userId:player.id});expect(r.personal).toHaveLength(1);expect(r.personal[0]).toMatchObject({wins:1,losses:0,draws:0,points:3});
    expect((await db.query('SELECT reputation FROM arena_combatants WHERE character_id=$1',[character.id])).rows[0].reputation).toBe(4);
    expect((await db.query('SELECT count(*) FROM arena_rankings r LEFT JOIN player_characters c ON c.id=r.character_id WHERE c.id IS NULL')).rows[0].count).toBe('0');
  });
  it('loss gives zero points, retains paid fee and applies configured reputation penalty',async()=>{
    character=await createCharacter(player,weak());await npc(strong());const m=await complete(await enroll());expect(m.result.winner).toBe(1);
    const r=await ranking.getRanking({level:1,userId:player.id});expect(r.personal.find(c=>c.character_id===character.id)).toMatchObject({points:0,wins:0,losses:1});
    expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[character.id])).rows[0].gold).toBe(95);
    expect((await db.query('SELECT reputation FROM arena_combatants WHERE character_id=$1',[character.id])).rows[0].reputation).toBe(-2);
  });
  it('draw gives one point, includes draw in win percentage and refunds entry without rewards',async()=>{
    character=await createCharacter(player,harmless());await npc(harmless());await settings({maxRounds:1});
    const m=await complete(await enroll());expect(m.result.winner).toBeNull();
    const r=await ranking.getRanking({level:1,userId:player.id});expect(r.personal.find(c=>c.character_id===character.id)).toMatchObject({points:1,wins:0,losses:0,draws:1});
    expect(Number(r.personal[0].percentage)).toBe(0);expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[character.id])).rows[0].gold).toBe(100);
  });
  it('technical failure refunds exactly once and never creates ranking entries',async()=>{
    await npc();const res=await enroll(),claimed=await worker.claimMatch();
    expect(claimed.id).toBe(res.json().id);expect(await arena.finishMatch(claimed.id,claimed.lease,null,'Controlled technical failure')).toBe(true);
    expect(await arena.finishMatch(claimed.id,claimed.lease,null,'Repeated failure')).toBe(false);
    expect((await getRow(claimed.id)).status).toBe('cancelled');
    expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[character.id])).rows[0].gold).toBe(100);
    expect((await ranking.getRanking({level:1,userId:player.id})).personal).toHaveLength(0);
  });
  it('concurrent duplicate requests return one match and charge only once; changed idempotency data conflicts',async()=>{
    await npc();const key=randomUUID();const responses=await Promise.all(Array.from({length:8},()=>enroll(character,player,key)));
    expect(responses.every(r=>r.statusCode===202)).toBe(true);expect(new Set(responses.map(r=>r.json().id)).size).toBe(1);
    expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[character.id])).rows[0].gold).toBe(95);
    expect((await enroll(character,player,key,'defensive')).statusCode).toBe(409);
    expect((await enroll()).statusCode).toBe(409);await complete(responses[0]);
  });
  it('different request keys racing on one character cannot create duplicate active registrations',async()=>{
    await npc();const responses=await Promise.all([enroll(),enroll(),enroll()]);expect(responses.filter(r=>r.statusCode===202)).toHaveLength(1);expect(responses.filter(r=>r.statusCode===409)).toHaveLength(2);
    await complete(responses.find(r=>r.statusCode===202));
  });
  it('reprocessing a completed match cannot duplicate points, events or rewards',async()=>{
    await npc();const res=await enroll(),claimed=await worker.claimMatch();
    const result=await worker.runSimulation(claimed);expect(await arena.finishMatch(claimed.id,claimed.lease,result)).toBe(true);
    expect(await arena.finishMatch(claimed.id,claimed.lease,result)).toBe(false);
    expect((await ranking.getRanking({level:1,userId:player.id})).personal[0].points).toBe(3);
    expect((await req(player,'GET',`/arena/matches/${res.json().id}`)).json().events).toHaveLength(result.events.length);
  });
  it('client cannot send points, wins, results, rewards or rank through the enrollment API',async()=>{
    await npc();for(const field of ['points','wins','result','rewards','position']){
      const res=await req(player,'POST','/arena/matches',{characterId:character.id,strategy:'aggressive',requestKey:randomUUID(),[field]:999});expect(res.statusCode).toBe(400);
    }
    expect((await ranking.getRanking({level:1,userId:player.id})).personal).toHaveLength(0);
  });
  it('preserves ranking/history on level up and starts a separate level 2 classification',async()=>{
    await npc();const first=await complete(await enroll());
    const p=strong();p.level=2;p.maxHp=25;
    const {sourceHash}=await import('../src/services/arena/characterAdapter.js'),s=source(p);
    await db.query('UPDATE player_characters SET level=2,arena_source=$2 WHERE id=$1',[character.id,JSON.stringify(s)]);
    await db.query('UPDATE arena_combatants SET profile=$2,source_hash=$3 WHERE character_id=$1',[character.id,JSON.stringify(p),sourceHash(s)]);
    const n=weak();n.level=2;n.maxHp=6;await npc(n);character.level=2;
    const second=await complete(await enroll());expect(second.level).toBe(2);expect(first.level).toBe(1);
    expect((await ranking.getRanking({level:1,userId:player.id})).personal[0].points).toBe(3);
    expect((await ranking.getRanking({level:2,userId:player.id})).personal[0].points).toBe(3);
    expect((await req(player,'GET',`/arena/matches/${first.id}`)).json().snapshots[0].profile.level).toBe(1);
  });
  it('three paid ranked matches per rolling day; extra casual match has no points/economy',async()=>{
    await npc();for(let i=0;i<3;i++)await complete(await enroll());expect((await enroll()).statusCode).toBe(409);
    await settings({allowCasual:true});const m=await complete(await enroll());expect(m.ranked).toBe(false);
    expect((await ranking.getRanking({level:1,userId:player.id})).personal[0]).toMatchObject({points:9,wins:3});
    expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[character.id])).rows[0].gold).toBe(112);
  });
  it('pagination preserves global positions and all tie criteria including reached_at and stable ID',async()=>{
    const fixtures=[
      [10003,1,0,0,'2020-01-01'], // points
      [10002,8,1,1,'2020-01-01'], // win percentage
      [10002,4,1,0,'2020-01-01'], // more wins with same 80%
      [10002,4,0,1,'2020-01-01'], // fewer losses wins over previous despite later position input
      [10002,4,0,1,'2021-01-01'], // reached current points earlier
      [10002,4,0,1,'2021-01-01'], // stable UUID final criterion
    ];
    const ids=[];
    for(const [points,wins,losses,draws,date] of fixtures){const c=await createCharacter(await user());ids.push(c.id);await db.query('INSERT INTO arena_rankings(season_id,character_id,level,points,wins,losses,draws,reached_at) VALUES(\'mvp\',$1,1,$2,$3,$4,$5,$6)',[c.id,points,wins,losses,draws,date]);}
    const all=await ranking.getRanking({level:1,pageSize:100,userId:player.id});
    const order=all.rows.slice(0,6).map(r=>r.character_id);
    expect(order).toEqual([ids[0],ids[1],ids[3],...[ids[4],ids[5]].sort(),ids[2]]);
    const paged=[];for(let page=1;page<=3;page++)paged.push(...(await ranking.getRanking({level:1,page,pageSize:2,userId:player.id})).rows);
    expect(paged.map(p=>p.character_id)).toEqual(order);expect(paged.map(p=>p.position)).toEqual([1,2,3,4,5,6]);
  });
  it('empty levels return supported availability and no phantom participants',async()=>{
    const res=await req(player,'GET','/arena/ranking?level=20');expect(res.statusCode).toBe(200);expect(res.json()).toMatchObject({supported:true,total:0,rows:[]});
    const r=await ranking.getRanking({level:19,userId:player.id});expect(r.rows).toEqual([]);
    expect((await req(player,'GET','/arena/ranking?level=21')).statusCode).toBe(400);
  });
  it('separate worker claims cannot execute the same match and stale leases cannot settle it',async()=>{
    await npc();const enrolled=await enroll();const claims=(await Promise.all([worker.claimMatch(),worker.claimMatch()])).filter(Boolean);expect(claims).toHaveLength(1);
    const old=claims[0];await db.query("UPDATE arena_matches SET leased_until=now()-interval '1 second' WHERE id=$1",[old.id]);
    const fresh=await worker.claimMatch();expect(fresh.id).toBe(old.id);expect(fresh.lease).not.toBe(old.lease);
    const result=await worker.runSimulation(fresh);expect(await arena.finishMatch(old.id,old.lease,result)).toBe(false);expect(await arena.finishMatch(fresh.id,fresh.lease,result)).toBe(true);
    expect((await getRow(enrolled.json().id)).status).toBe('completed');
  });
  it('changed fees invalidate both the displayed quote and an opponent previous consent',async()=>{
    const enemyUser=await user(),enemy=await createCharacter(enemyUser,weak());
    const quoteHash=(await arena.overview(player.id)).quoteHash;
    await arena.setConsent(enemyUser.id,{characterId:enemy.id,strategy:'defensive',active:true,quoteHash});
    await settings({entryGold:6});
    const stale=await req(player,'POST','/arena/matches',{characterId:character.id,strategy:'aggressive',requestKey:randomUUID(),quoteHash});
    expect(stale.statusCode).toBe(409);expect(stale.json().error).toContain('mudaram');
    expect((await enroll()).statusCode).toBe(409); // Fresh requester quote, but opponent did not accept the new terms.
    const overview=await arena.overview(enemyUser.id);expect(overview.characters[0].registration.active).toBe(false);
    await arena.setConsent(enemyUser.id,{characterId:enemy.id,strategy:'defensive',active:true,quoteHash:overview.quoteHash});
    await complete(await enroll());
  });
  it('insufficient funds roll back match, participant and ledger atomically; history is owner scoped',async()=>{
    await npc();await db.query('UPDATE player_characters SET gold=4 WHERE id=$1',[character.id]);
    const res=await enroll();expect(res.statusCode).toBe(409);
    expect((await db.query('SELECT count(*) FROM arena_participants WHERE character_id=$1',[character.id])).rows[0].count).toBe('0');
    expect((await db.query('SELECT count(*) FROM arena_reward_ledger WHERE character_id=$1',[character.id])).rows[0].count).toBe('0');
    const history=await req(player,'GET','/arena/history?page=1');expect(history.statusCode).toBe(200);expect(history.json()).toMatchObject({rows:[],total:0,page:1,pageSize:30});
  });

  async function foundryWallet(c=character,gp=5) {
    await db.query(`UPDATE player_characters SET foundry_actor_id=$2,foundry_world_id=$3,
      foundry_currency=$4,currency_synced_at=now() WHERE id=$1`,[c.id,c.id.slice(0,16),`test-${gm.id}`,JSON.stringify({cp:20,sp:3,ep:1,gp,pp:2})]);
    return {type:'character',system:{currency:{cp:20,sp:3,ep:1,gp,pp:2}},flags:{},async update(data) {
      this.system.currency.gp=data['system.currency.gp'];this.flags['nimrod-sync']={arenaCurrency:data['flags.nimrod-sync.arenaCurrency']};
    }};
  }
  async function foundryMode() {
    const money=await import('../src/services/arena/currencyService.js');
    await settings({currencyMode:'foundry-gp',entryGold:1,winGold:1,winXp:0,items:[]});
    const identity={worldId:`test-${gm.id}`,user:gm,foundryUserId:'gm'},clientId=randomUUID();
    await money.claimCurrency(identity,clientId);
    return {money,identity,clientId};
  }
  async function deliverNext(ctx,actors) {
    const {operation}=await ctx.money.claimCurrency(ctx.identity,ctx.clientId);
    if(!operation)return null;
    const {applyCurrencyOperation}=await import('../../foundry-module/nimrod-sync/currency.js');
    await applyCurrencyOperation(operation,{actor:actors[operation.actorId],clientId:ctx.clientId,request:(path,data)=>path.endsWith('/prepare')
      ?ctx.money.prepareCurrency(ctx.identity,operation.id,data):ctx.money.acknowledgeCurrency(ctx.identity,operation.id,data)});
    return operation;
  }
  it('uses real PO, gates simulation until debit receipt and pays one prize without touching legacy Gold or combat approval',async()=> {
    const actor=await foundryWallet(),ctx=await foundryMode(),actors={[character.id.slice(0,16)]:actor};await npc();
    const res=await enroll();expect(res.statusCode,res.body).toBe(202);
    expect(await worker.claimMatch()).toBeNull();
    expect((await arena.overview(player.id)).characters[0]).toMatchObject({gold:5,currencyPending:1,reason:null});
    const entry=await deliverNext(ctx,actors);expect(actor.system.currency.gp).toBe(4);
    const prepared=await ctx.money.acknowledgeCurrency(ctx.identity,entry.id,{lease:entry.lease,clientId:ctx.clientId,result:'applied',marker:actor.flags['nimrod-sync'].arenaCurrency,currency:actor.system.currency});
    expect(prepared.status).toBe('applied');expect(actor.system.currency.gp).toBe(4);
    await worker.processNextMatch();expect((await getRow(res.json().id)).status).toBe('completed');
    expect((await db.query("SELECT status FROM arena_reward_ledger WHERE match_id=$1 AND kind='win-gold'",[res.json().id])).rows[0].status).toBe('pending');
    await deliverNext(ctx,actors);expect(actor.system.currency).toEqual({cp:20,sp:3,ep:1,gp:5,pp:2});
    const c=(await db.query('SELECT * FROM player_characters WHERE id=$1',[character.id])).rows[0];expect(c.gold).toBe(100);expect(c.arena_source).toEqual(character.arena_source);
    expect((await arena.overview(player.id)).characters[0]).toMatchObject({gold:5,currencyPending:0,reason:null});
    expect((await db.query("SELECT count(*) FROM arena_currency_operations WHERE match_id=$1 AND status='applied'",[res.json().id])).rows[0].count).toBe('2');
  });
  it('does not spend legacy Gold, accept unknown wallets or queue paid entry with the Foundry worker offline',async()=> {
    const ctx=await foundryMode();await npc();
    expect((await enroll()).json().error).toContain('Sincronize');
    await foundryWallet(character,0);expect((await enroll()).json().error).toContain('insuficientes');
    await foundryWallet();await db.query("UPDATE arena_currency_workers SET seen_at=now()-interval '1 minute' WHERE world_id=$1",[ctx.identity.worldId]);
    expect((await enroll()).json().error).toContain('mestre associado');
    expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[character.id])).rows[0].gold).toBe(100);
  });
  it('refunds a draw and a technical failure in Foundry only after acknowledged debits',async()=> {
    character=await createCharacter(player,harmless());const actor=await foundryWallet(),ctx=await foundryMode(),actors={[character.id.slice(0,16)]:actor};
    await npc(harmless());await settings({currencyMode:'foundry-gp',entryGold:1,winGold:1,maxRounds:1,items:[]});
    const draw=await enroll();await deliverNext(ctx,actors);await worker.processNextMatch();expect((await getRow(draw.json().id)).result.winner).toBeNull();
    await deliverNext(ctx,actors);expect(actor.system.currency.gp).toBe(5);
    const failed=await enroll();await deliverNext(ctx,actors);const claimed=await worker.claimMatch();
    await arena.finishMatch(claimed.id,claimed.lease,null,'Synthetic failure');
    expect(actor.system.currency.gp).toBe(4);await deliverNext(ctx,actors);expect(actor.system.currency.gp).toBe(5);
    expect((await getRow(failed.json().id)).status).toBe('cancelled');
  });
  it('cancels a two-player match when one real wallet lacks PO, refunding only the debit actually applied',async()=> {
    const own=await foundryWallet(),enemyUser=await user(),enemy=await createCharacter(enemyUser,weak()),other=await foundryWallet(enemy,1),ctx=await foundryMode();
    await arena.setConsent(enemyUser.id,{characterId:enemy.id,strategy:'balanced',active:true,quoteHash:(await arena.overview(enemyUser.id)).quoteHash});
    const res=await enroll(),actors={[character.id.slice(0,16)]:own,[enemy.id.slice(0,16)]:other};
    await deliverNext(ctx,actors);other.system.currency.gp=0;await deliverNext(ctx,actors);
    await arena.cancelUnpaidMatch(res.json().id);expect((await getRow(res.json().id)).status).toBe('cancelled');
    await deliverNext(ctx,actors);expect(own.system.currency.gp).toBe(5);expect(other.system.currency.gp).toBe(0);
    expect((await ranking.getRanking({level:1,userId:player.id})).personal).toEqual([]);
  });
  it('a late successful debit after cancellation creates exactly one compensating refund',async()=> {
    const own=await foundryWallet(),enemyUser=await user(),enemy=await createCharacter(enemyUser,weak()),other=await foundryWallet(enemy,1),ctx=await foundryMode();
    await arena.setConsent(enemyUser.id,{characterId:enemy.id,strategy:'balanced',active:true,quoteHash:(await arena.overview(enemyUser.id)).quoteHash});
    const res=await enroll();
    const first=(await ctx.money.claimCurrency(ctx.identity,ctx.clientId)).operation;
    await ctx.money.acknowledgeCurrency(ctx.identity,first.id,{lease:first.lease,clientId:ctx.clientId,result:'rejected',error:'Synthetic rejection before debit'});
    const late=(await ctx.money.claimCurrency(ctx.identity,ctx.clientId)).operation;
    const plan=await ctx.money.prepareCurrency(ctx.identity,late.id,{lease:late.lease,clientId:ctx.clientId,gp:1});
    const marker={id:late.id,sequence:late.sequence,beforeGp:plan.beforeGp,afterGp:plan.afterGp};
    other.system.currency.gp=0;other.flags={'nimrod-sync':{arenaCurrency:marker}};
    await arena.cancelUnpaidMatch(res.json().id);
    const receipt={lease:late.lease,clientId:ctx.clientId,result:'applied',marker,currency:other.system.currency};
    await ctx.money.acknowledgeCurrency(ctx.identity,late.id,receipt);await ctx.money.acknowledgeCurrency(ctx.identity,late.id,receipt);
    await deliverNext(ctx,{[enemy.id.slice(0,16)]:other});expect(other.system.currency.gp).toBe(1);expect(own.system.currency.gp).toBe(5);
    expect((await db.query("SELECT count(*) FROM arena_currency_operations WHERE match_id=$1 AND kind='refund'",[res.json().id])).rows[0].count).toBe('1');
  });
  it('requires a linked, current GM identity and scopes every currency claim and receipt to its world',async()=> {
    const {default:jwt}=await import('jsonwebtoken');process.env.FOUNDRY_JWT_SECRET='synthetic-arena-currency-secret-only';
    const call=(token,payload={clientId:randomUUID()})=>app.inject({method:'POST',url:'/nimrod/arena/currency/claim',headers:token?{authorization:`Bearer ${token}`}:{},payload});
    expect((await call()).statusCode).toBe(401);
    expect((await req(gm,'POST','/nimrod/arena/currency/claim',{clientId:randomUUID()})).statusCode).toBe(401);
    await db.query('INSERT INTO foundry_user_links(world_id,foundry_user_id,user_id) VALUES($1,$2,$3)',['auth-test-'+gm.id,'gm',gm.id]);
    const token=jwt.sign({purpose:'foundry-client',sub:gm.id,worldId:'auth-test-'+gm.id,foundryUserId:'gm'},process.env.FOUNDRY_JWT_SECRET,{expiresIn:'1h'});
    expect((await call(token)).statusCode).toBe(200);
    const playerToken=jwt.sign({purpose:'foundry-client',sub:player.id,worldId:'auth-player-'+gm.id,foundryUserId:'player'},process.env.FOUNDRY_JWT_SECRET);
    await db.query('INSERT INTO foundry_user_links(world_id,foundry_user_id,user_id) VALUES($1,$2,$3)',['auth-player-'+gm.id,'player',player.id]);
    expect((await call(playerToken)).statusCode).toBe(403);
    await db.query('DELETE FROM foundry_user_links WHERE user_id=$1',[gm.id]);expect((await call(token)).statusCode).toBe(401);
    await foundryWallet();const ctx=await foundryMode();await npc();await enroll();
    const op=(await ctx.money.claimCurrency(ctx.identity,ctx.clientId)).operation;
    await expect(ctx.money.prepareCurrency({...ctx.identity,worldId:'other-world'},op.id,{lease:op.lease,clientId:ctx.clientId,gp:5})).rejects.toThrow('inválida');
    await expect(ctx.money.prepareCurrency(ctx.identity,op.id,{lease:randomUUID(),clientId:ctx.clientId,gp:5})).rejects.toThrow('inválida');
    await ctx.money.prepareCurrency(ctx.identity,op.id,{lease:op.lease,clientId:ctx.clientId,gp:5});
    await expect(ctx.money.acknowledgeCurrency(ctx.identity,op.id,{lease:op.lease,clientId:ctx.clientId,result:'applied',marker:{id:op.id,sequence:op.sequence,beforeGp:5,afterGp:500},currency:{gp:500}})).rejects.toThrow('Comprovante');
    await ctx.money.acknowledgeCurrency(ctx.identity,op.id,{lease:op.lease,clientId:ctx.clientId,result:'rejected',error:'Synthetic test cleanup'});
  });
  it('an expired prepared lease can only reconcile its receipt; a stale lease cannot acknowledge it',async()=> {
    const actor=await foundryWallet(),ctx=await foundryMode();await npc();const res=await enroll();
    const op=(await ctx.money.claimCurrency(ctx.identity,ctx.clientId)).operation;
    const plan=await ctx.money.prepareCurrency(ctx.identity,op.id,{lease:op.lease,clientId:ctx.clientId,gp:5});
    await db.query("UPDATE arena_currency_operations SET leased_until=now()-interval '1 second' WHERE id=$1",[op.id]);
    const replacementId=randomUUID(),fresh=(await ctx.money.claimCurrency(ctx.identity,replacementId)).operation;
    expect(fresh.id).toBe(op.id);expect(fresh.reconcileOnly).toBe(true);expect(fresh.lease).not.toBe(op.lease);
    const marker={id:op.id,sequence:op.sequence,beforeGp:plan.beforeGp,afterGp:plan.afterGp};
    actor.system.currency.gp=4;
    await expect(ctx.money.acknowledgeCurrency(ctx.identity,op.id,{lease:op.lease,clientId:ctx.clientId,result:'applied',marker,currency:actor.system.currency})).rejects.toThrow('inválida');
    await ctx.money.acknowledgeCurrency(ctx.identity,op.id,{lease:fresh.lease,clientId:replacementId,result:'applied',marker,currency:actor.system.currency});
    const claimed=await worker.claimMatch();expect(claimed.id).toBe(res.json().id);
    await arena.finishMatch(claimed.id,claimed.lease,null,'Synthetic test cleanup');
  });
  it('expires only never-claimed payments, without recording a debit or consuming the quota',async()=> {
    await foundryWallet();await foundryMode();await npc();const res=await enroll();
    await db.query("UPDATE arena_currency_operations SET created_at=now()-interval '11 minutes' WHERE match_id=$1",[res.json().id]);
    await arena.cancelUnpaidMatch(res.json().id);expect((await getRow(res.json().id)).status).toBe('cancelled');
    expect((await arena.overview(player.id)).characters[0]).toMatchObject({gold:5,used:0});
    expect((await db.query("SELECT count(*) FROM arena_currency_operations WHERE match_id=$1 AND kind='refund'",[res.json().id])).rows[0].count).toBe('0');
  });
  it('a standalone master link needs explicit approval by a Nimrod GM before it can authenticate the currency worker',async()=> {
    const identity=await import('../src/services/foundryIdentity.js');process.env.FOUNDRY_JWT_SECRET='synthetic-standalone-currency-secret';
    const proof=await identity.createIdentityProof({worldId:'proof-'+gm.id,foundryUserId:'synthetic-master',isGM:true});
    expect(await identity.redeemIdentityProof(proof.proofId,proof.secret)).toEqual({pending:true});
    await expect(identity.approveIdentityProof(proof.proofId,player)).rejects.toThrow('GM');
    await identity.approveIdentityProof(proof.proofId,gm);
    const result=await identity.redeemIdentityProof(proof.proofId,proof.secret);
    const response=await app.inject({method:'POST',url:'/nimrod/arena/currency/claim',headers:{authorization:`Bearer ${result.token}`},payload:{clientId:randomUUID()}});
    expect(response.statusCode,response.body).toBe(200);expect(response.json()).toEqual({operation:null});
    await expect(identity.redeemIdentityProof(proof.proofId,proof.secret)).rejects.toThrow('utilizado');
  });
});
