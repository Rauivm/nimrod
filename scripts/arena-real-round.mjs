// One explicitly GM-authorized real-character round. Never records personal standing consent.
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
const mode=process.env.ROUND_MODE;
const batchId='arena-real-round-20261127-7a89d3c1';
const directory='/tmp/'+batchId;
const gmId='9bbdce77-ddff-4a3e-b4cd-27d883d07639';
const expectedPolicy='346462f6489ac2fec36aa1606b385ea4b0ca212f9154bf8d0d6c67e546a773e6';
const {pool,query,transaction}=await import('/app/src/db/index.js');
const {sourceHash}=await import('/app/src/services/arena/canonical.js');
const profiles=await import('/app/src/services/arena/regulation/profile.js');
const {freeRegulationSettings}=await import('/app/src/services/arena/freeRegulationService.js');
const {submitPreparedMatch}=await import('/app/src/services/arena/matchSubmission.js');
const {matchEngineVersion}=await import('/app/src/services/arena/profileValidation.js');
const {runSimulation}=await import('/app/src/jobs/arenaWorker.js');
assert.equal(profiles.regulationPolicyHash,expectedPolicy);
assert(['plan','execute','status','verify'].includes(mode));
mkdirSync(directory,{recursive:true,mode:0o700});
const save=(name,value)=>writeFileSync(directory+'/'+name+'.json',JSON.stringify(value,null,2),{mode:0o600});
const read=name=>JSON.parse(readFileSync(directory+'/'+name+'.json','utf8'));
const protectedTables=['player_characters','arena_settings','arena_rankings','arena_combatants','arena_registrations','arena_regulation_registrations','arena_reward_ledger','arena_currency_operations','arena_npcs'];
async function protectedState(db){
  const state={};
  for(const table of protectedTables){
    const rows=(await db.query('SELECT to_jsonb(t) AS row FROM '+table+' t '+(table==='arena_npcs'?"WHERE template_key IS DISTINCT FROM 'gm-round:"+batchId+"' ":'')+'ORDER BY to_jsonb(t)::text')).rows.map(r=>r.row);
    state[table]={count:rows.length,hash:sourceHash(rows)};
  }
  return state;
}
async function gm(db){assert((await db.query("SELECT id FROM users WHERE id=$1 AND role IN ('GM','GM_PRINCIPAL')",[gmId])).rowCount,'Existing authorized GM required');}
async function batchRows(){return (await query("SELECT id,status,level,ranked,engine_version,rules_version,result,error,request_data,snapshots,settings,finished_at FROM arena_matches WHERE request_data->>'batchId'=$1 ORDER BY request_data->>'roundIndex'",[batchId])).rows;}
try{
  await gm({query});
  if(mode==='plan'){
    assert(!(await batchRows()).length,'Round already exists; inspect it instead of repeating');
    assert(!existsSync(directory+'/submitted.json'),'Round already submitted');
    const characters=(await query('SELECT * FROM player_characters ORDER BY level,id')).rows;
    const ready=[],blocked=[];
    for(const c of characters){const preview=profiles.regulationPreview(c);if(preview.profile){ready.push({id:c.id,userId:c.user_id,name:c.name,level:c.level,actorId:c.foundry_actor_id,worldId:c.foundry_world_id,profile:preview.profile});}else blocked.push({id:c.id,name:c.name,reason:preview.reason});}
    assert(ready.length,'No valid characters');
    assert(!(await query('SELECT 1 FROM arena_participants WHERE active AND character_id=ANY($1::uuid[])',[ready.map(c=>c.id)])).rowCount,'A valid character already has an active match; wait before planning');
    const npcRows=(await query("SELECT * FROM arena_npcs WHERE active AND 'free'=ANY(modes) ORDER BY updated_at,id")).rows;
    const rounds=[];
    for(const level of [...new Set(ready.map(c=>c.level))]){
      const pending=ready.filter(c=>c.level===level);
      while(pending.length){
        const counts=new Map();for(const c of pending)counts.set(c.userId,(counts.get(c.userId)||0)+1);
        pending.sort((a,b)=>counts.get(b.userId)-counts.get(a.userId)||a.id.localeCompare(b.id));
        const a=pending.shift(),i=pending.findIndex(b=>!a.userId||!b.userId||b.userId!==a.userId);
        if(i!==-1){const [b]=pending.splice(i,1);rounds.push({characters:[a.id,b.id],npc:null});}
        else{
          let npc=null;
          for(const candidate of npcRows.filter(n=>n.categories.includes(Math.ceil(level/2)))){
            try{const profile=profiles.regulationProfileFromNpc(candidate);if(profile.level===level){npc={id:candidate.id,name:candidate.name,strategy:candidate.strategy,profile,imageId:candidate.image_id};break;}}catch(e){if(!e.statusCode)throw e;}
          }
          if(!npc){
            const id=randomUUID(),name='Oponente da rodada do mestre · N'+level;
            npc={id,name,strategy:'balanced',dedicated:true,profile:profiles.buildRegulationProfile({name,level,classes:[{id:'fighter',level,rules:'2024',book:'Regulamento Arena v1',subclass:''}],initialClassId:'fighter',origin:{kind:'npc',id}})};
          }
          rounds.push({characters:[a.id],npc});
        }
      }
    }
    const settings=freeRegulationSettings((await query('SELECT config FROM arena_settings WHERE id=TRUE')).rows[0].config);
    for(const [index,round] of rounds.entries()){
      round.requestKey=randomUUID();
      const snapshots=round.characters.map(id=>({profile:ready.find(c=>c.id===id).profile,strategy:'balanced',characterId:id}));
      if(round.npc)snapshots.push({profile:round.npc.profile,strategy:round.npc.strategy,npcId:round.npc.id});
      assert.equal(snapshots.length,2);assert.equal(snapshots[0].profile.level,snapshots[1].profile.level);
      const result=await runSimulation({snapshots,seed:createHash('sha256').update(batchId+':preflight:'+index).digest('hex'),settings,engine_version:matchEngineVersion(snapshots)});
      assert.equal(result.engineVersion,'arena-regulation-1.0.0');assert.equal(result.rulesVersion,'NIMROD-ARENA-1');assert(result.events.length);
    }
    const plan={batchId,gmId,policyHash:expectedPolicy,createdAt:new Date().toISOString(),ready,blocked,rounds,settings,protectedBefore:await protectedState({query})};
    save('plan',plan);
    console.log(JSON.stringify({mode,batchId,valid:ready.length,blocked:blocked.length,matches:rounds.length,pcVsPc:rounds.filter(r=>!r.npc).length,pcVsNpc:rounds.filter(r=>r.npc).length,simulationsPassed:rounds.length,levels:Object.fromEntries([...new Set(ready.map(c=>c.level))].map(l=>[l,ready.filter(c=>c.level===l).length])),blockedReasons:blocked}));
  }
  if(mode==='execute'){
    assert.equal(process.env.ROUND_AUTHORIZATION,batchId,'Explicit authorization required');
    const plan=read('plan');assert.equal(plan.batchId,batchId);
    const submitted=await transaction(async db=>{
      await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");
      await gm(db);
      assert(!(await db.query("SELECT 1 FROM arena_matches WHERE request_data->>'batchId'=$1",[batchId])).rowCount,'Batch exists: never repeat');
      assert(!existsSync(directory+'/submitted.json'),'Batch has a submission receipt');
      const current=(await db.query('SELECT * FROM player_characters WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',[plan.ready.map(c=>c.id)])).rows;
      assert.equal(current.length,plan.ready.length);
      assert.deepEqual(await protectedState(db),plan.protectedBefore,'Protected data changed after plan; capture a fresh plan');
      const currentById=new Map(current.map(c=>[c.id,c]));
      const settings=freeRegulationSettings((await db.query('SELECT config FROM arena_settings WHERE id=TRUE')).rows[0].config);
      assert.deepEqual(settings,plan.settings);
      const seen=new Set(),matches=[];
      for(const [index,round] of plan.rounds.entries()){
        const participants=[];
        for(const id of round.characters){
          assert(!seen.has(id));seen.add(id);
          const c=currentById.get(id),planned=plan.ready.find(r=>r.id===id),profile=profiles.regulationProfileFromCharacter(c);
          assert.equal(c.user_id,planned.userId);assert.deepEqual(profile,planned.profile);
          // Unlinked real sheets retain owner_id=NULL. Builtin image avoids assigning a media owner.
          participants.push({character:c.user_id?c:{...c,token_img:null,portrait_img:null},snapshot:{profile,strategy:'balanced',characterId:c.id,portrait:c.portrait_img}});
        }
        if(round.npc){
          let npc;
          if(round.npc.dedicated){
            npc=(await db.query(`INSERT INTO arena_npcs(id,name,profile,strategy,active,categories,created_by,modes,template_key)
              VALUES($1,$2,$3,'balanced',FALSE,$4,$5,ARRAY['free'],$6) RETURNING *`,[round.npc.id,round.npc.name,JSON.stringify(round.npc.profile),[Math.ceil(round.npc.profile.level/2)],gmId,'gm-round:'+batchId])).rows[0];
          }else npc=(await db.query("SELECT * FROM arena_npcs WHERE id=$1 AND active AND 'free'=ANY(modes) FOR SHARE",[round.npc.id])).rows[0];
          assert(npc);
          const profile=profiles.regulationProfileFromNpc(npc);assert.deepEqual(profile,round.npc.profile);
          participants.push({npc,snapshot:{profile,strategy:npc.strategy,npcId:npc.id,image:npc.image_id?{kind:'media',id:npc.image_id}:{kind:'builtin',key:'gladiator-v1'}}});
        }
        const authorization={kind:'gm-authorized-single-round',authorizedBy:gmId,scope:'Each currently valid character participates exactly once in this batch',instruction:'faça que todos os jogadores com fichas válidas joguem uma partida da arena',personalStandingConsent:false};
        const match=await submitPreparedMatch(db,{requesterId:gmId,requestKey:round.requestKey,requestData:{mode:'free-regulation',batchId,roundIndex:index,authorization,characterIds:round.characters,strategy:'balanced'},participants,ranked:false,settings});
        matches.push({id:match.id,characterIds:round.characters,npcId:round.npc?.id??null});
      }
      assert.equal(seen.size,plan.ready.length);
      return {batchId,submittedAt:new Date().toISOString(),valid:plan.ready.length,matches};
    });
    save('submitted',submitted);console.log(JSON.stringify(submitted));
  }
  if(mode==='status'||mode==='verify'){
    const rows=await batchRows();
    const counts={};for(const r of rows)counts[r.status]=(counts[r.status]||0)+1;
    const status={batchId,matches:rows.length,counts,errors:rows.filter(r=>r.error).map(r=>({id:r.id,error:r.error}))};
    if(mode==='verify'){
      const plan=read('plan');assert.equal(rows.length,plan.rounds.length);assert(rows.every(m=>m.status==='completed'));
      const participants=(await query("SELECT p.* FROM arena_participants p JOIN arena_matches m ON m.id=p.match_id WHERE m.request_data->>'batchId'=$1",[batchId])).rows;
      const real=participants.filter(p=>p.character_id);assert.equal(real.length,plan.ready.length);
      assert.deepEqual(real.map(p=>p.character_id).sort(),plan.ready.map(c=>c.id).sort());assert(participants.every(p=>!p.active&&!p.ranked&&p.entry_gold===0));
      assert.deepEqual(await protectedState({query}),plan.protectedBefore,'Protected character/economy/ranking/consent data changed');
      for(const m of rows){
        assert(!m.ranked);assert.equal(m.engine_version,'arena-regulation-1.0.0');assert.equal(m.rules_version,'NIMROD-ARENA-1');assert.deepEqual(m.settings,plan.settings);
        const count=Number((await query('SELECT count(*) FROM arena_match_events WHERE match_id=$1',[m.id])).rows[0].count);assert(count>0);
        const report=await (await import('/app/src/services/arena/arenaService.js')).matchReport(m.id,{id:gmId,role:'GM'});assert(report.events.length);assert.equal(report.rewards.length,0);
      }
      const {getHistory}=await import('/app/src/services/arena/arenaService.js');
      for(const owner of new Set(plan.ready.map(c=>c.userId).filter(Boolean))){
        const history=await getHistory(owner);const ownerMatches=new Set(rows.filter(m=>participants.some(p=>p.match_id===m.id&&p.owner_id===owner)).map(m=>m.id));
        for(const id of ownerMatches)assert(history.rows.some(r=>r.id===id),'Missing real owner history '+id);
      }
      status.validCharacters=real.length;status.linkedCharacters=real.filter(p=>p.owner_id).length;status.unlinkedCharacters=real.filter(p=>!p.owner_id).length;status.playerAccounts=new Set(real.map(p=>p.owner_id).filter(Boolean)).size;status.protectedDataUnchanged=true;status.ownerHistoriesVerified=true;status.completedAt=new Date().toISOString();
      status.results=rows.map(m=>({id:m.id,level:m.level,participants:m.snapshots.map((s,i)=>({characterId:s.characterId??null,npcId:s.npcId??null,name:s.profile.name,outcome:m.result.winner===null?'draw':m.result.winner===i?'win':'loss'})),result:m.result}));
      save('verified',status);
    }
    console.log(JSON.stringify(status));
  }
}finally{await pool.end();}
