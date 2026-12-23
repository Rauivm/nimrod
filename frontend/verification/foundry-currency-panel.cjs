// Exercises the real panel, identity flow and polling worker in a local fixture.
// No production account, Foundry world, character or currency is touched.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const moduleRoot=path.resolve(__dirname,'../../foundry-module/nimrod-sync');
const output=path.resolve(__dirname,'../../node_modules/.cache/foundry-currency-panel-20261029');
const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Prévia local · painel da Arena</title><style>
body{margin:0;background:repeating-linear-gradient(0deg,#263d3c80 0 1px,transparent 1px 64px),repeating-linear-gradient(90deg,#263d3c80 0 1px,transparent 1px 64px),radial-gradient(ellipse at center,#967a4f,#273632);min-height:100vh;font:15px/1.5 sans-serif;color:#fff}
main{padding:24px;max-width:760px;margin:auto;text-shadow:0 1px 3px #000}h1{font-size:24px}nav{display:flex;flex-wrap:wrap;gap:8px}button{width:100%;border:1px solid #c4b087;background:#152527;color:white;padding:8px;border-radius:5px}nav button{width:auto}.users{position:fixed;left:12px;bottom:12px;padding:12px;background:#101820c0;border:1px solid #a28d68}#test-map{position:fixed;inset:0;z-index:-1}
</style></head><body><div id="test-map"></div><main><h1>Prévia local · painel da Arena</h1><p>Dados sintéticos. Nenhuma conta ou moeda real é modificada.</p><nav aria-label="Controles da prévia">
<button id="settings">Configurações Nimrod Sync</button><button id="duplicate">Recriar painel</button><button id="user-a">Usuário A</button><button id="user-b">Usuário B</button><button id="player">Jogador sem GM</button><button id="approve">Confirmar associação de teste</button><button id="connection-error">Simular indisponibilidade</button><button id="connection-ok">Restaurar conexão</button></nav><p id="current-user" role="status"></p><p id="canvas-events">Atalhos recebidos pelo mapa: 0</p></main><div class="users">Usuários conectados · painel nativo de referência<br>Latência · FPS</div><script type="module">
const values=new Map(),menus=new Map();
window.foundry={applications:{api:{ApplicationV2:class {}}}};
window.game={world:{id:'test-world'},socket:{connected:true},actors:new Map(),settings:{
register:(module,key,config)=>values.set(module+':'+key,config.default),registerMenu:(module,key,menu)=>menus.set(module+':'+key,menu),
get:(module,key)=>values.get(module+':'+key),set:async(module,key,value)=>values.set(module+':'+key,value)}};
const {registerCurrencyIdentity,startCurrencyIdentity}=await import('/module/currencyIdentity.js');
const {startCurrencyWorker}=await import('/module/currency.js');
registerCurrencyIdentity();values.set('nimrod-sync:bridgeUrl',location.origin+'/bridge');values.set('nimrod-sync:nimrodUrl',location.origin);
let stop,controller;
const select=id=>{stop?.();game.user={id,isGM:id!=='player',active:true};game.users=[game.user];game.users.activeGM=game.user;
values.set('nimrod-sync:currencyIdentity',{token:'synthetic-token',worldId:game.world.id,foundryUserId:id});
controller=startCurrencyIdentity();stop=startCurrencyWorker({onStatus:status=>controller?.setStatus(status)});document.getElementById('current-user').textContent='Conta da prévia: '+id;};
select('gm-a');
document.getElementById('settings').onclick=()=>new (menus.get('nimrod-sync:currencyPanel').type)().render(true);
document.getElementById('duplicate').onclick=()=>startCurrencyIdentity();
for(const [key,id] of [['user-a','gm-a'],['user-b','gm-b'],['player','player']])document.getElementById(key).onclick=()=>select(id);
for(const [id,url] of [['approve','approve'],['connection-error','error'],['connection-ok','ok']])document.getElementById(id).onclick=()=>fetch('/test/'+url,{method:'POST'});
let events=0;for(const name of ['pointerdown','keydown'])document.body.addEventListener(name,event=>{if(event.target.closest('#nimrod-currency-panel'))document.getElementById('canvas-events').textContent='Atalhos recebidos pelo mapa: '+(++events);});
</script></body></html>`;

function startPreview() {
  const state={claims:0,error:false,approved:false};
  const server=http.createServer((req,res)=> {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
    if(url.pathname.startsWith('/module/')){
      const name=url.pathname.slice('/module/'.length);
      if(!['currencyIdentity.js','currencyPanel.js','currency.js'].includes(name)){res.writeHead(404);res.end();return;}
      res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(path.join(moduleRoot,name)));return;
    }
    res.setHeader('Content-Type','application/json');
    if(url.pathname==='/test/stats'){res.end(JSON.stringify(state));return;}
    if(url.pathname==='/test/approve')state.approved=true;
    else if(url.pathname==='/test/error')state.error=true;
    else if(url.pathname==='/test/ok')state.error=false;
    else if(url.pathname==='/bridge/arena/currency/claim'){
      state.claims++;
      if(state.error){res.writeHead(503);res.end(JSON.stringify({error:'Ponte de teste indisponível'}));return;}
      res.end(JSON.stringify({operation:null}));return;
    }else if(url.pathname==='/bridge/arena/identity/proofs'){
      res.end(JSON.stringify({proofId:'00000000-0000-4000-8000-000000000001',secret:'a'.repeat(64)}));return;
    }else if(url.pathname.endsWith('/redeem')){
      res.end(JSON.stringify(state.approved?{token:'synthetic-token',userId:'test-nimrod-user'}:{pending:true}));return;
    }else{res.writeHead(404);res.end('{}');return;}
    res.end('{}');
  });
  return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve({server,state,base:`http://127.0.0.1:${server.address().port}`})));
}
async function run() {
  const fixture=await startPreview();
  if(process.argv.includes('--serve')){console.log('PANEL_PREVIEW_URL '+fixture.base);return;}
  const {chromium}=require('playwright');const AxeBuilder=require('@axe-core/playwright').default;
  const browser=await chromium.launch({headless:true,channel:'msedge'});
  const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[],passed=[];
  page.on('pageerror',e=>errors.push(e.message));
  const panel=page.locator('#nimrod-currency-panel');
  const waitUntil=async(test,label)=>{const deadline=Date.now()+11000;while(Date.now()<deadline){if(await test())return;await new Promise(r=>setTimeout(r,50));}throw Error('Timed out: '+label);};
  const inside=async()=> {
    // CSS viewport units update before the browser dispatches its resize event.
    await waitUntil(async()=>{const box=await panel.boundingBox(),size=page.viewportSize();return !!box&&box.x>=7&&box.y>=7&&box.x+box.width<=size.width-7&&box.y+box.height<=size.height-7;},'panel clamped after resize');
    return panel.boundingBox();
  };
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({running:true}));
  try {
    await page.goto(fixture.base);await panel.waitFor();
    await waitUntil(()=>panel.getAttribute('data-connection').then(s=>s==='connected'),'worker online');
    assert.equal(await panel.getAttribute('data-mode'),'minimized');assert.equal(await panel.count(),1);
    await page.getByRole('button',{name:'Abrir painel da Moeda da Arena',exact:true}).click();
    await page.getByRole('button',{name:'Minimizar painel da Arena',exact:true}).press('Enter');
    assert.equal(await panel.getAttribute('data-mode'),'minimized');
    await page.getByRole('button',{name:'Abrir painel da Moeda da Arena',exact:true}).press('Enter');
    assert.equal(await panel.getAttribute('data-mode'),'open');passed.push('Starts compact; opens, minimizes and restores with keyboard');
    const grip=page.getByRole('button',{name:'Mover painel da Arena',exact:true});
    const before=await panel.boundingBox(),handle=await grip.boundingBox();
    await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.mouse.move(handle.x+160,handle.y+95,{steps:8});await page.mouse.up();
    const moved=await inside();assert(moved.x>before.x+120&&moved.y>before.y+60);
    await page.reload();await page.getByRole('button',{name:'Mover painel da Arena',exact:true}).waitFor();
    const restored=await inside();assert(Math.abs(restored.x-moved.x)<2&&Math.abs(restored.y-moved.y)<2);passed.push('Drag position and open state survive reload');
    await page.getByRole('button',{name:'Mover painel da Arena',exact:true}).press('Shift+ArrowRight');
    assert((await inside()).x>=restored.x+39);
    const slider=page.getByRole('slider',{name:'Opacidade do fundo',exact:true});await slider.press('Home');
    assert.equal(await slider.inputValue(),'20');
    const appearance=await panel.evaluate(root=>({background:getComputedStyle(root).backgroundColor,opacity:getComputedStyle(root).opacity,text:getComputedStyle(root.querySelector('.nimrod-panel-title')).opacity}));
    assert(appearance.background.endsWith('0.2)'));assert.equal(appearance.opacity,'1');assert.equal(appearance.text,'1');
    assert.equal(await page.locator('#canvas-events').innerText(),'Atalhos recebidos pelo mapa: 0');passed.push('20% background preserves opaque text; drag and keyboard do not reach map');
    const claims=fixture.state.claims;
    await page.getByRole('button',{name:'Ocultar painel da Arena',exact:true}).click();await panel.waitFor({state:'hidden'});
    await waitUntil(()=>Promise.resolve(fixture.state.claims>claims),'polling while hidden');
    await page.getByRole('button',{name:'Simular indisponibilidade',exact:true}).click();
    await waitUntil(()=>panel.getAttribute('data-connection').then(s=>s==='error'),'hidden error status');
    assert.equal(await panel.getAttribute('data-mode'),'hidden');passed.push('Hiding keeps worker polling; errors update status without forcing panel open');
    await page.reload();await panel.waitFor({state:'attached'});assert.equal(await panel.getAttribute('data-mode'),'hidden');
    await page.getByRole('button',{name:'Configurações Nimrod Sync',exact:true}).click();await panel.waitFor({state:'visible'});
    await page.evaluate(()=>{const window=document.createElement('div');window.className='application';window.id='native-settings-window';window.style.cssText='position:fixed;inset:0;z-index:150;background:#152527';const reopen=document.createElement('button');reopen.textContent='Mostrar painel a partir das configurações';reopen.onclick=()=>document.getElementById('settings').click();window.append(reopen);document.body.append(window);});
    await page.getByRole('button',{name:'Mostrar painel a partir das configurações',exact:true}).click();
    await page.getByRole('slider',{name:'Opacidade do fundo'}).press('End');
    assert(Number(await panel.evaluate(root=>getComputedStyle(root).zIndex))>150);
    await page.getByRole('slider',{name:'Opacidade do fundo'}).press('Home');
    await page.evaluate(()=>document.getElementById('native-settings-window').remove());
    assert.equal(await page.getByRole('slider',{name:'Opacidade do fundo'}).inputValue(),'20');
    await page.getByRole('button',{name:'Minimizar painel da Arena'}).click();
    await waitUntil(()=>panel.getAttribute('data-connection').then(s=>s==='error'),'compact error');
    await panel.getByText('Verificar conexão',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Restaurar conexão',exact:true}).click();await waitUntil(()=>panel.getAttribute('data-connection').then(s=>s==='connected'),'reconnect');
    assert.equal(await panel.getAttribute('data-mode'),'minimized');passed.push('Hidden state persists; registered settings menu reopens; compact state survives reconnect');
    await page.getByRole('button',{name:'Recriar painel',exact:true}).click();assert.equal(await panel.count(),1);
    await page.getByRole('button',{name:'Usuário B',exact:true}).click();assert.equal(await panel.getAttribute('data-mode'),'minimized');
    await page.getByRole('button',{name:'Configurações Nimrod Sync',exact:true}).click();assert.equal(await page.getByRole('slider',{name:'Opacidade do fundo'}).inputValue(),'90');
    await page.getByRole('button',{name:'Usuário A',exact:true}).click();assert.equal(await panel.getAttribute('data-mode'),'minimized');
    await page.getByRole('button',{name:'Configurações Nimrod Sync',exact:true}).click();assert.equal(await page.getByRole('slider',{name:'Opacidade do fundo'}).inputValue(),'20');passed.push('No duplicate panels; visual preferences isolated by Foundry user');
    await page.getByRole('button',{name:'Iniciar associação',exact:true}).click();
    await page.getByRole('link',{name:'Abrir Nimrod para confirmar a associação'}).waitFor();
    await page.getByRole('button',{name:'Ocultar painel da Arena'}).click();await page.getByRole('button',{name:'Configurações Nimrod Sync'}).click();
    await page.getByRole('link',{name:'Abrir Nimrod para confirmar a associação'}).waitFor();
    await page.getByRole('button',{name:'Concluir associação',exact:true}).click();await panel.getByText('A confirmação da conta no Nimrod ainda está pendente.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Ocultar painel da Arena'}).click();
    await page.getByRole('button',{name:'Confirmar associação de teste',exact:true}).click();
    await page.getByRole('button',{name:'Configurações Nimrod Sync'}).click();
    await page.getByRole('button',{name:'Concluir associação',exact:true}).click();await panel.getByText('Mestre associado. A moeda da Arena será confirmada enquanto este mundo estiver aberto.',{exact:true}).waitFor();
    assert.equal(await page.getByRole('link',{name:'Abrir Nimrod para confirmar a associação'}).count(),0);passed.push('Association survives hiding and still requires Nimrod confirmation');
    await page.setViewportSize({width:360,height:640});await inside();
    await page.screenshot({path:path.join(output,'panel-mobile.png')});
    await page.setViewportSize({width:240,height:260});await inside();
    await page.getByRole('button',{name:'Mover painel da Arena'}).press('Home');await inside();
    await page.setViewportSize({width:1280,height:800});await inside();
    await page.getByRole('button',{name:'Mover painel da Arena'}).press('Home');
    await page.getByRole('slider',{name:'Opacidade do fundo'}).press('End');
    const audit=await new AxeBuilder({page}).include('#nimrod-currency-panel').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
    assert.deepEqual(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);
    await page.screenshot({path:path.join(output,'panel-expanded.png')});
    await page.getByRole('button',{name:'Minimizar painel da Arena'}).click();await page.screenshot({path:path.join(output,'panel-compact.png')});passed.push('Clamped after small-screen resize; keyboard reposition; WCAG audit passes');
    await page.getByRole('button',{name:'Jogador sem GM',exact:true}).click();assert.equal(await panel.count(),0);passed.push('GM association panel stays absent for player accounts');
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({passed,errors},null,2));console.log(JSON.stringify({passed,output},null,2));
  } catch(error) {
    fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({passed,errors,failure:error.message},null,2));throw error;
  } finally {await browser.close();await new Promise(resolve=>fixture.server.close(resolve));}
}
fs.mkdirSync(output,{recursive:true});
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={startPreview};
