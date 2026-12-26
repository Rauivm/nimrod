import { useEffect, useId, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Check, Feather, Flag, LockKeyhole, PenLine, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { Button, LoadingCards, StatePanel } from '../components/ui.jsx';
import '../styles/diary.css';

const day = new Intl.DateTimeFormat('pt-BR', {dateStyle:'long',timeZone:'America/Sao_Paulo'});

function RecordedDate({ value }) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Data não registrada';
  return <time dateTime={value}>{day.format(new Date(value))}</time>;
}

function Landscape() {
  return <svg className="diary-landscape" aria-hidden="true" viewBox="0 0 460 200" preserveAspectRatio="xMaxYMax slice">
    <g stroke="#f3cc8e" fill="none" transform="translate(322 94)">
      <circle r="61" opacity=".45"/><circle r="67" opacity=".25"/>
      {Array.from({length:32}, (_,i) =>
        <path key={i} d={i%4 ? 'M0 -55V-59' : 'M0 -49V-70'} transform={'rotate('+i*11.25+')'}/>)}
      <path d="M0 -46 7 -7 42 0 7 7 0 46 -7 7 -42 0 -7 -7Z"/>
      <path d="M0 -46V0L7 -7Z M42 0H0L7 7Z M0 46V0L-7 7Z M-42 0H0L-7 -7Z" fill="#efc781"/>
    </g>
    <g fill="#ffe5af">
      {[[107,73],[167,32],[198,85],[232,56],[401,75],[437,31],[254,108],[89,28]].map(([x,y])=>
        <path key={x} transform={'translate('+x+' '+y+')'} d="M0 -4 1 -1 4 0 1 1 0 4 -1 1 -4 0 -1 -1Z"/>)}
    </g>
    <path fill="#395163" d="M0 182 110 122 127 127 190 76 232 113 249 109 304 149 340 137 386 99 405 113 460 74V200H0Z"/>
    <path fill="#779094" d="M127 127 190 76 165 109 169 97ZM190 76 214 97 204 95 211 107ZM356 124 386 99 376 117 377 109ZM429 96 460 74 460 91 452 86Z"/>
    <path fill="#203649" d="M0 165 65 153 118 169 204 122 262 161 314 154 394 167 460 125V200H0Z"/>
    <path stroke="#efc781" opacity=".7" fill="none" d="M169 200Q185 176 272 179T304 162Q293 159 313 155"/>
    <g fill="#101f30">{[28,62,82,102,122,139,365,383,402,423,448].map((x,i)=>
      <path key={x} transform={'translate('+x+' 200) scale(' + (.65+(i%4)*.18)+')'} d="M0 -80 -11 -51 -5 -54 -17 -30 -9 -34 -22 -7 -3 -10 -3 0H3V-10L22 -7 9 -34 17 -30 5 -54 11 -51Z"/>)}</g>
  </svg>;
}

