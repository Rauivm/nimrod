// Serve only the local bundle. All API and Foundry replies are synthetic.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs');
const out=path.resolve(__dirname,'../node_modules/.cache/session-flow');
fs.mkdirSync(out,{recursive:true});
const before=process.argv.includes('--before'), phase=before?'antes':'depois';
const base='http://127.0.0.1:53187';
const id='00000000-0000-4000-8000-000000000001';
const gm={id,name:'Mira',displayName:'Mira',role:'GM_PRINCIPAL'};
const session={id,title:'As ruínas do vale',status:'open',startedAt:'2026-11-30T22:00:00Z',sessionNumber:3,narratorIds:[id],playerIds:[],eventCount:2};
const audit=(eventType,i)=>({id:String(i),sessionId:id,eventType,occurredAt:'2026-11-30T22:0'+i+':00Z',actorName:'Lira',payload:eventType==='PLAYER_HEARTBEAT'?{}:{sceneName:'Ponte de Pedra'}});
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
 for(const mobile of [false,true]){
  const device=mobile?'celular':'desktop', errors=[];
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('lgpd_seen','true'));
  page.on('dialog',d=>d.accept());
  let starts=0;
  let m={id,title:session.title,description:'Atravesse o rio e encontre a antiga torre.',gm_id:id,creator_id:id,gm_name:'Mira',creator_name:'Mira',kind:'MISSION',status:'OPEN',min_players:2,max_players:5,player_count:2,max_reserves:1,min_level:1,max_level:6,created_at:session.startedAt,registrations_open:true};
  await page.route('**/*',r=>{
   const url=new URL(r.request().url()), p=url.pathname.replace(/^\/api/,'');
   if(url.origin!==base)return r.abort();
   if(!url.pathname.startsWith('/api/')){
    const file=path.join(__dirname,'../dist',url.pathname);
    return r.fulfill({path:fs.existsSync(file)&&fs.statSync(file).isFile()?file:path.join(__dirname,'../dist/index.html')});
   }
   let json=[];
   if(p==='/me')json=gm;
   if(p==='/foundry/choices')json=[{...m,active_session_id:m.activeSession?.id,session_number:3,narrator:true,participants:[],display_date:session.startedAt},
    {id:'other',title:'Farol de Pedra',status:'PAUSED',gm_id:id,min_players:2,participants:[],display_date:session.startedAt}];
   if(p==='/missions')json=[m];
   if(p==='/missions/'+id)json=m;
   if(p.endsWith('/start')){starts++;m={...m,status:'RUNNING',registrations_open:false,activeSession:session,sessions:[session]};json={mission:m,session};}
   if(p==='/sessions')json=[session];
   if(p.endsWith('/events'))json={items:[],next:null};
   if(p.endsWith('/session-events'))json=before?[audit('SCENE_CHANGED',1),audit('PLAYER_HEARTBEAT',2)]:{items:url.searchParams.has('eventType')?[audit('PLAYER_HEARTBEAT',2)]:url.searchParams.has('beforeId')?[audit('TOKEN_APPEARED',0)]:[audit('SCENE_CHANGED',1)],next:url.searchParams.has('beforeId')||url.searchParams.has('eventType')?null:'1'};
   if(p==='/notifications')json={items:[]};
   return r.fulfill({json});
  });
  async function go(p){await page.goto(base+p);const skip=page.getByRole('button',{name:'Pular abertura'});if(await skip.isVisible())await skip.click();}
  async function shot(label,el){await el.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,[phase,device,label].join('-')+'.png')});}
  await go('/missions');
  try{
   await page.getByRole('button',{name:/Ver detalhes de As ruínas/}).click();
   await shot('inicio',page.locator('.mission-controls'));
   if(!before){
    await page.getByRole('button',{name:'Iniciar sessão',exact:true}).dblclick();
    await page.getByRole('button',{name:'Continuar no Foundry'}).first().waitFor();
    assert.equal(starts,1);
    await page.getByRole('button',{name:/Entrar na mesa/}).first().click();
    await page.locator('#table-select option[value="'+id+'"]').waitFor({state:'attached'});
    assert.equal(await page.locator('#table-select').inputValue(),'');
    await page.locator('#table-select').selectOption('other');
    await page.getByText(/Há 0 de 2/).waitFor();
    assert.equal(await page.getByRole('button',{name:'Iniciar próxima sessão'}).isDisabled(),true);
    await page.locator('#table-select').selectOption(id);
    await page.getByText('Continuar sessão 3').waitFor();
    await shot('escolha',page.locator('dialog[open]'));
    await page.getByRole('button',{name:'Fechar',exact:true}).last().click();
   }
   await go('/gm/sessions');
   if(!before)await page.locator('#sessions-list').getByText(session.title).click();
   await page.getByText(/Ponte de Pedra/).first().waitFor();
   await shot('auditoria',page.getByText(/Ponte de Pedra/).first());
   if(!before){
    await page.getByRole('button',{name:'Carregar registros anteriores'}).click();
    await page.getByText(/Token apareceu na cena/).first().waitFor();
    await page.getByRole('button',{name:'Sinais técnicos'}).click();
    await page.getByText(/Sinal de conexão/).first().waitFor();
    assert.equal(await page.getByText(/Ponte de Pedra/).count(),0);
    await shot('tecnicos',page.getByText(/Sinal de conexão/).first());
   }
   assert.deepEqual(errors,[]);
   console.log(phase,device,'OK');
  }catch(e){console.error(errors,(await page.locator('body').innerText()).slice(-550));throw e;}
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
