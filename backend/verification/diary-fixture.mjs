import { randomUUID } from 'node:crypto';
import pg from 'pg';
import Fastify from 'fastify';

// Shared by the route and browser checks. All data lives in a disposable schema.
export async function diaryFixture(staticRoot) {
  const url = new URL(process.env.MISSION_TEST_DATABASE_URL);
  if (url.hostname !== '127.0.0.1' || url.port !== '55438' || url.pathname !== '/mission_audit_test')
    throw Error('Disposable mission test database required');
  const schema = 'diary_' + randomUUID().replaceAll('-','');
  const admin = new pg.Client({connectionString:url.href});
  await admin.connect();
  await admin.query('CREATE SCHEMA '+schema);
  url.searchParams.set('options','-csearch_path='+schema);
  process.env.DATABASE_URL = url.href;
  const db = await import('../src/db/index.js');
  const app = Fastify();
  const close = async () => {
    await app.close();
    await db.pool.end();
    await admin.query('DROP SCHEMA '+schema+' CASCADE');
    await admin.end();
  };
  try {
    if ((await db.query('SELECT current_schema() AS name')).rows[0].name !== schema) throw Error('Unexpected test schema');
    await db.runMigrations();
    const board = await import('../src/services/missionBoard.js');
    const attendance = await import('../src/services/missionAttendance.js');
    const addUser = async (name,role='PLAYER') => (await db.query(
      'INSERT INTO users(email,name,display_name,role) VALUES($1,$2,$2,$3) RETURNING id,role,name',
      [randomUUID()+'@example.invalid',name,role])).rows[0];
    const player = await addUser('Helena'), ally = await addUser('Nilo'), visitor = await addUser('Visitante');
    const gm = await addUser('Iara','GM'), other = await addUser('Outro mestre','GM'), principal = await addUser('Mestre principal','GM_PRINCIPAL');
    const addHero = async (name,owner,level) => (await db.query(
      'INSERT INTO player_characters(name,user_id,level) VALUES($1,$2,$3) RETURNING id,name,level',
      [name,owner.id,level])).rows[0];
    const a = await addHero('Elora da Mata',player,4), b = await addHero('Bram do Vale',player,2);
    const empty = await addHero('Mirra',player,1), companion = await addHero('Faísca',ally,5);
    const absent = await addHero('Aurora',visitor,3);

    const mission = (await db.query(`INSERT INTO missions(title,description,creator_id,gm_id,datetime,min_players,min_level,max_level,max_players)
      VALUES('As ilhas de âmbar','Aventura de teste',$1,$2,NOW(),1,1,10,4) RETURNING id`,[visitor.id,gm.id])).rows[0];
    const id = mission.id;
    for (const [account,hero] of [[player,a],[ally,companion],[visitor,absent]])
      await board.joinMission(id,account,{characterId:hero.id});
    const play = async (title,action) => {
      const {session} = await board.transitionMission(id,gm,'START',{title});
      const {selectTable}=await import('../src/services/sessionContext.js');
      const worldId='diary-test';
      const {contextId}=await selectTable(session.id,{user:gm,worldId},{missionId:id,worldId});
      for (const account of [player,ally]) await attendance.confirmAttendance(session.id,account,account.id,true);
      await attendance.recordConnection(session.id,{worldId,contextId,userId:visitor.id,eventType:'enter'});
      await attendance.recordConnection(session.id,{worldId,contextId,userId:player.id,eventType:'reconnect'});
      await db.query("UPDATE session_logs SET gm_notes='SEGREDO DO GM' WHERE id=$1",[session.id]);
      await board.transitionMission(id,gm,action,{confirmed:true});
      return session.id;
    };
    const first = await play('A travessia das marés','PAUSE');
    await db.query('UPDATE player_characters SET level=5 WHERE id=$1',[a.id]);
    const second = await play('O farol adormecido','PAUSE');
    await board.participantAction(id,player,player.id,'CHARACTER',{characterId:b.id});
    const third = await play('A última ponte','FINISH');

    const accounts = {player,ally,visitor,gm,other,principal};
    await app.register(async api => {
      api.addHook('preHandler',async req => {
        const identity = req.headers['x-test-user'] ?? req.headers.cookie?.match(/diary_user=(\w+)/)?.[1] ?? 'player';
        req.user = accounts[identity];
      });
      api.setErrorHandler((err,_req,reply) => reply.code(err.statusCode || 500).send({error:err.message}));
      api.get('/me', async req => ({...req.user,displayName:req.user.name,lgpdConsent:true}));
      api.get('/notifications',async () => ({items:[]}));
      await api.register((await import('../src/routes/arena.js')).arenaRoutes);
      await api.register((await import('../src/routes/profile.js')).profileRoutes);
      await api.register((await import('../src/routes/diary.js')).diaryRoutes);
    },{prefix:'/api'});
    if (staticRoot) {
      await app.register((await import('@fastify/static')).default,{root:staticRoot});
      app.setNotFoundHandler((req,reply)=>req.url.startsWith('/api/') ? reply.code(404).send({error:'Outside test scope'}) : reply.sendFile('index.html'));
    }
    return {app,db,board,attendance,accounts,a,b,empty,companion,absent,first,second,third,mission,close};
  } catch (err) {
    await close();
    throw err;
  }
}
