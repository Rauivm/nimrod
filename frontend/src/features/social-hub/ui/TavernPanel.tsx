import { useEffect, useRef, useState } from 'react';
import { Beer, ChevronRight, Club, Dices, Hand, HandHeart, Laugh, MessagesSquare, Send, X } from 'lucide-react';
import { tavernMap } from '../world/tavernMap';
import type { InteractionId } from '../world/tavernMap';
import type { RoomState, Game, Table } from '../multiplayer/protocol';
import type { HubRoom } from '../multiplayer/HubRoom';

interface Props {
  state: RoomState;
  room: HubRoom;
  table: Table | null;
  approach: (id: InteractionId) => void;
  close: () => void;
}
const games = [
  {id:'dice',title:'Duelo de dados',icon:Dices,rule:'Cada pessoa lança dois dados. Ganha a maior soma.'},
  {id:'cards',title:'Carta alta',icon:Club,rule:'Cada pessoa vira uma carta. Ás é a maior. Naipes não desempatam.'},
] as const;
const emotes = [
  ['wave','Acenar',Hand], ['toast','Brindar',Beer], ['laugh','Rir',Laugh], ['clap','Aplaudir',HandHeart],
] as const;

function HandValue({hand, table}:{hand:number[]; table:Table}) {
  if (table==='dice') return <span className="tap-dice" role="img" aria-label={hand.join(' + ')+' = '+(hand[0]+hand[1])}>
    {hand.map((value,i)=><span key={i} aria-hidden="true">{'⚀⚁⚂⚃⚄⚅'[value-1]}</span>)}<b>{hand[0]+hand[1]}</b>
  </span>;
  const rank=['2','3','4','5','6','7','8','9','10','J','Q','K','A'][hand[0]%13], suit=Math.floor(hand[0]/13);
  return <span className={'tap-card'+(suit===1||suit===2?' red':'')} role="img"
    aria-label={rank+' de '+['espadas','copas','ouros','paus'][suit]}>{rank} {'♠♥♦♣'[suit]}</span>;
}

function GameBoard({state,room,table,close}:Props & {table:Table}) {
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{ heading.current?.focus({preventScroll:true});
    heading.current?.parentElement?.parentElement?.scrollIntoView({block:'nearest'}); },[table]);
  const game=state.games?.find(g=>g.table===table);
  const self=state.selfId!;
  const seated=game?.seats.includes(self);
  const name=(id:string)=>id==='house'?'Nara · NPC':id===self?'Você':state.players.find(p=>p.id===id)?.name??'Visitante';
  const {title,rule,icon:Icon}=games.find(g=>g.id===table)!;
  const play=(act:Parameters<HubRoom['table']>[1])=>room.table(table,act,game?.id??null);
  const exit=()=>{if(seated)play('leave'); close();};
  const result=game?.result;
  const waiting=game?.seats.length===1;
  const turn=game?.ready.includes(self);
  const decision=result ? result.winner===null?'Empate!':result.winner===self?'Você venceu!':name(result.winner)+' venceu!'
    : waiting ? seated?'Esperando alguém se juntar…':'Há um lugar livre.'
    : !seated ? 'Mesa ocupada.' : turn?'Esperando a outra jogada…':'Sua vez de jogar.';
  return <section className="tap-game" aria-labelledby="game-title" onKeyDown={e=>{if(e.key==='Escape')exit();}}>
    <header><h3 id="game-title" tabIndex={-1} ref={heading}><Icon aria-hidden="true" size={22}/>{title}</h3>
      <button onClick={exit} aria-label={seated?'Sair da mesa':'Fechar mesa'}><X size={18}/></button></header>
    <p>{rule}</p>
    {!game ? <div className="tap-actions">
      <button className="tap-main" onClick={()=>play('open')}>Abrir para a turma</button>
      <button onClick={()=>play('solo')}>Jogar com Nara · NPC</button>
    </div> : <>
      <div className="tap-felt">
        {Array.from({length:2},(_,i)=>{
          const id=game.seats[i];
          return <div key={i}>
            <strong>{id?name(id):'Lugar livre'}</strong>
            {result?<HandValue table={table} hand={result.hands[i]}/>:<span>{!id?'＋':game.ready.includes(id)?'Pronto ✓':table==='dice'?'⚄ ⚂':'♠'}</span>}
          </div>;
        })}
      </div>
      <div className="tap-decision"><strong role="status">{decision}</strong><span>{game.seconds}s</span></div>
      <div className="tap-actions">
        {waiting && !seated && <button className="tap-main" onClick={()=>play('join')}>Sentar à mesa</button>}
        {seated && !waiting && !result && <button className="tap-main" disabled={turn} onClick={()=>play('play')}>{table==='dice'?'Lançar dados':'Virar carta'}</button>}
        {seated && result && <button className="tap-main" disabled={game.again.includes(self)} onClick={()=>play('again')}>
          {game.again.includes(self)?'Aguardando revanche…':game.again.length?'Aceitar revanche':'Jogar de novo'}</button>}
        {seated && <button onClick={exit}>Levantar</button>}
      </div>
    </>}
    <small>Sem apostas. A mesa fecha ao sair, ficar ausente ou esgotar o tempo.</small>
  </section>;
}

