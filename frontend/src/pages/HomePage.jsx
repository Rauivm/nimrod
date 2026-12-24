import { Link } from 'react-router-dom';
import { Button, StatePanel } from '../components/ui.jsx';
import { CreateMissionModal } from '../components/CreateMissionModal.jsx';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '../lib/api.js';
import { useNotifications } from '../contexts/NotificationContext.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useWs } from '../contexts/WsContext.jsx';
import { useExperience } from '../contexts/ExperienceContext.jsx';
import { PostCard, PostComposer } from '../components/PostCard.jsx';
import ArenaHomeResults from '../modules/arena/ArenaHomeResults.jsx';
import HomeMissionSummary from '../features/home/HomeMissionSummary.jsx';
import { HomeMapArtwork, TavernDoorArtwork } from '../features/home/HomeArtwork.jsx';
import { hubConfig } from '../features/social-hub/config/hubConfig';
import '../styles/home-paper.css';
import { OnlinePlayersPanel } from '../components/OnlinePlayersPanel.jsx';
import { CalendarWidget } from '../components/CalendarWidget.jsx';
import { ChevronDown, ChevronUp, Plus, ArrowRight, Sword, Swords, UserRound, Coffee, Medal, Bell } from 'lucide-react';

const POSTS_PAGE_SIZE = 20;
const MISSIONS_PAGE_SIZE = 12;

