const {chromium}=require('playwright');const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'../../foundry-module/nimrod-session/scripts'),base='http://127.0.0.1:53190';
const out=path.resolve(__dirname,'../node_modules/.cache/session-replay');fs.mkdirSync(out,{recursive:true});
const id='00000000-0000-4000-8000-000000000001';
const session={id,title:'QA — Demonstração fictícia',number:2,startedAt:'2027-01-01T21:00:00Z'};
const events=[{id:'a1',kind:'audit',type:'SCENE_SNAPSHOT',sceneId:'s',sceneName:'Tabuleiro QA',background:'/test-map.png',dimensions:{x:0,y:0,width:800,height:600},tiles:[{id:'tile',texture:'/test-tile.png',x:350,y:200,width:100,height:100}],occurredAt:'2027-01-01T21:00:01Z',tokens:[
{id:'t1',actorName:'Guerreiro QA',position:{x:100,y:100},hidden:false,width:75,height:75,texture:'/test-token.png'},{id:'t2',actorName:'Aliado QA',position:{x:300,y:250},hidden:false,width:75,height:75,texture:'/test-token2.png'}]},
{id:'a2',kind:'audit',type:'TOKEN_MOVED',sceneId:'s',tokenId:'t1',actorName:'Guerreiro QA',from:{x:100,y:100},to:{x:250,y:150},occurredAt:'2027-01-01T21:00:04Z'},
{id:'a3',kind:'audit',type:'DICE_ROLLED',actorName:'Guerreiro QA',rolls:[{formula:'1d20+3',total:16}],occurredAt:'2027-01-01T21:00:08Z'}];
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 const page=await browser.newPage({viewport:{width:1200,height:850}});page.setDefaultTimeout(15000);
 let requests=[],errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
  if(u.pathname.startsWith('/test-')&&u.pathname.endsWith('.png')){
   const map=u.pathname.includes('map'),tile=u.pathname.includes('tile');
   const body=map?'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#56654b"/><path d="M 0 100 H 800 V 500 H 0 Z" fill="#887a61"/><path d="M 0 100 H 800 M 0 500 H 800" stroke="#403d36" stroke-width="20"/><g stroke="#645949" stroke-width="2" opacity=".5">'+Array.from({length:8},(_,i)=>'<path d="M '+i*100+' 100 V500"/>').join('')+'</g><path d="M 0 200 H800 M0 300 H800 M0 400 H800" stroke="#645949" stroke-width="2"/><rect x="650" y="220" width="100" height="180" rx="5" fill="#45483a" stroke="#a69c7a" stroke-width="8"/></svg>':tile?'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect x="12" y="12" width="76" height="76" fill="#654a30" stroke="#d4b788" stroke-width="5"/><path d="M12 50H88 M50 12V88" stroke="#b99a70" stroke-width="3"/></svg>':'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="46" fill="'+(u.pathname.includes('2')?'#36787a':'#af523d')+'" stroke="#f5e4c6" stroke-width="5"/><path d="M50 15L72 30V63L50 87L28 63V30Z" fill="#d5d4c9"/><path d="M50 23V71M35 45H65" stroke="#47433d" stroke-width="6"/></svg>';
   return r.fulfill({contentType:'image/svg+xml',body});
  }
  if(u.pathname==='/game')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><title>Foundry QA sintético</title><body style="background:#313b2c;color:#eee;font:16px system-ui"><h1>Foundry · Ambiente fictício de testes</h1><button id="open">Replay Nimrod</button><main id="world">Mundo real não é alterado</main></body>'});
  if(/^\/[A-Za-z]+\.js$/.test(u.pathname))return r.fulfill({path:path.join(root,u.pathname),contentType:'text/javascript'});
  if(/^\/modules\/nimrod-session\/scripts\/[A-Za-z]+\.js$/.test(u.pathname))return r.fulfill({path:path.join(root,path.basename(u.pathname)),contentType:'text/javascript'});
  if(u.pathname==='/bridge/mission/nimrod/missions')return r.fulfill({json:[]});
  if(u.pathname==='/bridge/mission/nimrod/missions/replays'){requests.push(r.request().method());assert.equal(r.request().headers().authorization,'Bearer synthetic');return r.fulfill({json:[session]});}
  if(u.pathname.endsWith('/replay')){requests.push(r.request().method());return r.fulfill({json:{session,access:'narrator',events,next:null}});}
  return r.abort();
 });
 await page.goto(base+'/game');await page.evaluate(async()=>{
  const hooks={};window.Hooks={on:(name,fn)=>hooks[name]=fn};window.game={world:{id:'world'},user:{id:'gm',isGM:true},settings:{get:(m,k)=>k==='bridgeUrl'?location.origin+'/bridge':k==='missionIdentity'?{token:'synthetic',worldId:'world',foundryUserId:'gm'}:null}};
  const {registerFoundryReplay}=await import('/FoundryReplay.js');registerFoundryReplay();const controls={};hooks.getSceneControlButtons(controls);document.getElementById('open').onclick=controls['nimrod-replay'].tools.replay.onClick;
 });
 await page.getByRole('button',{name:'Replay Nimrod',exact:true}).click();
 const dlg=page.getByRole('dialog',{name:'Replay Nimrod'});await dlg.getByRole('option',{name:/QA — Demonstração fictícia/}).waitFor({state:'attached'});
 await dlg.getByRole('button',{name:'Abrir replay'}).click();await dlg.getByRole('heading',{name:'Posições iniciais'}).waitFor();
 await dlg.getByRole('button',{name:'Próximo'}).click();await dlg.getByRole('heading',{name:'Token se moveu'}).waitFor();
 await dlg.screenshot({path:path.join(out,'foundry-replay-movimento.png')});
 await dlg.getByRole('button',{name:'Próximo'}).click();await dlg.getByText('1d20+3 = 16',{exact:true}).waitFor();
 await dlg.screenshot({path:path.join(out,'foundry-replay-dado.png')});
 await dlg.getByRole('button',{name:'Fechar'}).click();assert.equal(await page.locator('#world').innerText(),'Mundo real não é alterado');
 assert.deepEqual(requests,['GET','GET']);assert.deepEqual(errors,[]);
 // Verify the real mission-panel launcher works even when the scene-control hook did not execute.
 await page.reload();
 await page.evaluate(()=>{
  const hooks={}; window.Hooks={once:(n,f)=>hooks[n]=f,on:(n,f)=>hooks[n]=f,callAll:(n,...a)=>hooks[n]?.(...a)};
  window.ui={notifications:{error:m=>{throw Error(m)},warn(){}}};
  window.game={world:{id:'world'},user:{id:'gm',isGM:true},settings:{register(){},get:(_m,k)=>k==='bridgeUrl'?location.origin+'/bridge':k==='missionIdentity'?{token:'synthetic',worldId:'world',foundryUserId:'gm'}:null}};
 });
 await page.addScriptTag({path:path.resolve(root,'../../mission-panel.js')});
 await page.evaluate(()=>{Hooks.callAll('init');Hooks.callAll('ready')});
 await page.locator('#nimrod-launchers').getByRole('button',{name:'Replay Nimrod',exact:true}).click();
 const direct=page.getByRole('dialog',{name:'Replay Nimrod'});
 await direct.getByRole('option').first().waitFor({state:'attached'});
 await direct.getByRole('button',{name:'Abrir replay'}).click();
 await direct.getByRole('heading',{name:'Posições iniciais'}).waitFor();
 // Real autoplay: verify persistent DOM, interpolated movement, frozen pause, resumed endpoint and read-only requests.
 const board=direct.locator('[data-replay-board]'),token=board.locator('[data-token-id="t1"]');
 const firstNode=await token.elementHandle();const background=await board.locator('image[href$="/test-map.png"]').elementHandle();
 assert.ok(firstNode&&background);assert.equal(await token.getAttribute('transform'),'translate(100 100)');
 await direct.getByRole('button',{name:'Reproduzir'}).click();
 await direct.getByRole('heading',{name:'Token se moveu'}).waitFor();
 await page.waitForTimeout(250);
 const readX=()=>token.evaluate(e=>e.transform.animVal.getItem(0).matrix.e);
 const mid=await readX();assert.ok(mid>100&&mid<250,'token moved between recorded positions: '+mid);
 await direct.getByRole('button',{name:'Pausar'}).click();
 const paused=await readX();await page.waitForTimeout(220);assert.ok(Math.abs(await readX()-paused)<1,'position frozen on pause');
 assert.equal(await token.evaluate((e,old)=>e===old,firstNode),true);
 assert.equal(await board.locator('image[href$="/test-map.png"]').evaluate((e,old)=>e===old,background),true);
 await direct.getByRole('button',{name:'Reproduzir'}).click();
 await direct.getByText('1d20+3 = 16',{exact:true}).waitFor({timeout:8000});
 assert.equal(Math.round(await readX()),250);await board.locator('[data-replay-action]').waitFor();
 await direct.screenshot({path:path.join(out,'foundry-spectator-action.png')});
 await direct.getByRole('button',{name:'Anterior'}).click();await direct.getByRole('button',{name:'Anterior'}).click();
 assert.equal(await token.getAttribute('transform'),'translate(100 100)');
 await direct.screenshot({path:path.join(out,'foundry-spectator-scene.png')});
 await direct.getByRole('button',{name:'Fechar'}).click();
 assert.deepEqual(requests,['GET','GET','GET','GET']);assert.deepEqual(errors,[]);
 console.log('Foundry replay native controls and visible launcher OK (read-only, synthetic browser)');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});