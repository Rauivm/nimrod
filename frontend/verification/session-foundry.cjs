// Run with node verification/session-foundry.cjs. Local modules, synthetic world, no external requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const out=path.resolve(__dirname,'../node_modules/.cache/session-flow');
const root=path.resolve(__dirname,'../../foundry-module');
const base='http://127.0.0.1:53188';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1100,height:760}});
 const errors=[],events=[],selects=[];
 let failure=0, bound=null,player=false,confirmed=false;
 const list=['Vale','Farol'].map((title,i)=>({title,id:title.toLowerCase(),active_session_id:'s'+(i+1),session_number:i+3,
   display_date:'2026-11-30T22:00:00Z',gm_id:'gm',narrator:true,canManage:true,status:'RUNNING',participants:[],min_players:2,max_players:6,min_level:2,max_level:8}));
 try{
  page.setDefaultTimeout(9000);
  page.on('dialog',d=>d.accept());
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{
   const url=new URL(r.request().url()), p=url.pathname;
   if(url.origin!==base)return r.abort();
   if(p==='/game')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><title>Teste local</title><body style="font-family:system-ui;background:#342c21">Foundry · Mundo fictício · Tharley</body>'});
   if(/^\/[a-zA-Z]+\.js$/.test(p))return r.fulfill({path:path.join(root,'nimrod-session/scripts',p),contentType:'text/javascript'});
   if(p==='/api/nimrod/verify')return r.fulfill({json:{sessionId:'s1',missionId:'vale',world:'test'}});
   if(p==='/bridge/mission/nimrod/missions' && player)return r.fulfill({json:[{...list[0],context_id:bound.contextId,narrator_id:'gm',narrator:false,canManage:false}]});
   if(p==='/bridge/mission/nimrod/missions')return r.fulfill({json:list.map(m=>m.id===bound?.missionId?{...m,context_id:bound.contextId,narrator_id:'gm'}:m)});
   if(p.endsWith('/select')){
    const {missionId,worldId}=r.request().postDataJSON();
    if(player)return r.fulfill({json:{...bound,narrator:false,actorId:'lira'}});
    selects.push(missionId);
    bound={worldId,missionId,sessionId:p.split('/')[5],contextId:'epoch-'+missionId,narrator:true,narratorId:'gm'};
    return r.fulfill({json:bound});
   }
   if(p.endsWith('/release')){bound=null;return r.fulfill({json:{released:true}})}
   if(p.endsWith('/session-events')||p.endsWith('/events')){
    const event=r.request().postDataJSON();
    events.push({p,...event});
    const receipt={foundryEventId:event.foundryEventId,sessionId:p.split('/')[4]};
    return r.fulfill({status:failure===202?409:failure||201,json:failure===409?{error:'Sessão encerrada'}:
     failure===408?{}:failure===503?{}:failure===202?{...receipt,duplicate:true,code:'EVENT_ALREADY_RECORDED'}:receipt});
   }
   if(p.endsWith('/attendance')){
    if(player && r.request().method()==='POST')confirmed=r.request().postDataJSON().confirmed;
    return r.fulfill({json:player?[{user_id:'mira',name:'Mira',connected:true,confirmed_at:confirmed?'confirmed':null}]:[]});
   }
   if(p.endsWith('/calendar/status'))return r.fulfill({json:{}});
   errors.push('Unexpected request '+p);
   return r.abort();
  });
  async function loadWorld(){
   await page.goto(base+'/game?t=mock');
   await page.evaluate(player=>{
    const hooks={}, values={missionIdentity:{worldId:'test',foundryUserId:'tharley',userId:'gm',token:'mock'},
     nimrodUrl:location.origin,bridgeUrl:location.origin+'/bridge',nimrodApiKey:'',activeSessionId:'wrong'};
    const on=(name,f)=>(hooks[name]??=[]).push(f);
    window.Hooks={on,once:on,callAll:(name,...args)=>Promise.all((hooks[name]||[]).slice().map(f=>f(...args)))};
    window.ui={notifications:{info(){},warn:console.warn,error:console.warn}};
    window.game={world:{id:'test'},user:{id:'tharley',name:'Tharley',isGM:true},users:[],actors:[],modules:new Map(),socket:{on(){}},
     settings:{register(m,k,opt){values[k]??=opt.default},get(m,k){return values[k]},set(m,k,v){values[k]=v}}};
    if(player){
     game.user={id:'lira-user',name:'Mira',isGM:false,character:{id:'lira',name:'Lira'}};
     values.missionIdentity={worldId:'test',foundryUserId:'lira-user',userId:'mira',token:'mock-player'};
     const handlers={};
     game.socket={on(name,f){handlers[name]=f},fire(name){handlers[name]()}};
    }
   },player);
   for(const script of ['nimrod-bridge.js','mission-panel.js'])await page.addScriptTag({path:path.join(root,script)});
   await page.evaluate(async()=>{await import('/main.js');await Hooks.callAll('init');await Hooks.callAll('ready')});
   await page.locator('dialog select').waitFor();
  }
  const status=()=>page.evaluate(()=>NimrodSession.sync.status());
  const scene=id=>page.evaluate(id=>Hooks.callAll('updateScene',{id,name:id},{active:true},{},game.user.id),id);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const active=()=>page.getByText(/Mesa confirmada/).first().waitFor();
  await loadWorld();
  assert.equal((await status()).activeSessionId,'');
  await scene('old');assert.equal(events.length,0);
  await page.screenshot({path:path.join(out,'foundry-escolha.png')});
  await click('Continuar sessão 3');await active();
  assert.equal((await status()).activeSessionId,'s1');
  await loadWorld();
  assert.equal((await status()).activeSessionId,'');
  await click('Continuar sessão 3');await active();
  failure=503;await scene('alpha');assert.equal((await status()).pending,1);
  failure=202;await page.evaluate(()=>NimrodSession.sync.retry());
  assert.equal((await status()).pending,0);assert.deepEqual(events[0],events[1]);
  failure=409;await scene('beta');
  assert.equal((await status()).pending,1);assert.equal((await status()).sentCount,1);
  await page.getByLabel('Missão Nimrod').selectOption('farol');
  await page.getByText(/Libere a mesa atual/).waitFor();
  await page.getByLabel('Missão Nimrod').selectOption('vale');
  await page.screenshot({path:path.join(out,'foundry-conflito.png')});
  failure=503;await scene('late');
  await click('Liberar mesa sem encerrar sessão');
  await page.getByRole('button',{name:'Continuar sessão 3'}).waitFor();
  await scene('gap');assert.equal(events.length,4);
  await page.setViewportSize({width:390,height:844});
  await page.getByLabel('Missão Nimrod').selectOption('farol');
  failure=0;await click('Continuar sessão 4');await active();
  await page.evaluate(()=>NimrodSession.sync.retry());
  await scene('omega');
  assert.equal(events.length,5);
  assert.equal(events[4].payload.previous_scene_id,null);
  assert.equal(events[4].p,'/bridge/mission/sessions/s2/session-events');
  assert.equal(events[4].missionId,'farol');
  assert.deepEqual(selects,['vale','vale','farol']);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(out,'foundry-celular.png')});
  assert.equal((await status()).pending,0);
  assert.equal((await status()).otherPending,2);
  assert.equal(await page.getByText(/Reenviar pendências/).count(),0);
  player=true;
  bound={worldId:'test',missionId:'vale',sessionId:'s1',contextId:'epoch-player',narratorId:'gm'};
  await loadWorld();
  assert.equal(await page.locator('dialog select option').count(),2);
  assert.equal(await page.getByText(/Liberar mesa/).count(),0);
  await click('Entrar nesta sessão');await active();
  await page.waitForFunction(()=>NimrodSession.sync.status().sentCount===1);
  await page.evaluate(()=>game.socket.fire('disconnect'));
  await page.waitForFunction(()=>NimrodSession.sync.status().sentCount===2);
  await page.evaluate(()=>game.socket.fire('reconnect'));
  await page.waitForFunction(()=>NimrodSession.sync.status().sentCount===3);
  assert.deepEqual(events.slice(-3).map(e=>e.eventType),['PLAYER_CONNECTED','PLAYER_DISCONNECTED','PLAYER_RECONNECTED']);
  assert.equal(events.slice(-3).every(e=>e.contextId===bound.contextId && e.actorId==='lira'),true);
  assert.deepEqual(errors,[]);
  await page.getByText(/presença não confirmada/).waitFor();
  await page.screenshot({path:path.join(out,'foundry-jogador.png')});
  await click('Confirmar minha presença');
  await page.getByText(/Mira: conectado; presença confirmada/).waitFor();
  assert.equal(confirmed,true);
  console.log('PASS · jogador, ficha, desconexão e reconexão');
  console.log('PASS · seleção, recarga, retry 503, duplicata confirmada, 409 recusado, liberação e troca sem cena ou pendências migradas',events.map(e=>e.p));
 }catch(e){console.error(errors,(await page.locator('body').innerText()).slice(-600));throw e}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
