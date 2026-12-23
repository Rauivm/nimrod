import {beforeAll,afterAll,beforeEach,describe,it,expect} from 'vitest';
import Fastify from 'fastify';
import multipart from '@fastify/multipart';
import staticFiles from '@fastify/static';
import sharp from 'sharp';
import http from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {profile,strong,weak,source} from './arenaFixtures.js';
import {publicUploadPathAllowed} from '../src/lib/arenaMediaPolicy.js';

const connection=process.env.ARENA_TEST_DATABASE_URL;
if(connection){const u=new URL(connection);if(u.hostname!=='127.0.0.1'||u.port!=='55439'||u.pathname!=='/arena_test')throw Error('Disposable Arena test database required');}
describe.runIf(Boolean(connection))('Arena media — real SQL, image codecs, HTTP and worker',()=> {
  let db,app,arena,worker,gm,player,stranger,character,temporary,origin,originUrl,image,tokenBytes,requested=[];
  const savedEnv={};
  const sha=data=>createHash('sha256').update(data).digest('hex');
  const req=(user,method,url,payload,headers={})=>app.inject({method,url,payload,headers:{'x-test-user':user?.id || '',...headers}});
  const upload=async(user,data=image,mime='image/png')=> {
    const boundary='arena-media-'+randomUUID();
    const payload=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="portrait.png"\r\nContent-Type: ${mime}\r\n\r\n`),data,Buffer.from(`\r\n--${boundary}--\r\n`)]);
    return req(user,'POST','/arena/admin/media',payload,{'content-type':`multipart/form-data; boundary=${boundary}`});
  };
  const user=async(role='PLAYER')=>{const id=randomUUID();return(await db.query('INSERT INTO users(id,email,name,role) VALUES($1,$2,$3,$4) RETURNING *',[id,`${id}@media.arena.invalid`,'Media Test',role])).rows[0];};
  const enroll=()=>req(player,'POST','/arena/matches',{characterId:character.id,strategy:'aggressive',requestKey:randomUUID(),quoteHash:''});
  const enter=async()=> {
    const overview=await arena.overview(player.id);
    return req(player,'POST','/arena/matches',{characterId:character.id,strategy:'aggressive',requestKey:randomUUID(),quoteHash:overview.quoteHash});
  };
  beforeAll(async()=> {
    temporary=await mkdtemp(path.join(os.tmpdir(),'nimrod-media-integration-'));
    for(const [key,value] of Object.entries({UPLOADS_DIR:temporary,ARENA_MEDIA_DIR:path.join(temporary,'.arena-private'),ARENA_MEDIA_LIBRARY_ROOTS:JSON.stringify({portraits:path.join(temporary,'approved')}),FOUNDRY_PUBLIC_URL:'https://foundry.media.invalid'})){savedEnv[key]=process.env[key];process.env[key]=value;}
    savedEnv.FOUNDRY_ASSET_ORIGIN=process.env.FOUNDRY_ASSET_ORIGIN;savedEnv.ARENA_MEDIA_MAX_BYTES=process.env.ARENA_MEDIA_MAX_BYTES;
    await mkdir(path.join(temporary,'approved'));await mkdir(path.join(temporary,'avatars'));await writeFile(path.join(temporary,'avatars','normal.png'),'normal public asset');
    const pixels=Buffer.alloc(80*40*3);
    for(let y=0;y<40;y++)for(let x=0;x<80;x++){const i=(y*80+x)*3;pixels[i]=x<40?255:0;pixels[i+2]=x>=40?255:0;}
    image=await sharp(pixels,{raw:{width:80,height:40,channels:3}}).png().toBuffer();
    await writeFile(path.join(temporary,'approved','portrait.png'),image);
    origin=http.createServer((request,response)=>{requested.push(request.url);if(request.url==='/worlds/test/token.png' && tokenBytes){response.setHeader('Content-Type','image/png');response.end(tokenBytes);}else if(request.url==='/worlds/test/portrait.png'){response.setHeader('Content-Type','image/png');response.end(image);}else{response.writeHead(404);response.end();}});
    await new Promise(resolve=>origin.listen(0,'127.0.0.1',resolve));originUrl=`http://127.0.0.1:${origin.address().port}`;process.env.FOUNDRY_ASSET_ORIGIN=originUrl;
    const {default:pg}=await import('pg'),setup=new pg.Client({connectionString:connection});await setup.connect();
    const schema='arena_media_'+randomUUID().replaceAll('-','');await setup.query(`CREATE SCHEMA ${schema}`);await setup.end();
    const u=new URL(connection);u.searchParams.set('options',`-csearch_path=${schema}`);process.env.DATABASE_URL=u.toString();
    db=await import('../src/db/index.js');await db.runMigrations();arena=await import('../src/services/arena/arenaService.js');worker=await import('../src/jobs/arenaWorker.js');
    app=Fastify();app.setErrorHandler((error,_req,reply)=>reply.code(error.statusCode||500).send({error:error.message}));
    await app.register(multipart,{limits:{fileSize:20*1024*1024}});
    app.addHook('preHandler',async request=>{request.user=(await db.query('SELECT * FROM users WHERE id::text=$1',[request.headers['x-test-user'] || ''])).rows[0];});
    await app.register(staticFiles,{root:temporary,prefix:'/uploads/',allowedPath:publicUploadPathAllowed});
    await app.register((await import('../src/routes/arena.js')).arenaRoutes);await app.ready();
  });
  beforeEach(async()=> {
    process.env.ARENA_MEDIA_MAX_BYTES=String(8*1024*1024);tokenBytes=image;requested=[];
    await db.query('UPDATE arena_npcs SET active=FALSE');gm=await user('GM');player=await user();stranger=await user();
    const p=strong(),s=source(p),id=randomUUID();
    character=(await db.query(`INSERT INTO player_characters(id,user_id,name,level,arena_source,foundry_actor_id,foundry_world_id,foundry_currency,token_img,portrait_img)
      VALUES($1,$2,$3,1,$4,$5,'media-test','{"gp":5}', 'worlds/test/token.png','worlds/test/portrait.png') RETURNING *`,[id,player.id,p.name,JSON.stringify(s),id.slice(0,16)])).rows[0];
    const {sourceHash}=await import('../src/services/arena/characterAdapter.js');
    await db.query('INSERT INTO arena_combatants(character_id,profile,source_hash,approved_by) VALUES($1,$2,$3,$4)',[id,JSON.stringify(p),sourceHash(s),gm.id]);
    await arena.saveNpc({name:'Media test opponent',profile:weak(),active:true,strategy:'aggressive',categories:[1]},gm.id);
  });
  afterAll(async()=> {
    await app?.close();await db?.pool.end();if(origin)await new Promise(resolve=>origin.close(resolve));
    for(const [key,value] of Object.entries(savedEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
    if(temporary){const p=path.resolve(temporary);if(!p.startsWith(path.resolve(os.tmpdir())+path.sep)||!path.basename(p).startsWith('nimrod-media-integration-'))throw Error('Unsafe cleanup');await rm(p,{recursive:true,force:true});}
  });
  it('requires GM upload/import/edit permissions and private image access',async()=> {
    expect((await upload(null)).statusCode).toBe(401);expect((await upload(player)).statusCode).toBe(403);
    const created=await upload(gm);expect(created.statusCode,created.body).toBe(201);const asset=created.json();
    const own=await req(gm,'GET',asset.url.replace('/api',''));expect(own.statusCode).toBe(200);expect(own.headers['content-type']).toContain('image/webp');
    expect((await req(player,'GET',asset.url.replace('/api',''))).statusCode).toBe(404);
    expect((await req(null,'GET',asset.url.replace('/api',''))).statusCode).toBe(401);
    expect((await req(gm,'GET',asset.url.replace('/api',''),undefined,{'if-none-match':own.headers.etag})).statusCode).toBe(304);
    expect((await req(player,'GET',asset.url.replace('/api',''),undefined,{'if-none-match':own.headers.etag})).statusCode).toBe(404);
    expect((await req(player,'POST',`/arena/admin/media/${asset.id}/token`,{centerX:.5,centerY:.5,zoom:1,shape:'circle',frame:'none'})).statusCode).toBe(403);
  });
  it('normalizes uploaded bytes and denies direct access through the public static server',async()=> {
    const created=(await upload(gm)).json(),row=(await db.query('SELECT * FROM arena_media WHERE id=$1',[created.id])).rows[0];
    expect(row.storage_name).toMatch(/^[a-f\d]{64}\.webp$/);expect(row.width).toBe(80);expect(row.height).toBe(40);
    for(const prefix of ['.arena-private','%2earena-private','%252earena-private'])expect((await req(null,'GET',`/uploads/${prefix}/${row.storage_name}`)).statusCode).toBe(404);
    expect((await req(null,'GET','/uploads/avatars/normal.png')).statusCode).toBe(200);
    await expect(db.query('UPDATE arena_media SET label=$2 WHERE id=$1',[created.id,'changed'])).rejects.toThrow('immutable');
  });
  it('rejects disguised SVG, invalid content and per-request size overflow',async()=> {
    expect((await upload(gm,Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'))).statusCode).toBe(400);
    expect((await upload(gm,Buffer.from('invalid'))).statusCode).toBe(400);
    expect((await upload(gm,image,'image/svg+xml')).statusCode).toBe(400);
    process.env.ARENA_MEDIA_MAX_BYTES='65536';expect((await upload(gm,Buffer.alloc(65537))).statusCode).toBe(413);
  });
  it('renders an actual circular cropped token with transparency and the chosen frame',async()=> {
    const original=(await upload(gm)).json();
    const response=await req(gm,'POST',`/arena/admin/media/${original.id}/token`,{centerX:1,centerY:.5,zoom:1,shape:'circle',frame:'gold'});
    expect(response.statusCode,response.body).toBe(201);const token=response.json();
    const png=await req(gm,'GET',token.url.replace('/api','')),{data,info}=await sharp(png.rawPayload).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    expect(info.width).toBe(512);expect(info.height).toBe(512);expect(data[3]).toBe(0);
    const center=(256*512+256)*4;expect(data[center+2]).toBeGreaterThan(220);expect(data[center]).toBeLessThan(30);
    const edge=(256*512+505)*4;expect(data[edge]).toBeGreaterThan(180);expect(data[edge+1]).toBeGreaterThan(140);expect(data[edge+3]).toBeGreaterThan(240);
    const invalid=await req(gm,'POST',`/arena/admin/media/${original.id}/token`,{centerX:0,centerY:0,zoom:0,shape:'circle',frame:'gold'});expect(invalid.statusCode).toBe(400);
  });
  it('imports only configured library files and trusted Foundry static paths',async()=> {
    const listing=await req(gm,'GET','/arena/admin/media/browse?root=portraits');expect(listing.statusCode).toBe(200);expect(listing.json().entries[0].name).toBe('portrait.png');
    const imported=await req(gm,'POST','/arena/admin/media/import',{root:'portraits',relative:'portrait.png',label:'Approved portrait'});expect(imported.statusCode,imported.body).toBe(200);
    for(const body of [{root:'portraits',relative:'../avatars/normal.png',label:'bad'},{path:'https://evil.invalid/worlds/test/token.png',label:'bad'},{path:'worlds/test/token.png',root:'portraits',relative:'portrait.png',label:'mixed'}])expect((await req(gm,'POST','/arena/admin/media/import',body)).statusCode).toBe(400);
    const foundry=await req(gm,'POST','/arena/admin/media/import',{path:'worlds/test/token.png',label:'From Foundry'});expect(foundry.statusCode,foundry.body).toBe(200);
  });
  it('captures the prototype token before simulation and keeps bytes after the origin changes',async()=> {
    const response=await enter();expect(response.statusCode,response.body).toBe(202);const match=response.json(),imageId=match.snapshots[0].image.id;
    expect((await db.query('SELECT status FROM arena_media WHERE id=$1',[imageId])).rows[0].status).toBe('pending');
    expect(await worker.processNextMatch()).toBe(true);
    const report=await arena.matchReport(match.id,player);expect(report.status).toBe('completed');expect(report.snapshots[0].image.id).toBe(imageId);
    expect(requested[0]).toBe('/worlds/test/token.png');expect(requested).not.toContain('/worlds/test/portrait.png');
    const first=await req(player,'GET',`/arena/media/${imageId}`);expect(first.statusCode).toBe(200);
    tokenBytes=await sharp({create:{width:10,height:10,channels:3,background:'green'}}).png().toBuffer();
    const later=await req(player,'GET',`/arena/media/${imageId}`);expect(sha(first.rawPayload)).toBe(sha(later.rawPayload));
    await expect(db.query("UPDATE arena_matches SET snapshots='[]' WHERE id=$1",[match.id])).rejects.toThrow('immutable');
  });
  it('falls back from a missing token to the actor portrait without a scene token',async()=> {
    tokenBytes=null;const response=await enter();expect(response.statusCode,response.body).toBe(202);await worker.processNextMatch();
    expect(requested).toEqual(['/worlds/test/token.png','/worlds/test/portrait.png']);
    expect((await db.query('SELECT status FROM arena_media WHERE id=$1',[response.json().snapshots[0].image.id])).rows[0].status).toBe('ready');
  });
  it('uses a permanent fallback instead of cancelling a duel for unavailable images',async()=> {
    await db.query("UPDATE player_characters SET token_img='worlds/test/missing.png',portrait_img=NULL WHERE id=$1",[character.id]);
    const response=await enter();expect(response.statusCode,response.body).toBe(202);await worker.processNextMatch();
    expect((await arena.matchReport(response.json().id,player)).status).toBe('completed');
    expect((await db.query('SELECT status FROM arena_media WHERE id=$1',[response.json().snapshots[0].image.id])).rows[0].status).toBe('fallback');
  });
  it('preserves NPC images in historical snapshots when editing or duplicating the NPC',async()=> {
    const imageA=(await upload(gm)).json(),npc=await arena.saveNpc({name:'Portrait gladiator',profile:profile(),strategy:'defensive',active:true,categories:[1],imageId:imageA.id,modes:['free']},gm.id);
    const duplicate=await req(gm,'POST',`/arena/admin/npcs/${npc.id}/duplicate`,{});expect(duplicate.statusCode,duplicate.body).toBe(200);expect(duplicate.json()).toMatchObject({active:false,image_id:imageA.id});
    await db.query('UPDATE arena_npcs SET active=FALSE WHERE id<>$1',[npc.id]);const response=await enter();expect(response.statusCode,response.body).toBe(202);expect(response.json().snapshots[1].image.id).toBe(imageA.id);
    const imageB=(await upload(gm)).json();await arena.saveNpc({id:npc.id,name:npc.name,profile:npc.profile,strategy:npc.strategy,active:false,categories:[1],imageId:imageB.id},gm.id);
    await worker.processNextMatch();expect((await arena.matchReport(response.json().id,player)).snapshots[1].image.id).toBe(imageA.id);
    expect((await req(player,'GET',`/arena/media/${imageA.id}`)).statusCode).toBe(200);
  });
  it('generates validated batches atomically, requires GM and preserves edits on repetition',async()=> {
    const body={templateIds:['fighter-bulwark','fighter-duelist'],levels:[1,2]};
    expect((await req(player,'POST','/arena/admin/npcs/generate',body)).statusCode).toBe(403);
    const preview=await req(gm,'POST','/arena/admin/npcs/preview',body);expect(preview.statusCode,preview.body).toBe(200);expect(preview.json().npcs).toHaveLength(4);
    const created=await req(gm,'POST','/arena/admin/npcs/generate',body);expect(created.statusCode,created.body).toBe(200);expect(created.json().created).toHaveLength(4);
    const original=created.json().created[0];expect(original.active).toBe(false);expect(original.profile.maxHp).toBe(12);
    await db.query("UPDATE arena_npcs SET name='GM edit',active=TRUE,strategy='aggressive' WHERE id=$1",[original.id]);
    const repeat=await req(gm,'POST','/arena/admin/npcs/generate',body);expect(repeat.json().created).toHaveLength(0);expect(repeat.json().skipped).toHaveLength(4);
    expect((await db.query('SELECT name,active,strategy FROM arena_npcs WHERE id=$1',[original.id])).rows[0]).toEqual({name:'GM edit',active:true,strategy:'aggressive'});
    const invalid=await req(gm,'POST','/arena/admin/npcs/generate',{templateIds:['fighter-twinblade','wizard'],levels:[1,20]});expect(invalid.statusCode).toBe(400);
    expect((await db.query("SELECT 1 FROM arena_npcs WHERE template_key LIKE '%fighter-twinblade%'" )).rowCount).toBe(0);
  });
  it('executes approved Champion levels 3, 5, 11 and 20 through HTTP, the real worker and immutable history',async()=> {
    const {buildNpcTemplate}=await import('../src/services/arena/npcTemplates.js');
    const {simulate}=await import('../src/services/arena/engineDispatcher.js');
    const {getRanking}=await import('../src/services/arena/rankingService.js');
    await db.query('UPDATE arena_npcs SET active=FALSE');
    await db.query("UPDATE arena_settings SET config=jsonb_set(config,'{dailyLimit}','10')");
    for(const level of [3,5,11,20]){
      const p=buildNpcTemplate('fighter-bulwark',level).profile,s=source(p);s.combatSchema=2;s.system.attributes.movement={walk:30,units:'ft'};s.system.attributes.prof=2+Math.floor((level-1)/4);s.system.attributes.ac={value:19};
      s.items.push({_id:'champion',type:'subclass',name:'Champion',system:{identifier:'champion',source:{rules:'2014'}}});
      await db.query('UPDATE player_characters SET level=$2,arena_source=$3 WHERE id=$1',[character.id,level,JSON.stringify(s)]);
      const selection={rules:'SRD-5.1-2014',engineVersion:'arena-2.0.0',weaponItemId:'sword',armorItemId:'armor',shieldItemId:'shield',style:'defense',secondaryStyle:level>=10?'dueling':null,twoHanded:false};
      const approved=await req(gm,'POST','/arena/admin/approve',{characterId:character.id,selection});expect(approved.statusCode,approved.body).toBe(200);
      await arena.saveNpc({...buildNpcTemplate('fighter-greatweapon',level),active:true,modes:['free']},gm.id);
      const enrolled=await enter();expect(enrolled.statusCode,enrolled.body).toBe(202);const match=enrolled.json();expect(match.engine_version).toBe('arena-2.0.0');expect(match.level).toBe(level);
      expect(await worker.processNextMatch()).toBe(true);const report=await arena.matchReport(match.id,player);expect(report.status,report.error).toBe('completed');
      expect(simulate({snapshots:report.snapshots,seed:report.seed,maxRounds:report.settings.maxRounds,engineVersion:report.engine_version}).events).toEqual(report.events);
      const ranking=await getRanking({level,userId:player.id});expect(ranking.rows.some(r=>r.character_id===character.id)).toBe(true);
      expect(report.rewards.every(r=>r.character_id===character.id)).toBe(true);
    }
    const originalLevel=await getRanking({level:3,userId:player.id});expect(originalLevel.rows.find(r=>r.character_id===character.id).level).toBe(3);
  });
  it('keeps tournament-only NPCs out of free matching and forbids invalid image IDs',async()=> {
    await db.query('UPDATE arena_npcs SET modes=ARRAY[\'tournament\']');expect((await enter()).statusCode).toBe(409);
    await expect(arena.saveNpc({name:'bad',profile:profile(),strategy:'balanced',active:false,categories:[1],imageId:randomUUID()},gm.id)).rejects.toThrow('imagem válida');
    expect((await enroll()).statusCode).toBe(400);
  });
  it('approves all eight caster classes at level 20 and persists worker replay, tokens and exact-level standings',async()=> {
    const {v2Character}=await import('./arenaV2Fixtures.js'),{buildNpcTemplate}=await import('../src/services/arena/npcTemplates.js');
    const {simulate}=await import('../src/services/arena/engineDispatcher.js'),{getRanking}=await import('../src/services/arena/rankingService.js');
    await db.query("UPDATE arena_settings SET config=jsonb_set(config,'{dailyLimit}','100')");
    for(const model of ['wizard-evoker','cleric-life','paladin-devotion','ranger-hunter','bard-lore','sorcerer-draconic','warlock-fiend','druid-shaper']){
      await db.query('UPDATE arena_npcs SET active=FALSE');
      const f=v2Character(model,20);
      await db.query('UPDATE player_characters SET name=$2,level=20,arena_source=$3 WHERE id=$1',[character.id,f.character.name,JSON.stringify(f.character.arena_source)]);
      const approved=await req(gm,'POST','/arena/admin/approve',{characterId:character.id,selection:f.selection});expect(approved.statusCode,`${model}: ${approved.body}`).toBe(200);
      await arena.saveNpc({...buildNpcTemplate('fighter-greatweapon',20),active:true,modes:['free']},gm.id);
      const enrolled=await enter();expect(enrolled.statusCode,`${model}: ${enrolled.body}`).toBe(202);
      expect(await worker.processNextMatch()).toBe(true);const report=await arena.matchReport(enrolled.json().id,player);
      expect(report.status,`${model}: ${report.error}`).toBe('completed');expect(report.snapshots[0].profile.class).toBe(f.profile.class);
      expect(report.snapshots[0].image.kind).toBe('media');expect(report.level).toBe(20);
      expect(simulate({snapshots:report.snapshots,seed:report.seed,maxRounds:report.settings.maxRounds,engineVersion:report.engine_version}).events).toEqual(report.events);
      const ranked=await getRanking({level:20,userId:player.id}),row=ranked.personal.find(r=>r.character_id===character.id);
      expect(ranked.supported).toBe(true);expect(row.image.kind).toBe('media');expect(row.user_id).toBeUndefined();
      expect((await req(stranger,'GET',`/arena/media/${row.image.id}`)).statusCode).toBe(200);
      expect(report.rewards.every(r=>r.character_id===character.id)).toBe(true);
    }
    const ranked=await getRanking({level:20,userId:player.id});const row=ranked.personal.find(r=>r.character_id===character.id);expect(row.wins+row.losses+row.draws).toBe(8);
    expect((await getRanking({level:19,userId:player.id})).personal.some(r=>r.character_id===character.id)).toBe(false);
  },30000);
});