function Chronicle({ session, onUpdate }) {
  const { chronicle, canWrite } = session;
  const [editing,setEditing] = useState(false);
  const [text,setText] = useState(chronicle?.text ?? '');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const field = useId();
  const published = Boolean(chronicle?.publishedAt);
  const save = async action => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.post('/sessions/'+session.id+'/chronicle',{
        action,revision:chronicle?.revision ?? 0,...(action==='draft' ? {text} : {}),
      });
      await onUpdate();
      setEditing(false);
      setNotice({draft:'Rascunho salvo.', publish:'Crônica publicada.', withdraw:'Publicação retirada. O texto voltou a ser um rascunho.'}[action]);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return <div className="diary-story">
    {editing && canWrite && !published ? <form onSubmit={e=>{ e.preventDefault(); void save('draft'); }}>
      <label htmlFor={field}><Feather size={16} aria-hidden="true"/> Crônica da sessão</label>
      <textarea id={field} rows={5} required maxLength={1200} value={text} disabled={busy}
        aria-describedby={field+'-count'} onChange={e=>setText(e.target.value)}/>
      <small id={field+'-count'}>{text.length} de 1.200 caracteres · Rascunho visível só para os mestres desta sessão e o mestre principal.</small>
      <div className="diary-actions">
        <Button type="submit" disabled={busy || !text.trim()}><Check size={15} aria-hidden="true"/>Salvar rascunho</Button>
        <Button disabled={busy} onClick={()=>{setEditing(false);setError('');}}>Cancelar</Button>
      </div>
    </form> : <>
      {chronicle && <div className="diary-text">
        <strong>{published ? <Feather size={16} aria-hidden="true"/> : <LockKeyhole size={16} aria-hidden="true"/>}
          {published ? 'Crônica' : 'Rascunho privado'} · {chronicle.author}
        </strong>
        <p>{chronicle.text}</p>
      </div>}
      {canWrite && <>
        <small>{published ? 'Compartilhada com os participantes confirmados. Retire a publicação para editar.'
          : 'Ao publicar, a mesma crônica aparecerá no Diário de cada personagem com presença confirmada nesta sessão.'}</small>
        <div className="diary-actions">
          {published ? <Button disabled={busy} onClick={()=>save('withdraw')}>Retirar publicação</Button> : <>
            {chronicle && <Button disabled={busy} onClick={()=>save('publish')}>Publicar crônica</Button>}
            <Button disabled={busy} onClick={()=>{setText(chronicle?.text ?? '');setEditing(true);setNotice('');}}>
              <PenLine size={15} aria-hidden="true"/>{chronicle ? 'Editar rascunho' : 'Escrever crônica'}
            </Button>
          </>}
        </div>
      </>}
    </>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}

function Diary({ id }) {
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  const path = '/characters/'+encodeURIComponent(id)+'/diary';
  useEffect(()=>{
    let active=true;
    api.get(path).then(value=>{if (active) setData(value);}).catch(e=>{if (active) setError(e.message);});
    return ()=>{active=false;};
  },[path,retry]);

  if (error) return <StatePanel kind="error" title={error} action={<Link to="/profile">Voltar ao perfil</Link>}>
    <Button onClick={()=>{setError('');setRetry(n=>n+1);}}>Tentar novamente</Button>
  </StatePanel>;
  if (!data) return <LoadingCards/>;
  const {character,sessions} = data;
  const adventures = new Set(sessions.map(s=>s.missionId)).size;
  const count = sessions.filter(s=>s.chronicle?.publishedAt).length;
  const refresh = async () => {
    try { setData(await api.get(path)); }
    catch { setError('Alteração salva. Recarregue para conferir o Diário.'); }
  };

  return <div className="diary-page">
    <Link className="diary-return" to={'/profile/'+character.ownerId}><ArrowLeft size={16} aria-hidden="true"/>Voltar ao perfil</Link>
    <header className="diary-cover">
      <Landscape/>
      <div className="diary-heading">
        <p><BookOpen size={18} aria-hidden="true"/> Diário do Aventureiro</p>
        <h1>{character.name}</h1>
        {character.level && <span>Nível atual {character.level}</span>}
      </div>
    </header>
    <div className="diary-paper">
      <div className="diary-summary">
        <h2>Jornada</h2>
        <p>{adventures} {adventures===1?'aventura':'aventuras'} · {sessions.length} {sessions.length===1?'sessão':'sessões'} · {count} {count===1?'crônica':'crônicas'}</p>
      </div>
      {!sessions.length ? <div className="diary-empty" role="status">
        <BookOpen aria-hidden="true" size={34}/>
        <h3>Ainda não há aventuras registradas</h3>
        <p>Quando uma sessão terminar e a presença desta ficha estiver confirmada, ela aparecerá aqui. A inscrição na missão por si só não entra no Diário.</p>
      </div> :
        <ol className="diary-list" aria-label="Sessões em ordem cronológica">
          {sessions.map(s=><li key={s.id}>
            <article>
              <div className="diary-date"><RecordedDate value={s.startedAt}/>
                {s.levelAtStart && <span>Nível {s.levelAtStart} no início</span>}
              </div>
              <p className="diary-chapter">{s.adventure} {s.number && ' · Sessão '+s.number}</p>
              <h3>{s.title}</h3>
              <p className="diary-company"><Users size={16} aria-hidden="true"/>
                {s.companions.length ? 'Com '+s.companions.join(', ') : 'Sem outros personagens confirmados'}</p>
              {s.finishedAt && <p className="diary-finish"><Flag size={15} aria-hidden="true"/>Missão concluída em <RecordedDate value={s.finishedAt}/></p>}
              {(s.chronicle || s.canWrite) && <Chronicle session={s} onUpdate={refresh}/>}
            </article>
          </li>)}
        </ol>}
      <p className="diary-foot">Sessões encerradas com presença confirmada. Datas no horário de Brasília.</p>
    </div>
  </div>;
}

export default function DiaryPage() {
  const {characterId} = useParams();
  const {user} = useAuth();
  return <Diary key={user.id+'-'+user.role+'-'+characterId} id={characterId}/>;
}