export default function HomePage() {
  const { chooseMode } = useExperience();
  const { on, connected } = useWs();
  const { user } = useAuth();
  const { unread, open } = useNotifications();
  const [highlights, setHighlights] = useState([]);
  useEffect(() => {
    let active = true;
    api.get('/arena/community/highlights').then(rows => {
      if (active && Array.isArray(rows)) setHighlights(rows);
    }).catch(() => { /* Optional widget, independent of the feed. */ });
    return () => { active = false; };
  }, []);
  const missionRequest = useRef(0);
  const [posts, setPosts] = useState([]);
  const postsRef = useRef([]);
  const [missions, setMissions] = useState([]);
  const [postsError, setPostsError] = useState('');
  const [missionsError, setMissionsError] = useState('');
  const [loadingMissions, setLoadingMissions] = useState(true);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [missionsExpanded, setMissionsExpanded] = useState(false);
  const [showCreateMission, setShowCreateMission] = useState(false);

  useEffect(() => { postsRef.current = posts; }, [posts]);

  const loadPosts = useCallback(async ({ append = false } = {}) => {
    append ? setLoadingMorePosts(true) : setLoadingPosts(true);
    const before = append ? postsRef.current.at(-1)?.createdAt : null;
    const url = `/posts?limit=${POSTS_PAGE_SIZE}${before ? `&before=${encodeURIComponent(before)}` : ''}`;
    let data;
    try { data = await api.get(url); setPostsError(''); }
    catch (error) { setPostsError(error.message); setLoadingPosts(false); setLoadingMorePosts(false); return; }
    setHasMorePosts(data.length === POSTS_PAGE_SIZE);
    setPosts(prev => append ? [...prev, ...data.filter(p => !prev.some(existing => existing.id === p.id))] : data);
    append ? setLoadingMorePosts(false) : setLoadingPosts(false);
  }, []);

  const loadMissions = useCallback(async () => {
    const version = ++missionRequest.current;
    setLoadingMissions(true);
    try {
      const rows = await api.get('/missions?view=home&status=OPEN,CLOSED,RUNNING,PAUSED&limit=' + MISSIONS_PAGE_SIZE);
      if (version !== missionRequest.current) return;
      setMissions(rows);
      setMissionsError('');
    } catch (error) {
      if (version === missionRequest.current) setMissionsError(error.message);
    } finally {
      if (version === missionRequest.current) setLoadingMissions(false);
    }
  }, []);

  useEffect(() => { loadPosts(); }, [loadPosts]);
  useEffect(() => {
    // Changes can move a mission across the page boundary. Re-rank on the server.
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(loadMissions, 150);
    };
    const visible = () => { if (document.visibilityState === 'visible') schedule(); };
    const off = ['MISSION_CREATED', 'MISSION_UPDATED', 'MISSION_DELETED'].map(type => on(type, schedule));
    off.push(on('CHARACTER_UPDATED', event => { if (event.userId === user?.id) schedule(); }));
    document.addEventListener('visibilitychange', visible);
    const interval = setInterval(visible, connected ? 300000 : 30000);
    void loadMissions();
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
      off.forEach(fn => fn());
      document.removeEventListener('visibilitychange', visible);
    };
  }, [on, connected, loadMissions, user?.id]);

  const handlePostDeleted = useCallback(({ postId, parentId }) => {
    if (!parentId) setPosts(prev => prev.filter(p => p.id !== postId));
  }, []);

  useEffect(() => {
    const offPostCreated = on('POST_CREATED', (post) => {
      if (!post?.parentId) setPosts(prev => prev.some(p => p.id === post.id) ? prev : [post, ...prev]);
    });
    const offPostDeleted = on('POST_DELETED', handlePostDeleted);
    return () => { offPostCreated(); offPostDeleted(); };
  }, [on, handlePostDeleted]);

  const handlePostCreated = useCallback((post, replaceId, remove = false) => {
    if (remove && replaceId) {
      setPosts(prev => prev.filter(p => p.id !== replaceId));
      return;
    }
    if (!post?.id) return;
    setPosts(prev => {
      const withoutPrior = prev.filter(p => p.id !== post.id && p.id !== replaceId);
      return [post, ...withoutPrior];
    });
  }, []);

  const visibleMissions = useMemo(
    () => missionsExpanded ? missions : missions.slice(0, 2),
    [missions, missionsExpanded],
  );

  const next = missions.find(m => m.confirmed && (m.status === 'RUNNING' || Date.parse(m.datetime) >= Date.now()));
  const recommended = missions.find(m => m.recommended_character);
  const participant = next?.participants?.find(p => p.userId === user?.id && p.characterId);
  const playerName = user?.displayName || user?.name || 'aventureiro';

  return <div className="home-root">
    <header className="home-welcome">
      <div className="home-welcome-copy">
        <div className="home-day-heading">
          <p className="home-eyebrow">Seu diário de aventuras</p>
          {unread > 0 && <button onClick={() => open('unread')}><Bell size={13} aria-hidden="true" />
            {unread === 1 ? '1 aviso não lido' : unread + ' avisos não lidos'}
          </button>}
        </div>
        <h1>Olá, {playerName}!</h1>
        {next ? <p className="home-intro">
          {next.status === 'RUNNING' ? 'Mesa em andamento' : 'Sua próxima mesa'} · <Link to={'/missions#mission-' + next.id}>{next.title}</Link>
          {next.status !== 'RUNNING' && <time dateTime={next.datetime}>{new Date(next.datetime).toLocaleString('pt-BR', {
            weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
          })} (Brasília)</time>}
          {(next.gm_id === user?.id || participant) && <span className="home-seat">{next.gm_id === user?.id
            ? 'Você narra esta aventura' : [participant.characterName, participant.level != null && 'Nível ' + participant.level].filter(Boolean).join(' · ')}</span>}
        </p> : recommended ? <p className="home-intro">
          Há uma vaga para {recommended.recommended_character} em <Link to={'/missions#mission-' + recommended.id}>{recommended.title}</Link>.
        </p> : <p className="home-intro">Confira as aventuras da turma ou passe na taverna para combinar a próxima mesa.</p>}
        <nav className="home-shortcuts" aria-label="Acesso rápido">
          <Link to="/missions"><Sword size={18} aria-hidden="true" />Ver missões</Link>
          <Link to="/arena?daily=1"><Swords size={18} aria-hidden="true" />Desafio diário da Arena</Link>
          <Link to="/profile"><UserRound size={18} aria-hidden="true" />Meus personagens</Link>
          <Link to={hubConfig.routes.html5} onClick={() => chooseMode('game')}><Coffee size={18} aria-hidden="true" />Passar na taverna</Link>
        </nav>
      </div>
      <HomeMapArtwork />
    </header>

    <div className="home-main">
      <section className="home-adventures" aria-labelledby="home-adventures-title">
        <div className="home-section-heading">
          <div><h2 id="home-adventures-title">Próximas aventuras</h2><p>Suas mesas primeiro, depois as oportunidades para seus personagens.</p></div>
          <Button className="home-create-mission" onClick={() => setShowCreateMission(true)}><Plus size={16} aria-hidden="true" />Nova missão</Button>
        </div>
        {missionsError && <StatePanel kind="error" title="Não foi possível atualizar as missões" action={<Button onClick={loadMissions}>Tentar novamente</Button>}>{missionsError}</StatePanel>}
        {loadingMissions && !missions.length ? <div className="home-missions-loading" role="status"><span className="sr-only">Carregando aventuras…</span><div className="skeleton" /><div className="skeleton" /></div>
          : !missions.length && !missionsError ? <StatePanel title="A próxima aventura ainda está por vir">Quando alguém publicar uma missão ou um aviso, vai aparecer aqui.</StatePanel>
          : <div className="home-mission-list" id="home-mission-list">{visibleMissions.map(mission => <HomeMissionSummary key={mission.id} mission={mission} userId={user?.id} />)}</div>}
        <div className="home-adventures-footer">
          <Link to="/missions">Ver o mural completo<ArrowRight size={16} aria-hidden="true" /></Link>
          {missions.length > 2 && <Button variant="ghost" aria-expanded={missionsExpanded} aria-controls="home-mission-list" onClick={() => setMissionsExpanded(value => !value)}>
            {missionsExpanded ? <><ChevronUp size={16} aria-hidden="true" />Recolher resumo</> : <><ChevronDown size={16} aria-hidden="true" />Mostrar mais ({missions.length - 2})</>}
          </Button>}
        </div>
      </section>

      <ArenaHomeResults />

      <section className="home-conversations" aria-labelledby="home-conversations-title">
        <div className="home-section-heading"><div><h2 id="home-conversations-title">O que rolou por aqui</h2><p>Histórias da sessão, ideias soltas ou só um oi pra turma.</p></div></div>
        <PostComposer onPost={handlePostCreated} placeholder="Conta pra turma…" />
        {postsError && <StatePanel kind="error" title="Não foi possível atualizar a comunidade" action={<Button onClick={() => loadPosts()}>Tentar novamente</Button>}>{postsError}</StatePanel>}
        <div className="home-posts">
          {loadingPosts ? <div className="home-posts-loading" role="status"><span className="sr-only">Carregando conversas…</span>{[1, 2, 3].map(i => <div key={i} className="skeleton" />)}</div>
            : !posts.length && !postsError ? <StatePanel title="A turma ainda não puxou assunto">Conta como foi a última sessão ou chama o pessoal para a próxima.</StatePanel>
            : posts.map(post => <PostCard key={post.id} post={post} onDeleted={handlePostDeleted} />)}
        </div>
        {!loadingPosts && hasMorePosts && <Button className="home-load-more" onClick={() => loadPosts({ append: true })} disabled={loadingMorePosts}>{loadingMorePosts ? 'Carregando…' : 'Ver conversas anteriores'}</Button>}
      </section>
    </div>

    <aside className="home-sidebar" aria-label="Por aqui no Nimrod">
      <OnlinePlayersPanel title="Quem está por aqui" />
      {highlights.length > 0 && <section className="home-honors" aria-labelledby="home-honors-title">
        <h2 id="home-honors-title">Conquistas da turma</h2>
        <ul>{highlights.map(h => <li key={h.userId}>
          <Medal size={22} aria-hidden="true" />
          <div><Link to={'/profile/' + h.userId}>{h.character}</Link><span>{h.name}</span></div>
          <time dateTime={h.earnedAt}>{new Date(h.earnedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', timeZone: 'America/Sao_Paulo' })}</time>
        </li>)}</ul>
      </section>}
      <CalendarWidget />
      <section className="home-tavern-card" aria-labelledby="home-tavern-title">
        <TavernDoorArtwork />
        <div><h2 id="home-tavern-title">Um lugar na taverna</h2><p>Entre com seu personagem e encontre a turma.</p><Link to={hubConfig.routes.html5} onClick={() => chooseMode('game')}>Entrar na taverna<ArrowRight size={16} aria-hidden="true" /></Link></div>
      </section>
    </aside>
    {showCreateMission && <CreateMissionModal onClose={() => setShowCreateMission(false)} onCreated={loadMissions} />}
  </div>;
}
