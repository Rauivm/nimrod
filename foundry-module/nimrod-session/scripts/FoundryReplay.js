// Read-only playback within Foundry. Never invokes scene.activate(), token.update(), rolls or combat APIs.
import { SessionSync } from './SessionSync.js';
import { createNativeReplayBoard, nativeMovementDuration } from './NativeReplayPrototype.js';
const LABEL={TABLE_SELECTED:'Mesa confirmada',TABLE_RELEASED:'Mesa liberada',SESSION_STARTED:'Sessão iniciada',SESSION_ENDED:'Sessão encerrada',SCENE_CHANGED:'Cena alterada',SCENE_SNAPSHOT:'Posições iniciais',TOKEN_MOVED:'Token se moveu',TOKEN_APPEARED:'Token apareceu',TOKEN_REMOVED:'Token removido',DICE_ROLLED:'Rolagem pública',COMBAT_ACTION:'Ação de combate',SEQUENCER_EFFECT:'Efeito registrado',PLAYER_CONNECTED:'Jogador entrou',ATTENDANCE_CONFIRMED:'Presença confirmada',COMBAT_STARTED:'Combate iniciado',COMBAT_ENDED:'Combate encerrado',COMBAT_ENTERED:'Entrou no combate',COMBAT_TURN_CHANGED:'Turno alterado',COMBAT_ROUND_CHANGED:'Rodada alterada',hp:'Pontos de vida',gold:'Ouro',xp:'Experiência'};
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
export function sceneAt(events,index,previous=null,start=0){
 let board=previous??{sceneId:null,name:null,background:null,dimensions:null,tiles:[],tokens:new Map()};
 for(let i=start;i<=index;i++){
  const e=events[i];if(!e)continue;
  if(e.type==='SCENE_CHANGED'&&e.sceneId!==board.sceneId)board={sceneId:e.sceneId,name:e.sceneName,background:null,dimensions:null,tiles:[],tokens:new Map()};
  if(e.type==='SCENE_SNAPSHOT'&&!e.visualUnavailable){
   board={sceneId:e.sceneId,name:e.sceneName,background:e.background,dimensions:e.dimensions,tiles:e.tiles??[],walls:e.walls??[],lights:e.lights??[],darkness:e.darkness,gridSize:e.gridSize,gridDistance:e.gridDistance,tokens:new Map((e.tokens??[]).map(t=>[t.id,t]))};
  }else if(e.type==='TOKEN_MOVED'&&!e.sceneId&&!e.tokenId&&e.to){
   board.tokens.set('own',{id:'own',actorName:e.actorName,position:e.to});
  }else if(e.sceneId===board.sceneId&&e.tokenId){
   if(e.type==='TOKEN_REMOVED')board.tokens.delete(e.tokenId);
   const position=e.type==='TOKEN_MOVED'?e.to:e.type==='TOKEN_APPEARED'?e.position:null;
   if(position)board.tokens.set(e.tokenId,{...board.tokens.get(e.tokenId),id:e.tokenId,actorName:e.actorName,hidden:e.hidden,position,texture:e.texture??board.tokens.get(e.tokenId)?.texture,width:e.width??board.tokens.get(e.tokenId)?.width,height:e.height??board.tokens.get(e.tokenId)?.height,rotation:e.rotation??board.tokens.get(e.tokenId)?.rotation});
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
// Isolated spectator view, with persistent original map and tokens. Never touches the live canvas.
const movementDuration=speed=>Math.max(150,1000/Number(speed));
function spectatorBoard(container){
 const view=svg('svg',{width:'100%',height:'100%',role:'img','aria-label':'Cena reproduzida do Foundry','data-replay-board':'true',preserveAspectRatio:'xMidYMid meet'});
 view.style.cssText='display:block;width:100%;height:100%;background:#101317';
 const backdrop=svg('g',{}),actors=svg('g',{}),actions=svg('g',{});view.append(backdrop,actors,actions);container.append(view);
 const nodes=new Map();let boardKey='',motion=null;
 function stopMotion(){if(motion){motion.remove();motion=null;}view.unpauseAnimations?.();}
 function paint(board,event,access,animate,speed){
  stopMotion();actions.replaceChildren();
  const tokens=[...board.tokens.values()].filter(t=>t.position);
  if(!tokens.length&&event.to)tokens.push({id:event.tokenId??'own',position:event.to,actorName:event.actorName,texture:event.texture});
  const dims=board.dimensions,valid=dims&&[dims.x,dims.y,dims.width,dims.height].every(Number.isFinite)&&dims.width>0&&dims.height>0;
  const points=tokens.map(t=>t.position);if(event.from&&event.to)points.push(event.from,event.to);
  const x=valid?dims.x:points.length?Math.min(...points.map(p=>p.x))-100:0,y=valid?dims.y:points.length?Math.min(...points.map(p=>p.y))-100:0;
  const w=valid?dims.width:points.length?Math.max(...points.map(p=>p.x))-x+150:800,h=valid?dims.height:points.length?Math.max(...points.map(p=>p.y))-y+150:500;
  const background=access==='narrator'&&valid?safeBackground(board.background):null;
  const tiles=access==='narrator'&&valid?(board.tiles??[]):[];const key=JSON.stringify([board.sceneId,x,y,w,h,background,tiles]);
  if(key!==boardKey){
   boardKey=key;view.setAttribute('viewBox',[x,y,w,h].join(' '));backdrop.replaceChildren();
   const defs=svg('defs',{}),pat=svg('pattern',{id:'nimrod-spectator-grid',width:100,height:100,patternUnits:'userSpaceOnUse'});
   pat.append(svg('path',{d:'M 100 0 L 0 0 0 100',fill:'none',stroke:'#59616c','stroke-width':1.5,opacity:.5}));defs.append(pat);
   backdrop.append(defs,svg('rect',{x,y,width:w,height:h,fill:'#222a32'}),svg('rect',{x,y,width:w,height:h,fill:'url(#nimrod-spectator-grid)'}));
   if(background){const image=svg('image',{x,y,width:w,height:h,href:background,preserveAspectRatio:'none'});backdrop.append(image);}
   for(const tile of [...tiles].sort((a,b)=>(a.sort??0)-(b.sort??0))){
    const href=safeBackground(tile.texture);if(!href)continue;
    backdrop.append(svg('image',{x:tile.x,y:tile.y,width:tile.width,height:tile.height,href,preserveAspectRatio:'none',opacity:tile.hidden ? .45 : 1,transform:'rotate('+(tile.rotation??0)+' '+(tile.x+tile.width/2)+' '+(tile.y+tile.height/2)+')'}));
   }
  }
  const activeIds=new Set(tokens.map(t=>t.id));
  for(const [id,group] of nodes)if(!activeIds.has(id)){group.remove();nodes.delete(id);}
  const fallback=Math.max(30,Math.min(w,h)/25);
  for(const t of tokens){
   const p=t.position;let group=nodes.get(t.id);
   if(!group){group=svg('g',{'data-token-id':t.id});nodes.set(t.id,group);actors.append(group);}
   group.setAttribute('transform','translate('+p.x+' '+p.y+')');group.setAttribute('opacity',t.hidden?'0.55':'1');
   const tw=Number.isFinite(t.width)&&t.width>0?t.width:fallback,th=Number.isFinite(t.height)&&t.height>0?t.height:fallback;
   const size=Math.min(tw,th),font=Math.max(11,size*.24),texture=access==='narrator'?safeBackground(t.texture):null;
   const highlighted=event.actorName&&t.actorName===event.actorName;
   const visualKey=JSON.stringify([texture,tw,th,t.actorName,t.hidden,t.rotation,highlighted]);
   if(group.dataset.visual!==visualKey){
    group.dataset.visual=visualKey;group.replaceChildren();
    const body=svg('g',{transform:'rotate('+(Number(t.rotation)||0)+' '+tw/2+' '+th/2+')'});
    body.append(svg('circle',{cx:tw/2,cy:th/2,r:size*.43,fill:t.hidden?'#566672':'#b28a44',stroke:highlighted?'#ffdd74':'#e4e9ef','stroke-width':Math.max(2,size*.045)}));
    if(texture)body.append(svg('image',{x:0,y:0,width:tw,height:th,href:texture,preserveAspectRatio:'xMidYMid meet'}));
    group.append(body);const name=svg('text',{x:tw/2,y:th+font,'text-anchor':'middle','font-size':font,fill:'#fff',stroke:'#101317','stroke-width':Math.max(1,font*.18),'paint-order':'stroke'});name.textContent=t.actorName??'Token';group.append(name);
   }
   if(animate&&event.type==='TOKEN_MOVED'&&event.from&&event.to&&(t.id===(event.tokenId??'own'))){
    motion=svg('animateTransform',{attributeName:'transform',type:'translate',from:event.from.x+' '+event.from.y,to:p.x+' '+p.y,dur:movementDuration(speed)+'ms',begin:'indefinite',fill:'freeze',calcMode:'spline',keyTimes:'0;1',keySplines:'.25 .1 .25 1'});
    group.append(motion);motion.beginElement?.();
   }
  }
  // Show recorded results near the actor; never invent a hit, target, or spell.
  if(event.actorName&&(event.rolls?.length||event.kind==='resource'&&!event.snapshot&&event.delta!==0)){
   const matches=tokens.filter(t=>t.actorName===event.actorName);
   if(matches.length===1){
    const t=matches[0],p=t.position,tw=t.width??fallback,th=t.height??fallback;
    const result=event.rolls?.length?event.rolls.map(r=>r.total).join(' / '):(event.delta>0?'+':'')+event.delta+' '+(LABEL[event.type]??event.type);
    const font=Math.max(13,Math.min(tw,th)*.32),cx=p.x+tw/2,cy=p.y-font*.8,width=Math.max(font*3,result.length*font*.55);
    const bubble=svg('g',{'data-replay-action':'true'});
    bubble.append(svg('rect',{x:cx-width/2,y:cy-font*.95,width,height:font*1.55,rx:font*.35,fill:'#0a101b',stroke:'#d9b96a','stroke-width':2}));
    const label=svg('text',{x:cx,y:cy+.15*font,'text-anchor':'middle',fill:'#ffdc86','font-size':font,'font-weight':'bold'});label.textContent=result;bubble.append(label);actions.append(bubble);
    if(animate){const pulse=svg('animate',{attributeName:'opacity',values:'.25;1;1',dur:'500ms',fill:'freeze'});bubble.append(pulse);}
   }
  }
  return Boolean(background);
 }
 return {paint,pause:()=>view.pauseAnimations?.(),resume:()=>view.unpauseAnimations?.(),reset:()=>{stopMotion();boardKey='';nodes.clear();actors.replaceChildren();backdrop.replaceChildren();actions.replaceChildren();},view};
}
let current=null;
export async function openFoundryReplay(){
 if(current?.open)return;
 const d=el('dialog',null,{'aria-label':'Replay Nimrod'});
 d.style.cssText='position:fixed;inset:0;margin:0;width:100vw;height:100vh;max-width:100vw;max-height:100vh;box-sizing:border-box;overflow:hidden;color:#eee;background:#10151b;border:0;padding:12px;box-shadow:0 15px 60px #000;display:grid;grid-template-rows:auto auto auto minmax(0,1fr) auto;gap:8px';
 const bar=el('div');bar.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px';
 const title=el('h2','Replay Nimrod');const close=el('button','Fechar',{type:'button'});bar.append(title,close);
 const info=el('small','A reprodução é somente leitura; o mundo e as fichas não são alterados.');
 const status=el('p','Carregando sessões…',{role:'status'}),chooser=el('select',null,{'aria-label':'Sessão encerrada'}),load=el('button','Abrir replay',{type:'button'}),stage=el('section'),controls=el('div');
 const range=el('input',null,{type:'range',min:'0',max:'0',value:'0','aria-label':'Linha do tempo'}),play=el('button','Reproduzir',{type:'button'}),prev=el('button','Anterior',{type:'button'}),next=el('button','Próximo',{type:'button'}),speed=el('select',null,{'aria-label':'Velocidade'});
 for(const s of [.5,1,2,4])speed.append(el('option',s+'x',{value:s}));speed.value='1';
 controls.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap';range.style.flex='1 1 180px';controls.append(prev,play,next,speed,range);
 for(const b of [close,load,play,prev,next])b.style.cssText='border:1px solid #9f854b;border-radius:5px;padding:7px 12px;color:#efe7d0;background:#293442;cursor:pointer;font:inherit';
 play.style.background='#b48e43';play.style.color='#17212a';
 for(const s of [chooser,speed])s.style.cssText='border:1px solid #8d7951;border-radius:4px;padding:6px;color:#eee;background:#293442;font:inherit;max-width:100%';
 range.style.accentColor='#c5a568';
 const selection=el('div');selection.style.cssText='display:flex;gap:10px;align-items:center;flex-wrap:wrap';selection.append(chooser,load,status);status.style.cssText='margin:0;font-size:12px';
 const map=el('div');map.style.cssText='position:absolute;inset:0;overflow:hidden;display:grid;place-items:center';const overlay=el('div');overlay.style.cssText='position:absolute;top:12px;left:12px;max-width:min(60%,440px);background:#0a101bd9;border:1px solid #8e8057;border-radius:6px;padding:10px 16px;pointer-events:none;color:#fff;box-shadow:0 3px 16px #0008';const caption=el('small');caption.style.cssText='position:absolute;bottom:8px;right:12px;color:#ddd;padding:5px 9px;background:#111b;border-radius:4px;pointer-events:none';stage.style.cssText='position:relative;min-height:0;overflow:hidden;background:#101317;border:1px solid #4d5765;border-radius:6px';stage.append(map,overlay,caption);let boardView;let native=false;
 const more=el('button','Carregar mais',{type:'button'});more.hidden=true;selection.append(more);
 const mode=el('select',null,{'aria-label':'Modo de replay'});mode.append(el('option','Leve (SVG)',{value:'light'}),el('option','Gráfico (Foundry)',{value:'native'}));mode.value=new URLSearchParams(location.search).get('nimrodReplayNative')==='1'?'native':'light';
 if(!game.user.isGM||!globalThis.PIXI?.VERSION?.startsWith('7.'))mode.querySelector('[value=native]').disabled=true;
 selection.append(mode);mode.style.cssText='background:#293442;color:#eee;padding:6px;border:1px solid #8d7951;border-radius:4px';
 if(mode.value==='native'&&!mode.querySelector('[value=native]').disabled){try{boardView=createNativeReplayBoard(map);native=true;info.textContent+=' Motor gráfico experimental (PIXI).';}catch(error){console.warn('Nimrod replay: native preview unavailable',error);}}
 if(!boardView){mode.value='light';boardView=spectatorBoard(map);}
 d.append(bar,info,selection,stage,controls);document.body.append(d);current=d;d.showModal();
 let cache=null,nextPage=null,fetchPromise=null,loadedId=null;
 let events=[],access='',pointer=0,timer=null,playing=false,finished=false,remaining=null,deadline=0,requestVersion=0,controller=new AbortController();
 function stop(){if(playing&&timer!==null)remaining=Math.max(0,deadline-performance.now());clearTimeout(timer);timer=null;playing=false;boardView.pause();play.textContent='Reproduzir';}
 mode.onchange=()=>{stop();boardView.destroy?.();boardView.view?.remove();native=false;boardView=null;
 if(mode.value==='native'&&!mode.querySelector('[value=native]').disabled){try{boardView=createNativeReplayBoard(map);native=true;}catch(error){status.textContent='Motor gráfico indisponível; usando modo leve.';}}
 if(!boardView){mode.value='light';boardView=spectatorBoard(map);}remaining=null;render();};
 function cleanup(){requestVersion++;stop();controller.abort();boardView.destroy?.();d.remove();if(current===d)current=null;}
 close.onclick=()=>d.close();d.addEventListener('close',cleanup,{once:true});
 function render(animate=false){
  const event=events[pointer];overlay.replaceChildren();
  prev.disabled=pointer===0;next.disabled=pointer>=events.length-1&&nextPage===null;play.disabled=!events.length||(events.length<2&&nextPage===null);
  range.max=String(Math.max(0,events.length-1));range.value=String(pointer);
  if(!event){boardView.reset();overlay.append(el('p','Nenhum registro disponível.'));return;}
  const text=el('div');text.style.cssText='text-align:left';text.append(el('small',new Date(event.occurredAt).toLocaleTimeString('pt-BR')+' · '+(pointer+1)+'/'+events.length),el('h3',heading(event)));
  if(event.actorName)text.append(el('p',event.actorName));
  if(event.itemName)text.append(el('p',event.itemName));
  if(event.action)text.append(el('small',({attack:'Ataque',damage:'Dano',healing:'Cura',heal:'Cura',spell:'Magia',usage:'Ação',save:'Salvamento',check:'Teste',skill:'Perícia'})[event.action]??event.action));
  if(event.visualUnavailable)text.append(el('small','Detalhes gráficos expirados ou não gravados.'));
  if(event.round!=null||event.turn!=null)text.append(el('p',[event.round!=null?'Rodada '+event.round:'',event.turn!=null?'Turno '+(event.turn+1):''].filter(Boolean).join(' | ')));
  if(event.rolls)text.append(el('p',event.rolls.map(r=>(r.formula??'Dado')+' = '+r.total).join(' · ')));
  if(event.kind==='resource')text.append(el('p',event.snapshot?'Estado final: '+event.after:(event.before??'—')+' → '+(event.after??'—')));
  if(!cache||cache.index>pointer||cache.source!==events)cache={source:events,index:-1,board:null};
  cache.board=sceneAt(events,pointer,cache.board,cache.index+1);cache.index=pointer;const board=cache.board;const mapped=boardView.paint(board,event,access,animate,Number(speed.value));
  caption.textContent=(board.name??event.sceneName??'Cena')+(mapped?' • mapa original gravado':access==='narrator'?' • mapa não registrado':' • visão limitada do participante');
  overlay.append(text);
 }
 function refreshPaging(){range.max=String(Math.max(0,events.length-1));more.hidden=nextPage===null;more.disabled=Boolean(fetchPromise);next.disabled=pointer>=events.length-1&&nextPage===null;play.disabled=!events.length||(events.length<2&&nextPage===null);status.textContent=events.length+' registros carregados · '+(access==='narrator'?'Visão do narrador':'Visão do participante')+(nextPage!==null?' · Há mais registros':'')+(nextPage===null&&(!events.some(e=>e.type==='TOKEN_MOVED')||!events.some(e=>e.type==='DICE_ROLLED'))?' · Registros incompletos de movimentos ou dados':'');}
 function fetchMore(){
  if(nextPage===null||!loadedId)return Promise.resolve(false);if(fetchPromise)return fetchPromise;
  const generation=requestVersion, page=nextPage;
  const task=(async()=>{try{const meta=await get('/nimrod/sessions/'+encodeURIComponent(loadedId)+'/replay?page='+page,controller.signal);if(generation!==requestVersion)return false;
    if(meta.access!==access||!Array.isArray(meta.events)||!(meta.next===null||Number.isInteger(meta.next)&&meta.next>page))throw Error('Paginação de replay inválida.');
    events.push(...meta.events);nextPage=meta.next;return true;
   }catch(error){if(generation===requestVersion){stop();status.textContent=error.message;}return false;}finally{if(generation===requestVersion){fetchPromise=null;more.disabled=false;}}})();fetchPromise=task;more.disabled=true;return task.then(ok=>{if(ok&&generation===requestVersion)refreshPaging();return ok;});
 }
 more.onclick=()=>void fetchMore();
 function advance(){
  if(!playing)return;
  const last=pointer>=events.length-1;
  if(last&&nextPage!==null){const generation=requestVersion;void fetchMore().then(ok=>{if(!ok||generation!==requestVersion||!playing)return;advance();});return;}
  if(nextPage!==null&&events.length-pointer<40)void fetchMore();
  const moveDuration=native?nativeMovementDuration(events[pointer],speed.value):movementDuration(speed.value);
  const delay=last?(['TOKEN_MOVED','SEQUENCER_EFFECT'].includes(events[pointer]?.type)?moveDuration+180:600):
   Math.max(['TOKEN_MOVED','SEQUENCER_EFFECT'].includes(events[pointer].type)?moveDuration+180:360,Math.min(2600,new Date(events[pointer+1].occurredAt)-new Date(events[pointer].occurredAt))/Number(speed.value));
  const wait=remaining??delay;remaining=null;deadline=performance.now()+wait;
  timer=setTimeout(()=>{timer=null;if(last){finished=true;stop();return;}pointer++;render(true);advance();},wait);
 }
 function seek(i){stop();remaining=null;pointer=Math.max(0,Math.min(events.length-1,i));finished=pointer>=events.length-1&&nextPage===null;render();}
 range.oninput=()=>seek(Number(range.value));prev.onclick=()=>seek(pointer-1);next.onclick=async()=>{if(pointer>=events.length-1&&nextPage!==null)await fetchMore();seek(pointer+1);};
 play.onclick=()=>{if(playing){stop();return;}if(finished){pointer=0;finished=false;remaining=null;render();}boardView.resume();playing=true;play.textContent='Pausar';advance();};
 // Speed changes apply to the next event to avoid cutting a movement in progress.
 speed.onchange=()=>{};
 load.onclick=async()=>{
  stop();const generation=++requestVersion;loadedId=chooser.value;nextPage=null;fetchPromise=null;events=[];cache=null;pointer=0;finished=false;remaining=null;boardView.reset();render();
  status.textContent='Carregando registros.';load.disabled=true;
  try{
   const meta=await get('/nimrod/sessions/'+encodeURIComponent(loadedId)+'/replay?page=0',controller.signal);
   if(generation!==requestVersion)return;
   if(!Array.isArray(meta.events)||!(meta.next===null||Number.isInteger(meta.next)&&meta.next>0))throw Error('Paginação de replay inválida.');
   events=meta.events;access=meta.access;nextPage=meta.next;
   while(!events.length&&nextPage!==null){if(!await fetchMore()||generation!==requestVersion)return;}
   refreshPaging();render();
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
