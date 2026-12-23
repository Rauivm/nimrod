// Real Arena API + worker + built frontend against a new disposable DB schema.
// Never loads .env and never listens outside loopback. Synthetic data is test-only.
import Fastify from 'fastify';
import staticFiles from '@fastify/static';
import multipart from '@fastify/multipart';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {strong,weak,source} from '../tests/arenaFixtures.js';
import {v2Character} from '../tests/arenaV2Fixtures.js';
import {buildNpcTemplate} from '../src/services/arena/npcTemplates.js';
export async function startArenaTestServer() {
  const connection=process.env.ARENA_TEST_DATABASE_URL;
  if(!connection)throw new Error('ARENA_TEST_DATABASE_URL is required.');
  const url=new URL(connection);
  if(url.hostname!=='127.0.0.1' || url.port!=='55439' || url.pathname!=='/arena_test')throw new Error('Disposable Arena test database required.');
  const mediaDir=await mkdtemp(path.join(tmpdir(),'nimrod-arena-ui-'));
  process.env.ARENA_MEDIA_DIR=mediaDir;
  const schema=`arena_ui_${randomUUID().replaceAll('-','')}`,client=new pg.Client({connectionString:connection});
  await client.connect();await client.query(`CREATE SCHEMA ${schema}`);await client.end();
  url.searchParams.set('options',`-csearch_path=${schema}`);process.env.DATABASE_URL=url.toString();
  const db=await import('../src/db/index.js');await db.runMigrations();
  const arena=await import('../src/services/arena/arenaService.js'),worker=await import('../src/jobs/arenaWorker.js');
  const {sourceHash}=await import('../src/services/arena/characterAdapter.js');
  const makeUser=async role=>{const id=randomUUID();return(await db.query('INSERT INTO users(id,email,name,display_name,role) VALUES($1,$2,$3,$3,$4) RETURNING *',[id,`${id}@ui.arena.invalid`,role==='GM'?'Mestre de teste':'Jogador de teste',role])).rows[0];};
  const gm=await makeUser('GM'),player=await makeUser('PLAYER');
  const money=await import('../src/services/arena/currencyService.js');
  const {applyCurrencyOperation}=await import('../../foundry-module/nimrod-sync/currency.js');
  const identity={worldId:'arena-ui-test',user:gm,foundryUserId:'synthetic-gm'},clientId=randomUUID(),actors=new Map();
  let pumping=false;
  const pump=async()=> {
    if(pumping)return; pumping=true;
    try {
      for(let i=0;i<10;i++) {
        const {operation}=await money.claimCurrency(identity,clientId);if(!operation)break;
        await applyCurrencyOperation(operation,{actor:actors.get(operation.actorId),clientId,request:(path,data)=>path.endsWith('/prepare')
          ?money.prepareCurrency(identity,operation.id,data):money.acknowledgeCurrency(identity,operation.id,data)});
      }
    }finally{pumping=false;}
  };
  await pump();
  const config={...(await arena.getSettings()),entryGold:5,winGold:9,winXp:7};
  await db.query('UPDATE arena_settings SET config=$1',[JSON.stringify(config)]);
  await arena.saveNpc({name:'Gladiador NPC de teste',profile:weak(),active:true,strategy:'aggressive',categories:[1]},gm.id);
  let character;
  for(let i=0;i<24;i++){
    const owner=i===0?player:await makeUser('PLAYER'),id=randomUUID(),p=strong();p.name=`Guerreiro de teste ${String(i+1).padStart(2,'0')}`;const s=source(p);
    await db.query(`INSERT INTO player_characters(id,user_id,name,level,gold,arena_source,foundry_actor_id,foundry_world_id,foundry_currency,currency_synced_at)
      VALUES($1,$2,$3,1,0,$4,$5,'arena-ui-test','{"gp":100,"cp":0,"sp":0,"ep":0,"pp":0}',now())`,[id,owner.id,p.name,JSON.stringify(s),id.slice(0,16)]);
    actors.set(id.slice(0,16),{type:'character',flags:{},system:{currency:{gp:100,cp:0,sp:0,ep:0,pp:0}},async update(data) {
      this.system.currency.gp=data['system.currency.gp'];this.flags['nimrod-sync']={arenaCurrency:data['flags.nimrod-sync.arenaCurrency']};
    }});
    await db.query('INSERT INTO arena_combatants(character_id,profile,source_hash,approved_by) VALUES($1,$2,$3,$4)',[id,JSON.stringify(p),sourceHash(s),gm.id]);
    await arena.enroll(owner.id,{characterId:id,strategy:'aggressive',requestKey:randomUUID(),quoteHash:sourceHash(config)});await pump();await worker.processNextMatch();await pump();
    if(!i)character={id,name:p.name};
  }
  // A real high-level caster match exercises spell audit and exact-level UI.
  const high=v2Character('druid-shaper',20),highId=randomUUID(),highActorId=highId.slice(0,16);
  await db.query(`INSERT INTO player_characters(id,user_id,name,level,gold,arena_source,foundry_actor_id,foundry_world_id,foundry_currency,currency_synced_at)
    VALUES($1,$2,$3,20,0,$4,$5,'arena-ui-test','{"gp":100}',now())`,[highId,player.id,high.character.name,JSON.stringify(high.character.arena_source),highActorId]);
  actors.set(highActorId,{type:'character',flags:{},system:{currency:{gp:100}},async update(data){this.system.currency.gp=data['system.currency.gp'];this.flags['nimrod-sync']={arenaCurrency:data['flags.nimrod-sync.arenaCurrency']};}});
  await arena.approveCharacter(highId,high.selection,gm.id);
  await arena.saveNpc({...buildNpcTemplate('fighter-greatweapon',20),active:true,modes:['free']},gm.id);
  const highMatch=await arena.enroll(player.id,{characterId:highId,strategy:'aggressive',requestKey:randomUUID(),quoteHash:sourceHash(config)});await pump();await worker.processNextMatch();await pump();
  // Current adapters are exercised through the same HTTP UI, with sanitized
  // mechanical fixtures in this disposable schema only.
  const corpus=JSON.parse(readFileSync(new URL('../tests/fixtures/arena-corpus-20261030.json',import.meta.url),'utf8')).characters;
  const modern=[];
  for(const [index,name] of [[6,'Guerreiro 2024 de teste'],[37,'Monge 2024 de teste'],[22,'Ficha incompleta de teste']]){
    const c=structuredClone(corpus[index]),id=randomUUID();
    await db.query(`INSERT INTO player_characters(id,user_id,name,level,arena_source,foundry_actor_id,foundry_world_id,foundry_currency,currency_synced_at)
      VALUES($1,$2,$3,$4,$5,$6,'arena-ui-test','{"gp":100}',now())`,[id,player.id,name,c.level,JSON.stringify(c.arena_source),id.slice(0,16)]);
    modern.push({id,name,source:c.arena_source});
  }
  for(let n=1;n<=2;n++)await arena.saveNpc({...buildNpcTemplate('fighter-champion-2024',3),name:`Campeão 2024 de torneio ${n}`,active:true,modes:['tournament']},gm.id);
  const regulationSource=structuredClone(corpus.find(c=>c.arena_source?.items.filter(i=>i.type==='class').length===1&&c.arena_source.items.some(i=>i.type==='class'&&i.system.identifier==='sorcerer')&&c.level===12)),regulationId=randomUUID(),regulationName='Feiticeiro adaptado da interface';
  await db.query(`INSERT INTO player_characters(id,user_id,name,level,arena_source,foundry_actor_id,foundry_world_id) VALUES($1,$2,$3,12,$4,$5,'arena-ui-test')`,[regulationId,player.id,regulationName,JSON.stringify(regulationSource.arena_source),regulationId.slice(0,16)]);
  const regulationNpcs=[];
  for(const [n,id]of ['fighter-bulwark','rogue-duelist','druid-shaper'].entries()){
    const npc=await arena.saveNpc({...buildNpcTemplate(id,12),name:`Adversário padronizado ${n+1}`,active:true,modes:['free','tournament']},gm.id);regulationNpcs.push({id:npc.id,name:npc.name});
  }
  const app=Fastify();
  await app.register(multipart,{limits:{fileSize:8*1024*1024}});
  app.setErrorHandler((e,_req,reply)=>reply.code(e.statusCode||500).send({error:e.message}));
  await app.register(async api=>{
    api.addHook('preHandler',async req=>{req.user=req.headers.cookie?.includes('arena_ui=gm')?gm:player;});
    api.get('/me',async req=>({...req.user,displayName:req.user.display_name,lgpdConsent:true}));
    api.get('/notifications',async()=>({items:[]}));
    api.get('/world/calendar',async(_req,reply)=>reply.code(503).send({error:'Calendar outside Arena test scope'}));
    await api.register((await import('../src/routes/arena.js')).arenaRoutes);
  },{prefix:'/api'});
  const dist=fileURLToPath(new URL('../../frontend/dist',import.meta.url)),release=readFileSync(path.join(dist,'index.html'),'utf8').match(/\/arena-release-[0-9]+\//)?.[0];
  await app.register(staticFiles,{root:dist});
  if(release)await app.register(staticFiles,{root:dist,prefix:release,decorateReply:false});
  app.setNotFoundHandler((req,reply)=>req.url.startsWith('/api/')?reply.code(404).send({error:'Outside test scope'}):reply.sendFile('index.html'));
  const timer=setInterval(()=>void pump(),500),stop=worker.startArenaWorker();await app.listen({host:'127.0.0.1',port:0});
  return {base:app.listeningOrigin,player,gm,character,modern,regulationCharacter:{id:regulationId,name:regulationName},regulationNpcs,highMatchId:highMatch.id,close:async()=>{clearInterval(timer);while(pumping)await new Promise(resolve=>setTimeout(resolve,10));await stop();await app.close();await db.pool.end();if(path.dirname(mediaDir)===path.resolve(tmpdir()) && path.basename(mediaDir).startsWith('nimrod-arena-ui-'))await rm(mediaDir,{recursive:true,force:true});}};
}
