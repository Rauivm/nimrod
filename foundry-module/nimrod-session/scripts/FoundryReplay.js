// Read-only playback within Foundry. Never invokes scene.activate(), token.update(), rolls or combat APIs.
import { SessionSync } from './SessionSync.js';
const LABEL={TABLE_SELECTED:'Mesa confirmada',TABLE_RELEASED:'Mesa liberada',SESSION_STARTED:'Sessão iniciada',SESSION_ENDED:'Sessão encerrada',SCENE_CHANGED:'Cena alterada',SCENE_SNAPSHOT:'Posições iniciais',TOKEN_MOVED:'Token se moveu',TOKEN_APPEARED:'Token apareceu',TOKEN_REMOVED:'Token removido',DICE_ROLLED:'Rolagem pública',PLAYER_CONNECTED:'Jogador entrou',ATTENDANCE_CONFIRMED:'Presença confirmada',COMBAT_STARTED:'Combate iniciado',COMBAT_ENDED:'Combate encerrado',COMBAT_ENTERED:'Entrou no combate',COMBAT_TURN_CHANGED:'Turno alterado',COMBAT_ROUND_CHANGED:'Rodada alterada',hp:'Pontos de vida',gold:'Ouro',xp:'Experiência'};
const el=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
const heading=e=>LABEL[e.type]??String(e.type).replaceAll('_',' ');
function identity(){
 let i=game.settings.get('nimrod-bridge','missionIdentity');
 if(!i?.token&&game.user.isGM)try{i=game.settings.get('nimrod-sync','currencyIdentity');}catch{}
 if(!i?.token||i.worldId!==game.world.id||i.foundryUserId!==game.user.id)throw new Error('Associe sua conta no painel Nimrod primeiro.');
 return i;
}
async function get(path,signal){
 const i=identity(),base=SessionSync.baseUrl;
 if(!base)throw new Error('A ponte não está configurada.');
 const response=await fetch(base+path,{headers:{Authorization:'Bearer '+i.token},signal,redirect:'error'});
 if(!response.ok)throw new Error(response.status===401?'Associe novamente sua conta Nimrod.':response.status===403?'Você não tem acesso a este replay.':'Não foi possível carregar o replay (HTTP '+response.status+').');
 return response.json();
}
export function sceneAt(events,index){
 let board={sceneId:null,name:null,background:null,dimensions:null,tokens:new Map()};
 for(let i=0;i<=index;i++){
  const e=events[i];if(!e)continue;
  if(e.type==='SCENE_CHANGED'&&e.sceneId!==board.sceneId)board={sceneId:e.sceneId,name:e.sceneName,background:null,dimensions:null,tokens:new Map()};
  if(e.type==='SCENE_SNAPSHOT'){
   board={sceneId:e.sceneId,name:e.sceneName,background:e.background,dimensions:e.dimensions,tokens:new Map((e.tokens??[]).map(t=>[t.id,t]))};
  }else if(e.sceneId===board.sceneId&&e.tokenId){
   if(e.type==='TOKEN_REMOVED')board.tokens.delete(e.tokenId);
   const position=e.type==='TOKEN_MOVED'?e.to:e.type==='TOKEN_APPEARED'?e.position:null;
   if(position)board.tokens.set(e.tokenId,{...board.tokens.get(e.tokenId),id:e.tokenId,actorName:e.actorName,hidden:e.hidden,position,texture:e.texture??board.tokens.get(e.tokenId)?.texture});
  }
 }
 return board;
}
function safeBackground(source){
 if(typeof source!=='string'||!source)return null;
 try{
  const u=new URL(source,location.origin+'/');
  // No external downloads or arbitrary protocols; only image paths on the existing Foundry origin.
  return u.origin===location.origin&&/^https?:$/.test(u.protocol)&&/\.(png|jpe?g|webp|avif)$/i.test(u.pathname)?u.href:null;
 }catch{return null;}
}
const ns='http://www.w3.org/2000/svg';
function svg(tag,attrs){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;}
function draw(board,event,access){
 const tokens=[...board.tokens.values()];
 if(!tokens.length&&!event.from)return null;
 const dims=board.dimensions,valid=dims&&[dims.x,dims.y,dims.width,dims.height].every(Number.isFinite)&&dims.width>0&&dims.height>0;
 const points=tokens.map(t=>t.position).filter(Boolean);
 if(event.from&&event.to)points.push(event.from,event.to);
 if(!points.length)return null;
 const x=valid?dims.x:Math.min(...points.map(p=>p.x))-80,y=valid?dims.y:Math.min(...points.map(p=>p.y))-80;
 const w=valid?dims.width:Math.max(...points.map(p=>p.x))-x+80,h=valid?dims.height:Math.max(...points.map(p=>p.y))-y+80;
 const view=svg('svg',{viewBox:[x,y,w,h].join(' '),width:'100%',height:'100%',role:'img','aria-label':'Posições registradas da cena'});
 view.style.maxHeight='48vh';view.style.backgroundColor='#242b35';
 const background=access==='narrator'&&valid?safeBackground(board.background):null;
 if(background){const image=svg('image',{x,y,width:w,height:h,href:background,preserveAspectRatio:'none'});view.append(image);}
 else{
  const defs=svg('defs',{}),pat=svg('pattern',{id:'nimrod-replay-grid',width:100,height:100,patternUnits:'userSpaceOnUse'});
  pat.append(svg('path',{d:'M 100 0 L 0 0 0 100',fill:'none',stroke:'#657382','stroke-width':2,opacity:.4}));defs.append(pat);view.append(defs,svg('rect',{x,y,width:w,height:h,fill:'url(#nimrod-replay-grid)'}));
 }
 if(event.from&&event.to)view.append(svg('line',{x1:event.from.x,y1:event.from.y,x2:event.to.x,y2:event.to.y,stroke:'#f5bc50','stroke-width':Math.max(4,w/200),'stroke-dasharray':'10 10'}));
 const r=Math.max(12,Math.min(w,h)/50);
 if(!tokens.length&&event.to)tokens.push({position:event.to,actorName:event.actorName});
 for(let j=0;j<tokens.length;j++){
  const t=tokens[j],p=t.position;
  if(!p)continue;
  const group=svg('g',{});
  const marker=svg('circle',{cx:p.x,cy:p.y,r,fill:t.hidden?'#62808c':'#d6ad55',stroke:'#fff','stroke-width':r/8});
  const label=svg('title',{});label.textContent=t.actorName??'Token';marker.append(label);group.append(marker);
  const texture=access==='narrator'?safeBackground(t.texture):null;
  if(texture)group.append(svg('image',{x:p.x-r,y:p.y-r,width:r*2,height:r*2,href:texture}));
  const name=svg('text',{x:p.x,y:p.y+r*1.8,'text-anchor':'middle','font-size':r,fill:'white',stroke:'#111','stroke-width':r/12,'paint-order':'stroke'});name.textContent=t.actorName??'Token';group.append(name);
  if(event.type==='TOKEN_MOVED'&&event.from&&event.to&&(t.id===event.tokenId||tokens.length===1))group.append(svg('animateTransform',{attributeName:'transform',type:'translate',from:(event.from.x-p.x)+' '+(event.from.y-p.y),to:'0 0',dur:'.45s',fill:'freeze'}));
  view.append(group);
 }
 return view;
}
let current=null;
export async function openFoundryReplay(){
 if(current?.open)return;
 const d=el('dialog',null,{'aria-label':'Replay Nimrod'});
 d.style.cssText='width:min(940px,94vw);max-height:90vh;overflow:auto;color:#eee;background:#17212a;border:1px solid #c5a568;border-radius:10px;padding:18px;box-shadow:0 15px 60px #000';
 const bar=el('div');bar.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px';
 const title=el('h2','Replay Nimrod');const close=el('button','Fechar',{type:'button'});bar.append(title,close);
 const info=el('p','A reprodução é somente leitura; o mundo e as fichas não são alterados.');
 const status=el('p','Carregando sessões…',{role:'status'}),chooser=el('select',null,{'aria-label':'Sessão encerrada'}),load=el('button','Abrir replay',{type:'button'}),stage=el('section'),controls=el('div');
 const range=el('input',null,{type:'range',min:'0',max:'0',value:'0','aria-label':'Linha do tempo'}),play=el('button','Reproduzir',{type:'button'}),prev=el('button','Anterior',{type:'button'}),next=el('button','Próximo',{type:'button'}),speed=el('select',null,{'aria-label':'Velocidade'});
 for(const s of [.5,1,2,4])speed.append(el('option',s+'x',{value:s}));speed.value='1';
 controls.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap';range.style.flex='1 1 180px';controls.append(prev,play,next,speed,range);
 for(const b of [close,load,play,prev,next])b.style.cssText='border:1px solid #9f854b;border-radius:5px;padding:7px 12px;color:#efe7d0;background:#293442;cursor:pointer;font:inherit';
 play.style.background='#b48e43';play.style.color='#17212a';
 for(const s of [chooser,speed])s.style.cssText='border:1px solid #8d7951;border-radius:4px;padding:6px;color:#eee;background:#293442;font:inherit;max-width:100%';
 range.style.accentColor='#c5a568';
 d.append(bar,info,status,chooser,load,stage,controls);document.body.append(d);current=d;d.showModal();
 let events=[],access='',pointer=0,timer=null,playing=false,requestVersion=0,controller=new AbortController();
 function stop(){clearTimeout(timer);playing=false;play.textContent='Reproduzir';}
 function cleanup(){requestVersion++;stop();controller.abort();d.remove();if(current===d)current=null;}
 close.onclick=()=>d.close();d.addEventListener('close',cleanup,{once:true});
 function render(){
  const event=events[pointer];stage.replaceChildren();
  prev.disabled=pointer===0;next.disabled=pointer>=events.length-1;play.disabled=events.length<2;
  range.max=String(Math.max(0,events.length-1));range.value=String(pointer);
  if(!event){stage.append(el('p','Nenhum registro disponível.'));return;}
  const text=el('div');text.style.cssText='padding:12px 0;text-align:center';text.append(el('small',new Date(event.occurredAt).toLocaleTimeString('pt-BR')+' · '+(pointer+1)+'/'+events.length),el('h3',heading(event)));
  if(event.actorName)text.append(el('p',event.actorName));
  if(event.rolls)text.append(el('p',event.rolls.map(r=>(r.formula??'Dado')+' = '+r.total).join(' · ')));
  if(event.kind==='resource')text.append(el('p',event.snapshot?'Estado final: '+event.after:(event.before??'—')+' → '+(event.after??'—')));
  const board=sceneAt(events,pointer);const drawing=draw(board,event,access);if(drawing)text.append(drawing);
  else if(event.sceneName)text.append(el('p',event.sceneName));
  stage.append(text);
 }
 function advance(){
  if(!playing)return;
  if(pointer>=events.length-1){stop();return;}
  const delay=Math.max(360,Math.min(2600,new Date(events[pointer+1].occurredAt)-new Date(events[pointer].occurredAt)))/Number(speed.value);
  timer=setTimeout(()=>{pointer++;render();advance();},delay);
 }
 function seek(i){stop();pointer=Math.max(0,Math.min(events.length-1,i));render();}
 range.oninput=()=>seek(Number(range.value));prev.onclick=()=>seek(pointer-1);next.onclick=()=>seek(pointer+1);
 play.onclick=()=>{if(playing){stop();return;}if(pointer>=events.length-1)pointer=0;render();playing=true;play.textContent='Pausar';advance();};
 speed.onchange=()=>{if(playing){clearTimeout(timer);advance();}};
 load.onclick=async()=>{
  stop();const generation=++requestVersion;let page=0,all=[],meta;
  status.textContent='Carregando registros…';load.disabled=true;
  try{
   do{meta=await get('/nimrod/sessions/'+encodeURIComponent(chooser.value)+'/replay?page='+page,controller.signal);
    if(generation!==requestVersion)return;all.push(...meta.events);page=meta.next;
   }while(page!==null&&all.length<10000);
   if(generation!==requestVersion)return;
   events=all;access=meta.access;pointer=0;
   status.textContent=events.length+' registros · '+(access==='narrator'?'Visão do narrador':'Visão do participante')+(page!==null?' · Primeiros 10.000 eventos':'')+(!events.some(e=>e.type==='TOKEN_MOVED')||!events.some(e=>e.type==='DICE_ROLLED')?' · Registros incompletos de movimentos ou dados':'');
   render();
  }catch(error){if(generation===requestVersion)status.textContent=error.message;}finally{if(generation===requestVersion)load.disabled=false;}
 };
 controls.hidden=true;load.disabled=true;
 try{
  const list=await get('/nimrod/missions/replays',controller.signal);if(current!==d)return;
  for(const s of list)chooser.append(el('option',s.title+' · Sessão '+(s.number??'—')+' · '+new Date(s.startedAt).toLocaleDateString('pt-BR'),{value:s.id}));
  controls.hidden=false;load.disabled=!list.length;status.textContent=list.length?'Escolha uma sessão encerrada deste mundo.':'Nenhuma sessão encerrada disponível neste mundo.';render();
 }catch(error){if(current===d)status.textContent=error.message;}
}
export function registerFoundryReplay(){
 globalThis.NimrodReplay={open:openFoundryReplay};
 Hooks.on('getSceneControlButtons',controls=>{
  controls['nimrod-replay']={name:'nimrod-replay',title:'Replay Nimrod',icon:'fa-solid fa-film',order:99,tools:{
    replay:{name:'replay',title:'Assistir replay',icon:'fa-solid fa-play',button:true,onClick:()=>void openFoundryReplay()}
  }};
 });
}
