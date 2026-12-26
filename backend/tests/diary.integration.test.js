import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { diaryFixture } from '../verification/diary-fixture.mjs';
import { strong, weak } from './arenaFixtures.js';
import { simulate } from '../src/services/arena/engine.js';

describe.runIf(Boolean(process.env.MISSION_TEST_DATABASE_URL))('Adventurer diary with real PostgreSQL and HTTP routes', () => {
  let s;
  beforeAll(async () => { s=await diaryFixture(); },45000);
  afterAll(async () => { await s?.close(); });
  const request = (who,url,payload) => s.app.inject({
    method:payload ? 'POST' : 'GET', url:'/api'+url, headers:{'x-test-user':who}, payload,
  });
  const read = async (who,hero) => {
    const res = await request(who,'/characters/'+hero.id+'/diary');
    expect(res.statusCode,res.body).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    return res.json();
  };
  const edit = (who,id,action,revision,text) => request(who,'/sessions/'+id+'/chronicle',{action,revision,text});

  it('keeps separate sheets across roster changes and counts adventures once despite reconnects', async () => {
    const a = await read('player',s.a), b = await read('player',s.b);
    expect(a.sessions.map(x=>x.id)).toEqual([s.first,s.second]);
    expect(a.sessions.map(x=>x.levelAtStart)).toEqual([4,5]);
    expect(a.character.level).toBe(5);
    expect(a.sessions.every(x=>!x.finishedAt)).toBe(true);
    expect(a.sessions[0].companions).toEqual([s.companion.name]);
    expect(JSON.stringify(a)).not.toContain('SEGREDO');
    expect(b.sessions.map(x=>x.id)).toEqual([s.third]);
    expect(b.sessions[0].finishedAt).toBeTruthy();
    expect((await read('visitor',s.absent)).sessions).toEqual([]);
    expect((await read('player',s.empty)).sessions).toEqual([]);
    const profile = (await request('player','/players/'+s.accounts.player.id+'/profile')).json();
    expect(Object.fromEntries(profile.characters.map(c=>[c.id,c.missionCount]))).toEqual({
      [s.a.id]:1,[s.b.id]:1,[s.empty.id]:0,
    });
    const persona = await request('player','/characters/'+s.a.id+'/diary?characterId='+s.b.id+'&persona='+s.b.id);
    expect(persona.json()).toEqual(a);
  });

  it('rejects direct access by unrelated people, including the player who created the mission',async () => {
    const gmProfile = '/players/'+s.accounts.gm.id+'/profile';
    expect((await request('player',gmProfile)).json().narratedCharacters).toBeUndefined();
    expect((await request('gm',gmProfile)).json().narratedCharacters.map(c=>c.id).sort()).toEqual(
      [s.a.id,s.b.id,s.companion.id].sort());
    expect((await request('other','/players/'+s.accounts.other.id+'/profile')).json().narratedCharacters).toEqual([]);
    for (const user of ['ally','visitor','other']) {
      expect((await request(user,'/characters/'+s.a.id+'/diary')).statusCode).toBe(404);
    }
    expect((await request('unknown','/characters/'+s.a.id+'/diary')).statusCode).toBe(401);
    expect((await request('player','/characters/bad/diary')).statusCode).toBe(400);
    for (const user of ['player','visitor','other']) {
      for (const action of ['draft','publish','withdraw']) {
        expect((await edit(user,s.first,action,0,'Texto')).statusCode).toBe(403);
      }
    }
  });

  it('protects drafts, validates length, serializes edits and withdraws for the whole audience',async () => {
    const id=s.first, text='Crônica reservada';
    for (const value of [' ', 'x'.repeat(1201), {}]) expect((await edit('gm',id,'draft',0,value)).statusCode).toBe(400);
    expect((await edit('gm',id,'publish',0)).statusCode).toBe(409);
    const race=await Promise.all(['gm','principal'].map(u=>edit(u,id,'draft',0,text)));
    expect(race.map(r=>r.statusCode).sort()).toEqual([200,409]);
    expect((await read('principal',s.a)).sessions[0].chronicle.text).toBe(text);
    expect((await read('gm',s.a)).sessions[0].chronicle.publishedAt).toBeNull();
    expect(JSON.stringify(await read('player',s.a))).not.toContain(text);
    expect((await request('player','/sessions/'+id+'/chronicle')).statusCode).toBe(404);
    expect((await edit('gm',id,'publish',1)).statusCode).toBe(200);
    expect((await edit('gm',id,'draft',2,'outro')).statusCode).toBe(409);
    for (const [user,hero] of [['player',s.a],['ally',s.companion]]) {
      const entry=(await read(user,hero)).sessions[0];
      expect(entry.chronicle.text).toBe(text);
      expect(entry.chronicle.revision).toBeUndefined();
      expect(entry.canWrite).toBe(false);
    }
    expect(JSON.stringify(await read('player',s.b))).not.toContain(text);
    expect(JSON.stringify(await read('visitor',s.absent))).not.toContain(text);
    expect((await edit('gm',id,'withdraw',2)).statusCode).toBe(200);
    expect((await read('ally',s.companion)).sessions[0].chronicle).toBeNull();
    expect((await read('player',s.a)).sessions[0].chronicle).toBeNull();
    expect((await read('gm',s.a)).sessions[0].chronicle.text).toBe(text);
  });

  it('re-evaluates corrections, old attendance without level, missing and conflicting links',async () => {
    const {player,gm}=s.accounts;
    await s.attendance.confirmAttendance(s.second,gm,player.id,false,'Correção de teste');
    expect((await read('player',s.a)).sessions).toHaveLength(1);
    await s.attendance.confirmAttendance(s.second,gm,player.id,true,'Confirmação de teste');
    expect((await read('player',s.a)).sessions).toHaveLength(2);
    const setChar = value=>s.db.query('UPDATE session_attendance SET character_id=$1 WHERE session_id=$2 AND user_id=$3',[value,s.second,player.id]);
    for(const value of [s.b.id,null]) {
      await setChar(value);
      expect((await read('player',s.a)).sessions).toHaveLength(1);
      expect((await read('player',s.b)).sessions).toHaveLength(1);
    }
    await setChar(s.a.id);
    await s.db.query('DELETE FROM session_character_roster WHERE session_id=$1',[s.second]);
    expect((await read('player',s.a)).sessions[1].levelAtStart).toBeNull();
    await s.db.query('UPDATE player_characters SET user_id=$1 WHERE id=$2',[s.accounts.visitor.id,s.a.id]);
    expect((await read('visitor',s.a)).sessions).toEqual([]);
    expect((await request('player','/characters/'+s.a.id+'/diary')).statusCode).toBe(404);
    await s.db.query('UPDATE player_characters SET user_id=$1 WHERE id=$2',[player.id,s.a.id]);
  });

  it('limits historical accounts to verified sheets and keeps undated stories out of live sessions', async () => {
    const {player,visitor}=s.accounts, id=randomUUID();
    const {query}=s.db;
    const before=await read('player',s.b);
    await query(`INSERT INTO diary_archive(id,reference,title,body,credit,recorded_by)
      VALUES($1,'Missão 17','O farol','Luz no cais','Arquivo',$2)`,[id,s.accounts.other.id]);
    await query(`INSERT INTO diary_archive_members(archive_id,name,character_id,user_id)
      VALUES($1,'Mirra',$2,$3),($1,'Viajante',NULL,NULL),($1,'Bram',$4,NULL)`,[id,s.empty.id,player.id,s.b.id]);
    expect((await read('player',s.empty)).sessions).toEqual([]);
    await query('UPDATE diary_archive SET published_at=now() WHERE id=$1',[id]);
    const story=await read('player',s.empty);
    expect(story.sessions).toMatchObject([{id,adventure:'Missão 17',title:'O farol',startedAt:null,
      finishedAt:null,levelAtStart:null,companions:['Bram','Viajante'],canWrite:false,
      chronicle:{text:'Luz no cais',author:'Arquivo'}}]);
    expect(await read('player',s.b)).toEqual(before);
    const profile=(await request('player','/players/'+player.id+'/profile')).json();
    expect(profile.characters.find(c=>c.id===s.empty.id).missionCount).toBe(1);
    expect(await read('principal',s.empty)).toEqual(story);
    expect(await read('other',s.empty)).toEqual(story);
    const manager=(await request('other','/players/'+s.accounts.other.id+'/profile')).json();
    expect(manager.narratedCharacters.map(c=>c.id)).toEqual([s.empty.id]);
    for (const who of ['gm','visitor','ally'])
      expect((await request(who,'/characters/'+s.empty.id+'/diary')).statusCode).toBe(404);
    expect((await edit('principal',id,'withdraw',1)).statusCode).toBe(403);
    await query('UPDATE player_characters SET user_id=$1 WHERE id=$2',[visitor.id,s.empty.id]);
    expect((await read('visitor',s.empty)).sessions).toEqual([]);
    expect((await request('player','/characters/'+s.empty.id+'/diary')).statusCode).toBe(404);
    await query('UPDATE player_characters SET user_id=$1 WHERE id=$2',[player.id,s.empty.id]);
    await query('UPDATE diary_archive SET published_at=NULL WHERE id=$1',[id]);
    expect((await read('player',s.empty)).sessions).toEqual([]);
  });

  it('delivers provisional history only once, through the GM transfer action',async () => {
    const {player,visitor,ally}=s.accounts, id=randomUUID();
    const {query}=s.db;
    await query(`INSERT INTO diary_archive(id,reference,title,body,credit,published_at)
      VALUES($1,'Sessão 7','O cais','O barco partiu.','Arquivo',now())`,[id]);
    await query(`INSERT INTO diary_archive_members(archive_id,name,character_id,user_id,in_custody)
      VALUES($1,'Mirra',$2,$3,TRUE)`,[id,s.empty.id,player.id]);
    const transfer=(who,to)=>s.app.inject({method:'PATCH',
      url:'/api/players/'+to.id+'/characters/'+s.empty.id+'/link',headers:{'x-test-user':who},payload:{}});
    const original=(await read('player',s.empty)).sessions;
    expect(original).toHaveLength(1);
    expect((await transfer('visitor',visitor)).statusCode).toBe(403);
    expect((await transfer('gm',player)).statusCode).toBe(200);
    expect((await transfer('gm',visitor)).statusCode).toBe(200);
    expect((await read('visitor',s.empty)).sessions).toEqual(original);
    expect((await request('player','/characters/'+s.empty.id+'/diary')).statusCode).toBe(404);
    expect((await transfer('gm',ally)).statusCode).toBe(200);
    expect((await read('ally',s.empty)).sessions).toEqual([]);
    expect((await transfer('gm',visitor)).statusCode).toBe(200);
    expect((await read('visitor',s.empty)).sessions).toEqual(original);
    await query('UPDATE diary_archive SET published_at=NULL WHERE id=$1',[id]);
    expect((await transfer('gm',player)).statusCode).toBe(200);
  });

  it('an actual Arena knockout changes neither the campaign diary nor cemetery and keeps replay events intact',async () => {
    const { finishMatch, getSettings }=await import('../src/services/arena/arenaService.js');
    const {player,ally}=s.accounts;
    const state=async()=>({
      diary:await read('player',s.a),
      cemetery:(await s.db.query('SELECT id,dead,retired FROM player_characters ORDER BY id')).rows,
      legacy:(await s.db.query('SELECT id FROM characters ORDER BY id')).rows,
    });
    const before=await state(),id=randomUUID(), lease=randomUUID(), seed='ae'.repeat(32);
    const snapshots=[{profile:strong(),characterId:s.companion.id,strategy:'aggressive'},{profile:weak(),characterId:s.a.id,strategy:'aggressive'}];
    const result=simulate({snapshots,seed});
    expect(result.remainingHp[1]).toBe(0);
    expect(result.winner).toBe(0);
    await s.db.query(`INSERT INTO arena_matches(id,requester_id,request_key,request_data,season_id,level,ranked,engine_version,rules_version,seed,snapshots,settings,status,lease)
      VALUES($1,$2,$3,'{"mode":"official","automatedTest":true}','mvp',1,false,$4,$5,$6,$7,$8,'running',$9)`,
      [id,ally.id,randomUUID(),result.engineVersion,result.rulesVersion,seed,JSON.stringify(snapshots),JSON.stringify(await getSettings()),lease]);
    await s.db.query(`INSERT INTO arena_participants(match_id,slot,character_id,owner_id,ranked,entry_gold)
      VALUES($1,0,$2,$3,false,0),($1,1,$4,$5,false,0)`,[id,s.companion.id,ally.id,s.a.id,player.id]);
    await finishMatch(id,lease,result);
    expect(await state()).toEqual(before);
    expect((await edit('gm',s.second,'draft',0,'Teste de isolamento')).statusCode).toBe(200);
    const events=(await s.db.query('SELECT event FROM arena_match_events WHERE match_id=$1 ORDER BY sequence',[id])).rows;
    expect(events.map(r=>r.event)).toEqual(JSON.parse(JSON.stringify(result.events)));
  },15000);
});
