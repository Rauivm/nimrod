// Real production bundle, all test data is synthetic. No external endpoints are contacted.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base='http://127.0.0.1:53189',id='00000000-0000-4000-8000-000000000001';
const out=path.resolve(__dirname,'../node_modules/.cache/session-replay');fs.mkdirSync(out,{recursive:true});
const session={id,title:'QA - Demonstração do replay (dados fictícios)',status:'closed',startedAt:'2027-01-01T21:00:00Z',closedAt:'2027-01-01T21:05:00Z',sessionNumber:2,number:2,narratorIds:[id],playerIds:[id],eventCount:5};
const events=[
 {id:'audit:1',kind:'audit',type:'TABLE_SELECTED',occurredAt:'2027-01-01T21:00:01Z'},
 {id:'audit:2',kind:'audit',type:'TOKEN_MOVED',occurredAt:'2027-01-01T21:00:05Z',actorName:'Guerreiro QA',from:{x:100,y:100},to:{x:400,y:300}},
 {id:'audit:3',kind:'audit',type:'DICE_ROLLED',occurredAt:'2027-01-01T21:00:10Z',actorName:'Guerreiro QA',rolls:[{formula:'1d20+3',total:16}]},
 {id:'resource:4',kind:'resource',type:'hp',occurredAt:'2027-01-01T21:00:15Z',actorName:'Guerreiro QA',before:10,after:7,delta:-3},
 {id:'audit:5',kind:'audit',type:'COMBAT_ENDED',occurredAt:'2027-01-01T21:00:20Z'}
];
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 for(const participant of [false,true]){
  const page=await browser.newPage({viewport:participant?{width:390,height:844}:{width:1440,height:1000},isMobile:participant,hasTouch:participant,reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('lgpd_seen','true'));
  const user={id,name:'QA',displayName:'QA',role:participant?'PLAYER':'GM_PRINCIPAL'};
  const mission={id,title:session.title,description:'Missão fictícia para verificar a interface.',gm_id:participant?'other':id,creator_id:participant?'other':id,gm_name:'Mira',creator_name:'Mira',kind:'MISSION',status:'FINISHED',min_players:1,max_players:5,player_count:1,max_reserves:1,min_level:1,max_level:6,created_at:session.startedAt,registrations_open:false,user_joined:true,user_approval_status:'APPROVED',sessions:[session],lastSession:session,participants:[]};
  const viewerEvents=participant?events:[events[0],{id:'audit:snapshot',kind:'audit',type:'SCENE_SNAPSHOT',occurredAt:'2027-01-01T21:00:02Z',sceneId:'scene',sceneName:'Tabuleiro de QA',tokens:[
    {id:'t1',actorName:'Guerreiro QA',position:{x:100,y:100},hidden:false},
    {id:'t2',actorName:'Aliado QA',position:{x:200,y:200},hidden:false}
  ]},{...events[1],sceneId:'scene',tokenId:'t1',hidden:false},...events.slice(2)];
  let pages=[];
  await page.route('**/*',r=>{
   const url=new URL(r.request().url()),p=url.pathname.replace(/^\/api/,'');
   if(url.origin!==base)return r.abort();
   if(!url.pathname.startsWith('/api/')){
    const f=path.join(__dirname,'../dist',url.pathname);
    return r.fulfill({path:fs.existsSync(f)&&fs.statSync(f).isFile()?f:path.join(__dirname,'../dist/index.html')});
   }
   let json=[];
   if(p==='/me')json=user;
   if(p==='/sessions')json=[session];
   if(p==='/missions')json=[mission];
   if(p==='/missions/'+id)json=mission;
   if(p.endsWith('/events')||p.endsWith('/session-events'))json={items:[],next:null};
   if(p.endsWith('/replay')){const n=Number(url.searchParams.get('page'));pages.push(n);json={session,access:participant?'participant':'narrator',events:n===0?viewerEvents.slice(0,3):viewerEvents.slice(3),next:n===0?1:null};}
   if(p==='/notifications')json={items:[]};
   return r.fulfill({json});
  });
  await page.goto(base+(participant?'/missions':'/gm/sessions'));
  const skip=page.getByRole('button',{name:'Pular abertura'});if(await skip.isVisible())await skip.click();
  if(participant){await page.getByRole('button',{name:/Ver detalhes de QA/}).click();await page.getByRole('button',{name:/Assistir replay da sessão 2/}).click();}
  else{await page.locator('#sessions-list').getByText(session.title).click();await page.getByRole('button',{name:'Assistir replay',exact:true}).click();}
  const dlg=page.getByRole('dialog');await dlg.getByRole('heading',{name:'Mesa confirmada'}).waitFor();assert.deepEqual(pages,[0,1]);
  await dlg.getByRole('button',{name:'Próximo evento'}).click();if(!participant)await dlg.getByRole('button',{name:'Próximo evento'}).click();await dlg.getByRole('img',{name:participant?/Deslocamento registrado/:/Posições registradas da cena/}).waitFor();
  await dlg.screenshot({path:path.join(out,participant?'participante-movimento.png':'narrador-movimento.png')});
  await dlg.getByRole('button',{name:'Próximo evento'}).click();await dlg.getByText('1d20+3 = 16',{exact:true}).waitFor();
  await dlg.screenshot({path:path.join(out,participant?'participante-rolagem.png':'narrador-rolagem.png')});
  await dlg.getByRole('button',{name:'Reiniciar'}).click();await dlg.getByRole('button',{name:'Reproduzir'}).click();await dlg.getByRole('button',{name:'Pausar'}).click();
  await dlg.getByRole('slider').fill(participant?'3':'4');await dlg.getByText('10 → 7 (-3)',{exact:true}).waitFor();
  await dlg.getByRole('button',{name:'Fechar diálogo'}).click();assert.deepEqual(errors,[]);console.log(participant?'PARTICIPANTE MOBILE OK':'NARRADOR DESKTOP OK');
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
