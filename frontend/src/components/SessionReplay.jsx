import { useEffect, useMemo, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, RotateCcw, Dices, Footprints } from 'lucide-react';
import { Modal, Button, StatePanel } from './ui.jsx';
import { api } from '../lib/api.js';
import '../styles/session-replay.css';

const LABEL={
 TABLE_SELECTED:'Mesa confirmada',TABLE_RELEASED:'Mesa liberada',SESSION_STARTED:'Sessão iniciada',SESSION_ENDED:'Sessão encerrada',
 PLAYER_CONNECTED:'Jogador entrou',PLAYER_DISCONNECTED:'Jogador saiu',PLAYER_RECONNECTED:'Jogador reconectou',
 ATTENDANCE_CONFIRMED:'Presença confirmada',SCENE_CHANGED:'Cena alterada',PLAYER_VIEWED_SCENE:'Cena visualizada',
 SCENE_SNAPSHOT:'Posições da cena registradas',TOKEN_APPEARED:'Token apareceu',TOKEN_REMOVED:'Token removido',TOKEN_MOVED:'Token se moveu',DICE_ROLLED:'Rolagem de dados',
 COMBAT_STARTED:'Combate iniciado',COMBAT_ENDED:'Combate encerrado',COMBAT_ENTERED:'Entrou no combate',COMBAT_EXITED:'Saiu do combate',
 COMBAT_ROUND_CHANGED:'Nova rodada',COMBAT_TURN_CHANGED:'Mudança de turno',COMBAT_DEFEATED:'Derrotado',
 hp:'Pontos de vida',gold:'Ouro',xp:'Experiência',item:'Item',spell_slot:'Espaço de magia',potion:'Poção'
};
const title=e=>LABEL[e.type]??e.type?.replaceAll('_',' ')??'Evento';
const time=e=>new Date(e.occurredAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
const detail=e=>e.kind==='resource'
 ? (e.snapshot?`Estado registrado: ${e.after??'—'}`:`${e.before??'—'} → ${e.after??'—'} (${e.delta>0?'+':''}${e.delta??'—'})`)
 : e.rolls?.map(r=>`${r.formula||'Dado'} = ${r.total}`).join(' · ')
 ?? (e.from&&e.to?`(${e.from.x}, ${e.from.y}) → (${e.to.x}, ${e.to.y})`:[e.sceneName,e.round!=null?'Rodada '+e.round:null,e.turn!=null?'Turno '+e.turn:null].filter(Boolean).join(' · '));

function MovementView({event}){
 if(!event?.from||!event?.to)return null;
 const {from,to}=event;const dx=to.x-from.x,dy=to.y-from.y;
 const scale=50/Math.max(Math.abs(dx),Math.abs(dy),1),x=100+dx*scale,y=65+dy*scale;
 return <svg viewBox="0 0 200 130" role="img" aria-label="Deslocamento registrado, representação esquemática" className="replay-map">
 <defs><pattern id="rgrid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" fill="none" stroke="currentColor" opacity=".15"/></pattern></defs>
 <rect width="200" height="130" fill="url(#rgrid)"/><line x1="100" y1="65" x2={x} y2={y} stroke="#bd9b51" strokeWidth="3" strokeDasharray="4 4"/><circle cx="100" cy="65" r="6" fill="none" stroke="#bd9b51"/><circle cx={x} cy={y} r="7" fill="#bd9b51"/>
 </svg>;
}
function boardState(events,index){
 let scene=null,name=null,tokens=new Map(),partial=false;
 for(let i=0;i<=index;i++){
  const e=events[i];if(!e)continue;
  if(e.type==='SCENE_CHANGED'||e.type==='SCENE_SNAPSHOT'){
   if(e.sceneId!==scene||e.type==='SCENE_SNAPSHOT')tokens=new Map();
   scene=e.sceneId;name=e.sceneName;partial=e.partial===true;
   for(const t of e.tokens??[])tokens.set(t.id,t);
  }else if(e.sceneId&&e.sceneId===scene&&e.tokenId){
   if(e.type==='TOKEN_REMOVED')tokens.delete(e.tokenId);
   if((e.type==='TOKEN_APPEARED'&&e.position)||(e.type==='TOKEN_MOVED'&&e.to)){
    const old=tokens.get(e.tokenId);
    tokens.set(e.tokenId,{id:e.tokenId,actorName:e.actorName??old?.actorName,position:e.to??e.position,hidden:e.hidden??old?.hidden});
   }
  }
 }
 return {scene,name,tokens:[...tokens.values()],partial};
}
function SceneBoard({board,event}){
 const tokens=board.tokens;if(!tokens.length)return null;
 const coords=tokens.map(t=>t.position);
 if(event?.sceneId===board.scene&&event.from)coords.push(event.from,event.to);
 const xs=coords.map(p=>p.x),ys=coords.map(p=>p.y);
 const minX=Math.min(...xs)-100,minY=Math.min(...ys)-100,maxX=Math.max(...xs)+100,maxY=Math.max(...ys)+100;
 return <div className="replay-board"><p>{board.name??'Cena'} · {tokens.length} tokens conhecidos{board.partial?' (parcial)':''}</p>
 <svg viewBox={minX+' '+minY+' '+(maxX-minX)+' '+(maxY-minY)} role="img" aria-label="Posições registradas da cena, mapa esquemático" className="replay-map">
 <defs><pattern id="scene-grid" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M100 0H0V100" fill="none" stroke="currentColor" opacity=".25" strokeWidth="3"/></pattern></defs>
 <rect x={minX} y={minY} width={maxX-minX} height={maxY-minY} fill="url(#scene-grid)"/>
 {event?.sceneId===board.scene&&event.from&&event.to&&<line x1={event.from.x} y1={event.from.y} x2={event.to.x} y2={event.to.y} stroke="#bd9b51" strokeWidth="6" strokeDasharray="10 10"/>}
 {tokens.map((t,i)=><g key={t.id}><title>{t.actorName??'Token'}{t.hidden?' (oculto)':''}</title><circle cx={t.position.x} cy={t.position.y} r={26} stroke="#d8c79c" strokeWidth="3" fill={t.hidden?'#555':'#bd9b51'}/><text x={t.position.x} y={t.position.y+7} textAnchor="middle" fontSize="23" fill="#111">{i+1}</text></g>)}
 </svg><div className="replay-token-legend">{tokens.map((t,i)=><span key={t.id}>{i+1}. {t.actorName??'Token'}{t.hidden?' (oculto)':''}</span>)}</div>
 </div>;
}
export default function SessionReplay({session,onClose}){
 const [result,setResult]=useState(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 const [index,setIndex]=useState(0),[playing,setPlaying]=useState(false),[speed,setSpeed]=useState(1);
 useEffect(()=>{
  let cancelled=false;
  async function load(){
   try{
    let next=0,all=[],meta;while(next!==null){
     const data=await api.get('/sessions/'+session.id+'/replay?page='+next);
     if(cancelled)return;meta=data;all.push(...data.events);next=data.next;
     if(all.length>=10000 && next!==null){meta={...meta,partial:true};break;}
    }
    if(!cancelled)setResult({...meta,events:all});
   }catch(e){if(!cancelled)setError(e.message);}
  }
  load();return()=>{cancelled=true;};
 },[session.id,attempt]);
 const events=useMemo(()=>result?.events??[],[result]);
 useEffect(()=>{
  if(!playing||index>=events.length-1)return;
  // Real time retained in labels; long inactive intervals are compressed.
  const gap=new Date(events[index+1].occurredAt)-new Date(events[index].occurredAt);
  const timer=setTimeout(()=>{setIndex(i=>i+1);if(index+1===events.length-1)setPlaying(false);},Math.max(360,Math.min(2600,gap))/speed);
  return()=>clearTimeout(timer);
 },[playing,index,events,speed]);
 const event=events[index];
 const board=useMemo(()=>boardState(events,index),[events,index]);
 const counts=useMemo(()=>({moves:events.filter(e=>e.type==='TOKEN_MOVED').length,rolls:events.reduce((n,e)=>n+(e.rolls?.length??0),0)}),[events]);
 function seek(value){setPlaying(false);setIndex(value);}
 return <Modal wide title={'Replay · '+session.title} onClose={onClose}>
  {error?<StatePanel kind="error" title="Não foi possível carregar o replay" action={<Button onClick={()=>{setError('');setAttempt(a=>a+1);}}>Tentar novamente</Button>}>{error}</StatePanel>:!result?<p role="status">Carregando registros da sessão…</p>:<>
   <div className="replay-summary"><span>SESSÃO {result.session.number??'—'}</span><span>{events.length} registros disponíveis</span><span>{result.access==='narrator'?'Visão do narrador':'Visão do participante'}</span></div>
   <p className="replay-note">Reprodução dos registros reais, sem alterar a campanha. Intervalos longos são abreviados; o horário original aparece em cada evento. {result.partial?'Exibição limitada aos primeiros 10.000 eventos. ':''}{result.access==='participant'?'Apenas registros próprios, eventos gerais e dados públicos. ':''}{!counts.moves||!counts.rolls?'Alguns movimentos ou rolagens não foram registrados nesta sessão. Não são reconstruídos.':''}</p>
   {event?<><div className="replay-stage" key={event.id}>
    <div className="replay-kicker">{time(event)} · {index+1}/{events.length}</div>
    {event.rolls?<Dices size={36}/>:event.from?<Footprints size={36}/>:null}
    <h3>{title(event)}</h3>{event.actorName&&<p className="replay-actor">{event.actorName}</p>}
    <p>{detail(event)||'Registro da sessão'}</p>{result.access==='narrator'&&board.tokens.length?<SceneBoard board={board} event={event}/>:<MovementView event={event}/>}
   </div>
   <label className="replay-seek">Linha do tempo <input type="range" min="0" max={events.length-1} value={index} onChange={e=>seek(Number(e.target.value))}/></label>
   <div className="replay-controls"><Button onClick={()=>seek(0)} aria-label="Reiniciar"><RotateCcw size={18}/></Button><Button onClick={()=>seek(Math.max(0,index-1))} disabled={index===0} aria-label="Evento anterior"><SkipBack size={18}/></Button>
    <Button variant="primary" onClick={()=>{if(playing)setPlaying(false);else{if(index===events.length-1)setIndex(0);setPlaying(events.length>1);}}}>{playing?<Pause size={18}/>:<Play size={18}/>} {playing?'Pausar':'Reproduzir'}</Button>
    <Button onClick={()=>seek(Math.min(events.length-1,index+1))} disabled={index===events.length-1} aria-label="Próximo evento"><SkipForward size={18}/></Button><label>Velocidade <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.5,1,2,4].map(s=><option key={s} value={s}>{s}x</option>)}</select></label></div>
   <ol className="replay-timeline" aria-label="Registros cronológicos">{events.map((e,i)=><li key={e.id}><button type="button" aria-current={i===index?'step':undefined} onClick={()=>seek(i)}><time>{time(e)}</time><span>{title(e)}{e.actorName?' · '+e.actorName:''}</span></button></li>)}</ol>
   </>:<StatePanel title="Nenhum evento disponível">Não há registros desta sessão para esta visão.</StatePanel>}
  </>}
 </Modal>;
}
