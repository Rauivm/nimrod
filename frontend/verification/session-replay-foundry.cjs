const {chromium}=require('playwright');const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'../../foundry-module/nimrod-session/scripts'),base='http://127.0.0.1:53190';
const out=path.resolve(__dirname,'../node_modules/.cache/session-replay');fs.mkdirSync(out,{recursive:true});
const id='00000000-0000-4000-8000-000000000001';
const session={id,title:'QA — Demonstração fictícia',number:2,startedAt:'2027-01-01T21:00:00Z'};
const events=[{id:'a1',kind:'audit',type:'SCENE_SNAPSHOT',sceneId:'s',sceneName:'Tabuleiro QA',occurredAt:'2027-01-01T21:00:01Z',tokens:[
{id:'t1',actorName:'Guerreiro QA',position:{x:100,y:100},hidden:false},{id:'t2',actorName:'Aliado QA',position:{x:300,y:250},hidden:false}]},
{id:'a2',kind:'audit',type:'TOKEN_MOVED',sceneId:'s',tokenId:'t1',actorName:'Guerreiro QA',from:{x:100,y:100},to:{x:250,y:150},occurredAt:'2027-01-01T21:00:04Z'},
{id:'a3',kind:'audit',type:'DICE_ROLLED',actorName:'Guerreiro QA',rolls:[{formula:'1d20+3',total:16}],occurredAt:'2027-01-01T21:00:08Z'}];
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 const page=await browser.newPage({viewport:{width:1200,height:850}});page.setDefaultTimeout(15000);
 let requests=[],errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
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
 await direct.getByRole('button',{name:'Fechar'}).click();
 assert.deepEqual(requests,['GET','GET','GET','GET']);assert.deepEqual(errors,[]);
 console.log('Foundry replay native controls and visible launcher OK (read-only, synthetic browser)');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});