function Chat({state,room}:Pick<Props,'state'|'room'>) {
  const [draft,setDraft]=useState('');
  const log=useRef<HTMLDivElement>(null);
  const self=state.players.find(p=>p.id===state.selfId)!;
  const count=state.players.filter(p=>p!==self && p.presence==='online' &&
    Math.hypot(p.position.x-self.position.x,p.position.y-self.position.y)<=tavernMap.chatRadius).length;
  useEffect(()=>{if(log.current) log.current.scrollTop=log.current.scrollHeight;},[state.lines]);
  return <section className="tap-chat" aria-labelledby="chat-title">
    <header><h3 id="chat-title"><MessagesSquare size={19} aria-hidden="true"/>Conversa local</h3><small>{count} por perto</small></header>
    <div className="tap-log" role="log" aria-label="Falas próximas" tabIndex={0} ref={log}>
      {!state.lines?.length && <p>Só quem estiver a até {tavernMap.chatRadius} casas ouve. Acene para fazer amizade!</p>}
      {state.lines?.map(line=><p key={line.id} className={line.emote?'tap-emote':''}>
        <b>{line.sender===state.selfId?'Você':line.name}</b>{line.emote?' ': ' · '}{line.text}</p>)}
    </div>
    <div className="tap-emotes">{emotes.map(([key,label,Icon])=>
      <button key={key} type="button" onClick={()=>room.emote(key)}><Icon size={17} aria-hidden="true"/>{label}</button>)}</div>
    <form onSubmit={e=>{e.preventDefault();if(draft.trim() && room.say(draft.trim()))setDraft('');}}>
      <input aria-label="Mensagem para quem está perto" maxLength={180} placeholder="Fale com quem está perto…" autoComplete="off"
        value={draft} onChange={e=>setDraft(e.target.value)}/>
      <button type="submit" aria-label="Enviar mensagem" disabled={!draft.trim()} className="tap-main"><Send size={18}/></button>
    </form>
  </section>;
}

function availability(g:Game|undefined,state:RoomState) {
  if(!g)return 'Mesa livre';
  if(g.seats.length===2)return 'Em jogo';
  return (state.players.find(p=>p.id===g.seats[0])?.name??'Visitante')+' espera companhia';
}

export function TavernPanel(props:Props) {
  const {state,table,approach,room}=props;
  if(state.status!=='joined')return null;
  return <aside className="tap-panel" aria-label="Convívio da taverna">
    {table?<GameBoard {...props} table={table}/>:<section className="tap-board" aria-labelledby="challenges">
      <h3 id="challenges">Quadro de desafios</h3>
      {games.map(({id,title,icon:Icon})=><button key={id} onClick={()=>approach(id)}>
        <Icon aria-hidden="true" size={23}/><span>{title}<small>{availability(state.games?.find(g=>g.table===id),state)}</small></span>
        <ChevronRight size={17} aria-hidden="true"/></button>)}
      <p>Escolha uma mesa para caminhar até lá. Jogue com a turma ou com Nara, a taverneira.</p>
    </section>}
    {state.feedback && <p role="status" className="tap-warning">{state.feedback}</p>}
    <Chat room={room} state={state}/>
  </aside>;
}
