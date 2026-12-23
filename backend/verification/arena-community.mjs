
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { startArenaTestServer } from './arena-server.mjs';
const require=createRequire(new URL('../../frontend/package.json',import.meta.url));
const {chromium}=require('playwright');
const s=await startArenaTestServer();
const db=await import('../src/db/index.js');
let browser;
try{
  const api=async(path,opt={})=>{
    const response=await fetch(s.base+'/api'+path,{...opt,headers:{'content-type':'application/json',...(opt.headers||{})}});
    const value=await response.json();
    return {status:response.status,value};
  };

  const rivalOwner=(await db.query("SELECT user_id FROM player_characters WHERE user_id<>$1 LIMIT 1",[s.player.id])).rows[0].user_id;
  const rivalIdSeed=randomUUID();
  await db.query(`INSERT INTO player_characters(id,user_id,name,level,arena_source,foundry_actor_id,foundry_world_id)
    SELECT $1,$2,'Guerreiro de Maegor (QA)',level,arena_source,$3,foundry_world_id FROM player_characters WHERE id=$4`,[rivalIdSeed,rivalOwner,rivalIdSeed.slice(0,16),s.regulationCharacter.id]);
  const seedPvp=async({mode='free-regulation',winner=0,extra={}}={})=>{
    const rivalId=(await db.query("SELECT c.id,c.user_id,c.name FROM player_characters c WHERE c.id=$1",[rivalIdSeed])).rows[0];
    const id=randomUUID(), format=mode==='free-regulation'?'NIMROD-ARENA-1':'SRD-5.1-2014';
    await db.query(`INSERT INTO arena_matches(id,requester_id,request_key,request_data,season_id,level,ranked,engine_version,rules_version,seed,snapshots,settings,status,result,finished_at)
      VALUES($1,$2,$3,$4,'mvp',1,false,'arena-3.0.0',$5,'qa-pvp',$6,'{}','completed',$7,now())`,[id,rivalId.user_id,randomUUID(),JSON.stringify({mode,...extra}),format,
      JSON.stringify([{profile:{name:rivalId.name,level:12}},{profile:{name:s.regulationCharacter.name,level:12}}]),JSON.stringify({winner})]);
    await db.query(`INSERT INTO arena_participants(match_id,slot,character_id,owner_id,ranked,entry_gold,active) VALUES($1,0,$2,$3,false,0,false),($1,1,$4,$5,false,0,false)`,[id,rivalId.id,rivalId.user_id,s.regulationCharacter.id,s.player.id]);
    return {id,rivalId};
  };
  const loss=await seedPvp(),win=await seedPvp({mode:'official',winner:1}),tourney=await seedPvp({mode:'tournament',extra:{tournamentId:randomUUID()}});
  const fake=(await seedPvp({extra:{automatedTest:true}})).id;
  const thirdParty=(await db.query(`SELECT c.id,c.user_id,c.name FROM player_characters c WHERE c.user_id<>$1 AND c.user_id<>$2 AND c.level=1 ORDER BY c.name LIMIT 1`,[s.player.id,loss.rivalId.user_id])).rows[0];
  const outsiderId=randomUUID();
  await db.query(`INSERT INTO arena_matches(id,requester_id,request_key,request_data,season_id,level,ranked,engine_version,rules_version,seed,snapshots,settings,status,result,finished_at)
   VALUES($1,$2,$3,'{"mode":"free-regulation"}','mvp',1,false,'arena-3.0.0','NIMROD-ARENA-1','qa-pvp',$4,'{}','completed','{"winner":0}',now())`,[outsiderId,thirdParty.user_id,randomUUID(),JSON.stringify([{profile:{name:thirdParty.name,level:1}},{profile:{name:loss.rivalId.name,level:1}}])]);
  await db.query(`INSERT INTO arena_participants(match_id,slot,character_id,owner_id,ranked,entry_gold,active) VALUES($1,0,$2,$3,false,0,false),($1,1,$4,$5,false,0,false)`,[outsiderId,thirdParty.id,thirdParty.user_id,loss.rivalId.id,loss.rivalId.user_id]);
  const alerts=(await api('/arena/community/alerts')).value;
  assert.equal(alerts.length,3,JSON.stringify(alerts));
  assert(alerts.some(x=>x.id===loss.id&&x.outcome==='loss'&&x.canRematch));
  assert(alerts.some(x=>x.id===tourney.id&&x.outcome==='loss'&&!x.canRematch));
  assert(alerts.some(x=>x.id===win.id&&x.outcome==='win'&&!x.canRematch));
  assert.equal((await api('/arena/community/rematch/'+loss.id)).status,200);
  assert.equal((await api('/arena/community/rematch/'+tourney.id)).status,404);
  assert.equal((await api('/arena/community/rematch/'+outsiderId)).status,404);
  assert.equal((await api('/arena/community/history?level=20&opponentType=pvp')).value.rows.length,0);

  const publicHistory=await api('/arena/community/history?opponentType=pvp');
  const npcHistory=(await api('/arena/community/history?opponentType=npc')).value;
  assert(npcHistory.rows.length&&npcHistory.rows.every(row=>row.has_npc));
  assert.equal(publicHistory.status,200,JSON.stringify(publicHistory.value));
  const own=publicHistory.value.rows.find(x=>x.own_slot!=null), outsider=publicHistory.value.rows.find(x=>x.own_slot==null);
  assert(own&&outsider,'Expected both own and other players results');
  assert(!('snapshots' in outsider)&&!('settings' in outsider)&&!('result' in outsider)&&!('seed' in outsider));
  assert.equal((await api('/arena/matches/'+outsider.id)).status,404);
  assert((await api('/arena/community/history?scope=mine')).value.rows.every(x=>x.own_slot!=null));
  assert((await api('/arena/community/history?scope=all&q='+encodeURIComponent(outsider.first))).value.rows.some(x=>x.id===outsider.id));
  assert(!publicHistory.value.rows.some(x=>x.id===fake));
  assert.equal((await api('/arena/community/alerts/'+win.id+'/dismiss',{method:'POST',body:'{}'})).status,200);
  assert(!(await api('/arena/community/alerts')).value.some(x=>x.id===win.id));
  const me=(await api('/arena')).value.characters.find(x=>x.id===s.regulationCharacter.id);
  const rematchBlocked=await api('/arena/regulation/free/matches',{method:'POST',body:JSON.stringify({characterId:me.id,strategy:'balanced',requestKey:randomUUID(),quoteHash:me.regulation.free.quoteHash,acceptPackage:true,rematchMatchId:loss.id})});
  assert.equal(rematchBlocked.status,409,JSON.stringify(rematchBlocked.value));
  assert.match(rematchBlocked.value.error,/adversário não está disponível/i);
  const badge=await api('/arena/community/profile/'+s.player.id);
  assert.equal(badge.status,200,JSON.stringify(badge.value));assert(badge.value.badges.length);
  assert.equal((await api('/arena/community/showcase',{method:'PATCH',body:JSON.stringify({ids:['unowned']})})).status,400);
  assert.equal((await api('/arena/tournaments',{method:'POST',body:JSON.stringify({name:'No',size:4,level:2,format:'single'})})).status,403);
  assert.equal((await api('/arena/community/showcase',{method:'PATCH',body:JSON.stringify({ids:[]})})).status,200);
  assert.deepEqual((await api('/arena/community/profile/'+s.player.id)).value.featured,[]);
  browser=await chromium.launch({headless:true,channel:'msedge'});
  const context=await browser.newContext({viewport:{width:1366,height:950},reducedMotion:'reduce'});
  await context.addInitScript(()=>{localStorage.setItem('lgpd_seen','true');});
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/players/*/profile',async route=>{
    const id=route.request().url().split('/').at(-2),target=id===s.gm.id?s.gm:s.player;
    return route.fulfill({json:{user:{id:target.id,displayName:target.name,role:target.role},characters:[],stats:{totalMissions:0,activeMissions:0}}});
  });
  const ready=async p=>{await page.goto(s.base+p);const skip=page.getByRole('button',{name:/Pular/});if(await skip.isVisible())await skip.click();};
  await ready('/?experience=classic');
  await page.getByRole('heading',{name:'Resultados da Arena'}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Preparar revanche'}).count(),1);
  assert.equal(await page.getByRole('link',{name:'Ver torneios',exact:true}).count(),2);
  await page.getByRole('link',{name:'Preparar revanche'}).click();
  await page.getByText('Revanche contra '+loss.rivalId.name,{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Confirmar revanche gratuita'}).isEnabled(),false);
  await ready('/arena?view=lutas');
  await page.getByRole('heading',{name:'Registro de lutas',exact:true}).waitFor();
  await page.getByRole('button',{name:new RegExp(outsider.first)}).first().click();
  await page.getByRole('article',{name:'Resumo da luta'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Ver relatório completo'}).count(),0);
  await page.getByRole('button',{name:'Meus duelos'}).click();
  await page.getByRole('button',{name:'Ver relatório completo'}).waitFor();
  await ready('/arena?view=lutas&scope=mine&report='+s.highMatchId);
  await page.getByRole('dialog',{name:'Relatório de combate'}).waitFor();
  await ready('/arena?view=torneios');

  await page.getByRole('button',{name:/Inscrições abertas/}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Criar torneio',exact:true}).count(),0);
  await ready('/profile');
  await page.getByRole('heading',{name:'Vitrine de insígnias'}).waitFor();
  const pin=page.getByRole('button',{name:'Destacar no perfil'}).first();
  await pin.click();await page.getByRole('button',{name:'Remover destaque'}).waitFor();
  const persisted=(await api('/arena/community/profile/'+s.player.id)).value;
  assert.equal(persisted.featured.length,1);
  await ready('/profile/'+s.gm.id);
  await page.getByText('Nenhuma insígnia conquistada ainda.').waitFor();
  assert.equal(await page.getByRole('button',{name:'Destacar no perfil'}).count(),0);
  await context.addCookies([{name:'arena_ui',value:'gm',url:s.base}]);
  await ready('/arena?view=torneios');
  await page.getByRole('button',{name:'Criar torneio',exact:true}).click();
  const create=page.locator('dialog[open]');
  await create.getByLabel('Nome do Torneio').fill('Copa SQL descartável');
  await create.getByRole('button',{name:'Próximo'}).click();
  await create.getByRole('button',{name:'Próximo'}).click();
  await create.getByLabel('Insígnia exclusiva do campeão').fill('Coroa descartável');
  await create.getByRole('button',{name:'Próximo'}).click();
  await create.getByText('Insígnia: Coroa descartável').waitFor();
  await create.getByRole('button',{name:'Abrir Torneio'}).click();
  await page.getByText('Insígnia anunciada, ainda não conquistada').waitFor();
  await page.getByRole('heading',{name:'Copa SQL descartável',exact:true}).waitFor();
  const tournament=(await api('/arena/tournaments',{headers:{cookie:'arena_ui=gm'}})).value.find(t=>t.name==='Copa SQL descartável');
  assert(tournament);
  // Seed a finished championship only inside the disposable fixture to exercise badge projection.
  const entryId=randomUUID();
  await db.query("INSERT INTO arena_tournament_entries(id,tournament_id,character_id,owner_id,profile,source_hash,strategy,consent_hash) VALUES($1,$2,$3,$4,$5,'synthetic','balanced','synthetic')",[entryId,tournament.id,s.character.id,s.player.id,JSON.stringify({name:s.regulationCharacter.name,level:12})]);
  await db.query("UPDATE arena_tournaments SET status='running' WHERE id=$1",[tournament.id]);
  await db.query("UPDATE arena_tournaments SET status='completed',champion_id=$2,updated_at=now() WHERE id=$1",[tournament.id,entryId]);
  const champion=(await api('/arena/community/profile/'+s.player.id)).value;
  assert(champion.badges.some(b=>b.tournamentId===tournament.id&&b.name==='Coroa descartável'));
  await ready('/arena?view=torneios&phase=closed&tournament='+tournament.id);
  await page.getByText('Insígnia conquistada: Coroa descartável').waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth, null, {timeout:4000});
  await page.getByRole('link',{name:'Ver insígnias do campeão'}).click();
  await page.getByText('Coroa descartável',{exact:true}).first().waitFor();
  assert.equal(await page.getByRole('button',{name:'Destacar no perfil'}).count(),0);
  const {setFreeRegulationConsent,freeRegulationQuote}=await import('../src/services/arena/freeRegulationService.js');
  const {regulationProfileFromCharacter}=await import('../src/services/arena/regulation/profile.js');
  const {getSettings}=await import('../src/services/arena/arenaService.js');
  const rival=(await db.query('SELECT * FROM player_characters WHERE id=$1',[rivalIdSeed])).rows[0];
  const quote=freeRegulationQuote(regulationProfileFromCharacter(rival),await getSettings());
  await setFreeRegulationConsent(rival.user_id,{characterId:rival.id,strategy:'balanced',active:true,quoteHash:quote,acceptPackage:true});
  const confirmed=await api('/arena/regulation/free/matches',{method:'POST',body:JSON.stringify({characterId:me.id,strategy:'defensive',requestKey:randomUUID(),quoteHash:me.regulation.free.quoteHash,acceptPackage:true,rematchMatchId:loss.id})});
  assert.equal(confirmed.status,202,JSON.stringify(confirmed.value));
  const players=(await db.query('SELECT character_id,npc_id FROM arena_participants WHERE match_id=$1 ORDER BY slot',[confirmed.value.id])).rows;
  assert.deepEqual(players.map(p=>p.character_id),[me.id,rival.id]);
  assert(players.every(p=>p.npc_id===null));
  assert.deepEqual(errors,[]);
  console.log('PASS: PostgreSQL/API ownership and field projection, private duel report, player profile pins, GM wizard, closed tournament → earned badge, mobile width.');
} finally {
  await browser?.close();
  await s.close();
}
