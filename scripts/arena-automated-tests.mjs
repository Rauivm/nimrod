// Operator-run NPC copies and disposable API/worker verification. Never enrolls a real player.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';

const [mode,planFile,outDirectory]=process.argv.slice(2);
assert(['isolated','public'].includes(mode),'Explicit test mode required');
const root=process.env.ARENA_AUTOTEST_BACKEND_ROOT||'/app';
const load=path=>import(pathToFileURL(join(root,'src',path)));
const plan=JSON.parse(readFileSync(planFile,'utf8'));
const out=resolve(outDirectory);mkdirSync(out,{recursive:true});
const journalFile=join(out,mode+'-run.json');
assert(!existsSync(journalFile),'Batch already started; inspect its journal, never replay it');
if(mode==='public')assert.equal(process.env.ARENA_AUTOTEST_PUBLIC_AUTHORIZATION,plan.batchId,'Explicit public batch authorization required');
else {
  const u=new URL(process.env.DATABASE_URL);
  assert(u.hostname==='127.0.0.1'&&u.pathname==='/arena_automated_test','Disposable local database required');
}
const db=await load('db/index.js');
const profiles=await load('services/arena/regulation/profile.js');
const constants=await load('services/arena/regulation/constants.js');
assert.equal(plan.policyHash,profiles.regulationPolicyHash);
const journal={batchId:plan.batchId,mode,status:'starting',startedAt:new Date().toISOString(),tournaments:[],clones:[],blocked:plan.blocked};
writeFileSync(journalFile,JSON.stringify(journal,null,2),{flag:'wx'});
const save=()=>writeFileSync(journalFile,JSON.stringify(journal,null,2));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let app,worker,owner;
const tournaments=await load('services/arena/tournamentService.js');
let gm;
const counts=async()=>{
  const tables=['arena_reward_ledger','arena_currency_operations','arena_rankings','arena_combatants','arena_registrations'];
  const values={};for(const t of tables)values[t]=Number((await db.query(`SELECT count(*) FROM ${t}`)).rows[0].count);
  return values;
};
const createNpc=async npc=>{
  profiles.regulationProfileFromNpc(npc); // Full regeneration/identity checks, not relaxed official validation.
  assert(!(await db.query('SELECT 1 FROM arena_npcs WHERE id=$1',[npc.id])).rowCount,'NPC collision');
  await db.query(`INSERT INTO arena_npcs(id,name,profile,strategy,active,categories,created_by,modes,template_key)
    VALUES($1,$2,$3,'balanced',TRUE,$4,$5,ARRAY['tournament'],$6)`,
  [npc.id,npc.name,JSON.stringify(npc.profile),[Math.ceil(npc.profile.level/2)],gm.id,`autotest:${plan.batchId}:${npc.id}`]);
  journal.clones.push(npc.id);save();return npc;
};
const filler=level=>{
  const id=randomUUID(),classId=constants.REGULATION_CLASSES[journal.clones.length%constants.REGULATION_CLASSES.length],name=`TESTE · Oponente padrão N${level}`;
  return {id,name,profile:profiles.buildRegulationProfile({name,level,classes:[{id:classId,level,rules:'2024',book:'Nimrod test opponent',subclass:''}],initialClassId:classId,origin:{kind:'npc',id}})};
};
const asGroups=max=>{
  const byLevel=new Map();for(const c of plan.ready){if(!byLevel.has(c.level))byLevel.set(c.level,[]);byLevel.get(c.level).push(c);}
  return [...byLevel].sort((a,b)=>a[0]-b[0]).flatMap(([level,characters])=>{
    const groups=[];for(let i=0;i<characters.length;i+=max){const members=characters.slice(i,i+max);groups.push({level,members,size:Math.max(2,2**Math.ceil(Math.log2(members.length)))});}return groups;
  });
};
const api=async(user,method,url,payload)=>{
  const r=await app.inject({method,url,payload,headers:{'x-isolated-test-user':user.id}});
  assert(r.statusCode<300,`${method} ${url}: ${r.statusCode} ${r.body}`);return r.json();
};
const view=id=>mode==='isolated'?api(gm,'GET',`/arena/tournaments/${id}`):tournaments.getTournament(id,gm);
const waitForPublicQuiescence=async()=>{
  const deadline=Date.now()+15*60_000;
  while((await db.query("SELECT 1 FROM arena_matches WHERE status IN ('queued','running') LIMIT 1")).rowCount){
    assert(Date.now()<deadline,'Existing combats still active; batch deferred without interrupting them');await sleep(5000);
  }
};
try {
  if(mode==='isolated'){
    assert.equal((await db.query('SELECT current_database() AS db')).rows[0].db,'arena_automated_test');
    await db.runMigrations();
    const user=async(role)=> (await db.query("INSERT INTO users(id,email,name,role) VALUES($1,$2,'Isolated test actor',$3) RETURNING *",[randomUUID(),randomUUID()+'@arena.invalid',role])).rows[0];
    gm=await user('GM');owner=await user('PLAYER');
    const characters=JSON.parse(readFileSync(join(resolve(planFile,'..'),'identity-capture.json'),'utf8'));
    for(const c of characters){
      assert.equal(profiles.regulationSourceHash(c),plan.ready.find(p=>p.characterId===c.id).sourceHash);
      await db.query(`INSERT INTO player_characters(id,user_id,name,level,gold,arena_source,foundry_actor_id,foundry_world_id)
        VALUES($1,$2,$3,$4,0,$5,$6,$7)`,[c.id,owner.id,c.name,c.level,JSON.stringify(c.arena_source),c.foundry_actor_id,c.foundry_world_id]);
    }
    const {default:Fastify}=await import(pathToFileURL(join(root,'node_modules/fastify/fastify.js')));
    app=Fastify();app.setErrorHandler((e,_r,reply)=>reply.code(e.statusCode||500).send({error:e.message}));
    app.addHook('preHandler',async r=>{r.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[r.headers['x-isolated-test-user']||''])).rows[0];});
    await app.register((await load('routes/arena.js')).arenaRoutes);
    worker=await load('jobs/arenaWorker.js');
  }else {
    gm=(await db.query("SELECT id,role FROM users WHERE id=$1 AND role IN ('GM','GM_PRINCIPAL')",[plan.gmId])).rows[0];
    assert(gm,'Authorized existing GM required');
    for(const c of plan.ready){
      const current=(await db.query('SELECT * FROM player_characters WHERE id=$1',[c.characterId])).rows[0];
      assert.equal(profiles.regulationSourceHash(current),c.sourceHash,`${c.name}: official identity changed; recapture before starting`);
    }
  }
  const globalBefore=(await db.query('SELECT config FROM arena_settings')).rows[0].config;
  journal.globalEconomy={entryPo:globalBefore.entryGold,prizePo:globalBefore.winGold};
  const beforeCounts=await counts();
  const sourceBefore=mode==='isolated'?(await db.query('SELECT id,gold,arena_source FROM player_characters ORDER BY id')).rows:null;
  // Private verification covers real copied-character signup and NPC-only double elimination.
  const passes=mode==='isolated'?[{format:'single',characters:true,max:16},{format:'double',characters:false,max:16}]:[{format:'single',characters:false,max:4}];
  const npcMap=new Map();
  for(const pass of passes)for(const group of asGroups(pass.max)){
    if(mode==='public')await waitForPublicQuiescence();
    const label=`TESTE AUTO · N${group.level} · ${journal.tournaments.length+1}`;
    const input={name:label,level:group.level,edition:'arena',format:pass.format,size:group.size};
    const t=mode==='isolated'?await api(gm,'POST','/arena/tournaments',input):await tournaments.createTournament(input,gm.id);
    const record={id:t.id,name:label,level:t.level,size:t.size,format:pass.format,characterCopies:pass.characters,members:group.members.map(c=>({name:c.name,characterId:c.characterId})),status:'registration',retries:0};
    journal.tournaments.push(record);save();
    await db.query(`UPDATE arena_tournaments SET settings=jsonb_set(settings,'{automatedTest}',$2::jsonb) WHERE id=$1`,[t.id,JSON.stringify({batchId:plan.batchId,gmRequested:true,npcCopiesOnly:!pass.characters,isolated:mode==='isolated'})]);
    for(const member of group.members){
      if(pass.characters){
        const quoteHash=(await view(t.id)).quoteHash;
        await api(owner,'POST',`/arena/tournaments/${t.id}/entries`,{characterId:member.characterId,strategy:'balanced',quoteHash});
      }else {
        let npc=npcMap.get(member.characterId);if(!npc){npc=await createNpc(member.npc);npcMap.set(member.characterId,npc);}
        if(mode==='isolated')await api(gm,'POST',`/arena/tournaments/${t.id}/npcs`,{npcId:npc.id});
        else await tournaments.addTournamentNpc(t.id,npc.id);
      }
    }
    for(let i=group.members.length;i<group.size;i++){
      const npc=await createNpc(filler(group.level));
      if(mode==='isolated')await api(gm,'POST',`/arena/tournaments/${t.id}/npcs`,{npcId:npc.id});else await tournaments.addTournamentNpc(t.id,npc.id);
    }
    if(mode==='isolated')await api(gm,'POST',`/arena/tournaments/${t.id}/start`);else await tournaments.startTournament(t.id);
    record.status='running';save();
    const deadline=Date.now()+(mode==='public'?15:5)*60_000;
    for(;;){
      if(mode==='isolated'){await tournaments.driveTournament(t.id);while(await worker.processNextMatch()){ /* Private DB only. */ }}
      const state=await view(t.id);
      if(state.status==='completed'){record.status='completed';record.championId=state.champion_id;break;}
      assert(Date.now()<deadline,`${label}: timeout; inspect journal, do not replay`);
      const retry=state.games.find(g=>g.status==='ready'&&g.attempt&&['completed','cancelled'].includes(g.attempt.status));
      if(retry){assert(retry.attempt.status!=='cancelled',`${label}: simulation cancelled: ${retry.attempt.error}`);assert(record.retries<3,`${label}: draw retry limit`);await tournaments.retryTournamentGame(t.id,retry.id);record.retries++;save();}
      if(mode==='public')await sleep(3000);
    }
    record.matches=(await db.query('SELECT m.id,m.status,m.result->>\'winner\' AS winner,m.engine_version,m.error FROM arena_tournament_attempts a JOIN arena_matches m ON m.id=a.match_id WHERE a.tournament_id=$1 ORDER BY m.created_at',[t.id])).rows;
    assert(record.matches.every(m=>m.status==='completed'&&!m.error&&m.engine_version==='arena-regulation-1.0.0'));
    save();console.log('AUTOTEST_TOURNAMENT_DONE '+JSON.stringify({mode,id:t.id,level:t.level,matches:record.matches.length}));
  }
  const ids=journal.tournaments.map(t=>t.id);
  const economic=(await db.query(`SELECT count(*)::int AS n FROM arena_reward_ledger l JOIN arena_tournament_attempts a ON a.match_id=l.match_id WHERE a.tournament_id=ANY($1::uuid[])`,[ids])).rows[0].n;
  const participants=(await db.query(`SELECT count(*)::int AS n FROM arena_participants p JOIN arena_tournament_attempts a ON a.match_id=p.match_id WHERE a.tournament_id=ANY($1::uuid[]) AND (p.ranked OR p.entry_gold<>0 OR ($2 AND p.character_id IS NOT NULL))`,[ids,mode==='public'])).rows[0].n;
  assert.equal(economic,0);assert.equal(participants,0);
  const currency=(await db.query(`SELECT count(*)::int AS n FROM arena_currency_operations o JOIN arena_tournament_attempts a ON a.match_id=o.match_id WHERE a.tournament_id=ANY($1::uuid[])`,[ids])).rows[0].n;
  assert.equal(currency,0);
  const coverage=(await db.query(`SELECT DISTINCT p.character_id,p.npc_id FROM arena_participants p JOIN arena_tournament_attempts a ON a.match_id=p.match_id WHERE a.tournament_id=ANY($1::uuid[])`,[ids])).rows;
  for(const c of plan.ready){
    assert(coverage.some(p=>p.npc_id===c.npc.id),`${c.name}: NPC copy never fought`);
    if(mode==='isolated')assert(coverage.some(p=>p.character_id===c.characterId),`${c.name}: isolated character never fought`);
  }
  journal.coverage={npcCopies:plan.ready.length,isolatedCharacterCopies:mode==='isolated'?plan.ready.length:0};
  assert.deepEqual((await db.query('SELECT config FROM arena_settings')).rows[0].config,globalBefore);
  if(mode==='isolated'){
    assert.deepEqual(await counts(),beforeCounts);
    assert.deepEqual((await db.query('SELECT id,gold,arena_source FROM player_characters ORDER BY id')).rows,sourceBefore);
    const reports=(await db.query(`SELECT m.id,m.level,m.snapshots,m.result,m.seed,m.engine_version,m.settings FROM arena_matches m JOIN arena_tournament_attempts a ON a.match_id=m.id WHERE a.tournament_id=ANY($1::uuid[]) ORDER BY m.created_at`,[ids])).rows;
    const events=(await db.query(`SELECT e.* FROM arena_match_events e JOIN arena_tournament_attempts a ON a.match_id=e.match_id WHERE a.tournament_id=ANY($1::uuid[]) ORDER BY e.match_id,e.sequence`,[ids])).rows;
    writeFileSync(join(out,'isolated-match-reports.json'),JSON.stringify({reports,events}));
    journal.exportedReports=reports.length;journal.exportedEvents=events.length;
  }
  await db.query('UPDATE arena_npcs SET active=FALSE,updated_at=now() WHERE id=ANY($1::uuid[])',[journal.clones]);
  Object.assign(journal,{status:'completed',finishedAt:new Date().toISOString(),testedCharacters:plan.ready.length,totalMatches:journal.tournaments.reduce((n,t)=>n+t.matches.length,0),economicOperations:0,foundryWrites:0,publicPlayerConsentWrites:0});
  save();console.log('AUTOTEST_CAMPAIGN_DONE '+JSON.stringify({mode,status:journal.status,tested:journal.testedCharacters,tournaments:ids.length,matches:journal.totalMatches}));
}catch(error){journal.status='failed';journal.error=error.stack;save();throw error;}
finally {await app?.close();await db.pool.end();}
