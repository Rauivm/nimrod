import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import Fastify from 'fastify';
import {randomUUID} from 'node:crypto';
import {v2Character} from './arenaV2Fixtures.js';
import {serializeActor} from '../../foundry-module/nimrod-sync/collector.js';
import {syncRoutes} from '../../foundry-module/foundry-bridge/src/syncRoutes.js';

const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection){const u=new URL(connection);if(u.hostname!=='127.0.0.1'||u.port!=='55439'||u.pathname!=='/arena_test')throw Error('Disposable Arena database required.');}
describe.runIf(Boolean(connection))('Automatic approval through real collector, bridge parser, push route and PostgreSQL',()=>{
  let db,app,bridge,arena,gm,player,foreign;
  const request=(user,method,url,payload)=>app.inject({method,url,payload,headers:{'x-test-user':user?.id||''}});
  const fixture=()=>{const f=v2Character('fighter-bulwark',5);f.character.arena_source.items.push({_id:'style',name:'Defense',type:'feat',system:{identifier:'defense',source:{rules:'2014'}}});return f;};
  const insert=async(f=fixture(),owner=player)=>{
    const c=(await db.query('INSERT INTO player_characters(id,user_id,name,level,gold,arena_source) VALUES($1,$2,$3,$4,123,$5) RETURNING *',[randomUUID(),owner.id,f.character.name,f.character.level,JSON.stringify(f.character.arena_source)])).rows[0];
    return {c,f};
  };
  beforeAll(async()=>{
    vi.stubEnv('FOUNDRY_API_KEY','synthetic-automatic-projection-key');
    vi.stubGlobal('game',{world:{id:'test-world'},system:{id:'dnd5e',version:'5.3.2'},version:'14'});
    const {default:pg}=await import('pg'),setup=new pg.Client({connectionString:connection});await setup.connect();
    const schema='arena_auto_'+randomUUID().replaceAll('-','');await setup.query('CREATE SCHEMA '+schema);await setup.end();
    const url=new URL(connection);url.searchParams.set('options','-csearch_path='+schema);process.env.DATABASE_URL=url.toString();
    db=await import('../src/db/index.js');await db.runMigrations();arena=await import('../src/services/arena/arenaService.js');
    const user=async role=>(await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *',[randomUUID(),randomUUID()+'@arena.invalid','Synthetic automatic approval',role])).rows[0];
    gm=await user('GM');player=await user('PLAYER');foreign=await user('PLAYER');
    app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e.statusCode||500).send({error:e.message}));
    app.addHook('preHandler',async r=>{r.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[r.headers['x-test-user']||''])).rows[0];});
    await app.register((await import('../src/routes/arena.js')).arenaRoutes);
    await app.register((await import('../src/routes/foundry.js')).foundryRoutes);await app.ready();
    bridge=Fastify();await bridge.register(syncRoutes,{queue:{add:async(_name,data)=>{
      const response=await app.inject({method:'POST',url:'/foundry/push-actors',headers:{'x-nimrod-key':'synthetic-automatic-projection-key'},payload:data});
      expect(response.statusCode,response.body).toBe(200);
    }}});await bridge.ready();
  });
  afterAll(async()=>{await bridge?.close();await app?.close();await db?.pool.end();vi.unstubAllGlobals();vi.unstubAllEnvs();});
  it('preserves the actual serialized v2 projection through both bridge routes and approves the owner automatically',async()=>{
    for(const route of ['/sync','/sync/full']){
      const f=fixture(),source=f.character.arena_source;
      const actor={id:randomUUID(),name:'Synthetic real path',system:source.system,flags:{dnd5e:{weaponCriticalThreshold:19}},
        items:source.items.map(i=>({...i,toObject:()=>structuredClone(i)})),effects:[],statuses:new Set(),prototypeToken:{texture:{src:'tokenizer/test.webp?1793300000000'}}};
      const serialized=serializeActor(actor);
      const pushed=await bridge.inject({method:'POST',url:route,payload:{actors:[serialized]}});expect(pushed.statusCode,pushed.body).toBe(200);
      const c=(await db.query('UPDATE player_characters SET user_id=$1 WHERE foundry_actor_id=$2 RETURNING *',[player.id,actor.id])).rows[0];
      expect(c.arena_source.combatSchema).toBe(2);expect(c.arena_source.combatFlags).toEqual(actor.flags.dnd5e);
      expect(c.token_img).toBe(actor.prototypeToken.texture.src);
      const response=await request(player,'GET','/arena');expect(response.statusCode,response.body).toBe(200);
      expect(response.json().characters.find(x=>x.id===c.id)).toMatchObject({reason:null,profile:{class:'fighter',level:5}});
      const approval=(await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0];
      expect(approval).toMatchObject({approval_mode:'automatic',approved_by:null});expect(approval.selection.engineVersion).toBe('arena-2.0.0');
    }
  });
  it('serializes concurrent validation, remains idempotent and creates no consent, match or currency operation',async()=>{
    const {c}=await insert();await Promise.all([arena.overview(player.id),arena.overview(player.id)]);
    const a=(await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0];
    await arena.overview(player.id);const next=(await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0];
    expect(next.approved_at).toEqual(a.approved_at);expect(next.source_hash).toBe(a.source_hash);
    for(const table of ['arena_registrations','arena_matches','arena_reward_ledger','arena_currency_operations'])expect((await db.query('SELECT count(*)::int n FROM '+table)).rows[0].n).toBe(0);
    expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[c.id])).rows[0].gold).toBe(123);
  });
  it('records manual attribution and selection, preserving valid GM review and reputation',async()=>{
    const {c,f}=await insert();await arena.approveCharacter(c.id,f.selection,gm.id);
    await db.query('UPDATE arena_combatants SET reputation=19 WHERE character_id=$1',[c.id]);
    const before=(await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0];await arena.overview(player.id);
    expect((await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0]).toEqual(before);
    expect(before).toMatchObject({approval_mode:'manual',approved_by:gm.id,selection:f.selection,reputation:19});
    const replacement=v2Character('fighter-duelist',5).character.arena_source.items.find(i=>i._id==='weapon');
    f.character.arena_source.items=f.character.arena_source.items.map(i=>i._id==='weapon'?replacement:i);
    await db.query('UPDATE player_characters SET arena_source=$2 WHERE id=$1',[c.id,JSON.stringify(f.character.arena_source)]);
    const response=await arena.overview(player.id);expect(response.characters.find(x=>x.id===c.id)).toMatchObject({reason:null,profile:{weapon:'rapier'}});
    expect((await db.query('SELECT * FROM arena_combatants WHERE character_id=$1',[c.id])).rows[0]).toMatchObject({approval_mode:'automatic',approved_by:null,reputation:19});
  });
  it('blocks incomplete and incompatible sheets before charging and retains ownership and GM authorization',async()=>{
    for(const mutate of [s=>delete s.combatSchema,s=>s.system.attributes.ac.value=99,s=>s.items[0].system.source={rules:'2024',book:'PHB 2024'}]){
      const f=fixture();mutate(f.character.arena_source);const {c}=await insert(f);
      const overview=await arena.overview(player.id);expect(overview.characters.find(x=>x.id===c.id).reason).toBeTruthy();
      expect((await db.query('SELECT 1 FROM arena_combatants WHERE character_id=$1',[c.id])).rowCount).toBe(0);
      const attempted=await request(player,'POST','/arena/matches',{characterId:c.id,strategy:'balanced',requestKey:randomUUID(),quoteHash:overview.quoteHash});expect(attempted.statusCode).toBe(400);
      expect((await db.query('SELECT gold FROM player_characters WHERE id=$1',[c.id])).rows[0].gold).toBe(123);
      expect((await db.query('SELECT arena_source FROM player_characters WHERE id=$1',[c.id])).rows[0].arena_source).toEqual(f.character.arena_source);
    }
    const {c,f}=await insert(fixture(),foreign),overview=await arena.overview(player.id);
    expect(overview.characters.some(x=>x.id===c.id)).toBe(false);
    expect((await request(player,'POST','/arena/matches',{characterId:c.id,strategy:'balanced',requestKey:randomUUID(),quoteHash:overview.quoteHash})).statusCode).toBe(403);
    expect((await request(player,'POST','/arena/admin/approve',{characterId:c.id,selection:f.selection})).statusCode).toBe(403);
    expect((await db.query('SELECT 1 FROM arena_combatants WHERE character_id=$1',[c.id])).rowCount).toBe(0);
  });
});
