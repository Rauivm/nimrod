import { Link } from 'react-router-dom';
import { Button, StatePanel } from '../components/ui.jsx';
import { CreateMissionModal } from '../components/CreateMissionModal.jsx';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '../lib/api.js';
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
import { ChevronDown, ChevronUp, Plus, ArrowRight, Sword, UserRound, Coffee } from 'lucide-react';

const POSTS_PAGE_SIZE = 20;
const MISSIONS_PAGE_SIZE = 12;

export default function HomePage() {
  const { chooseMode } = useExperience();
  const { on } = useWs();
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
    setLoadingMissions(true);
    try { const data = await api.get(`/missions?status=OPEN,CLOSED,RUNNING,PAUSED&limit=${MISSIONS_PAGE_SIZE}`); setMissions(data); setMissionsError(''); }
    catch (error) { setMissionsError(error.message); }
    finally { setLoadingMissions(false); }
  }, []);

  useEffect(() => { loadPosts(); loadMissions(); }, [loadPosts, loadMissions]);

  const handlePostDeleted = useCallback(({ postId, parentId }) => {
    if (!parentId) setPosts(prev => prev.filter(p => p.id !== postId));
  }, []);

  useEffect(() => {
    const upsertOpenMission = (mission) => {
      if (!mission?.id) return;
      const visible = ['OPEN', 'CLOSED', 'RUNNING', 'PAUSED'].includes(mission.status);
      setMissions(prev => {
        const idx = prev.findIndex(m => m.id === mission.id);
        if (idx === -1) return visible ? [mission, ...prev] : prev;
        if (!visible) return prev.filter(m => m.id !== mission.id);
        const next = [...prev]; next[idx] = mission; return next;
      });
    };
    const offPostCreated = on('POST_CREATED', (post) => {
      if (!post?.parentId) setPosts(prev => prev.some(p => p.id === post.id) ? prev : [post, ...prev]);
    });
    const offPostDeleted = on('POST_DELETED', handlePostDeleted);
    const hydrate=async ({id})=>{try{upsertOpenMission(await api.get(`/missions/${id}`));}catch{/* Keep current board and retry on next update. */}};
    const offMissionCreated = on('MISSION_CREATED', hydrate);
    const offMissionUpdated = on('MISSION_UPDATED', hydrate);
    const offMissionDeleted = on('MISSION_DELETED', ({ missionId }) => {
      setMissions(prev => prev.filter(m => m.id !== missionId));
    });
    return () => { offPostCreated(); offPostDeleted(); offMissionCreated(); offMissionUpdated(); offMissionDeleted(); };
  }, [on, handlePostDeleted]);

  const handleMissionCreated = useCallback((mission) => {
    if (!mission?.id) return;
    setMissions(prev => {
      const next = prev.filter(m => m.id !== mission.id);
      return ['OPEN','CLOSED','RUNNING','PAUSED'].includes(mission.status) ? [mission, ...next] : next;
    });
  }, []);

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

  return <div className="home-root">
    <header className="home-welcome">
      <div className="home-welcome-copy">
        <p className="home-eyebrow">Nosso ponto de encontro</p>
        <h1>Oi, turma. Bora jogar?</h1>
        <p className="home-intro">As aventuras, os personagens e as conversas da nossa mesa, tudo por aqui.</p>
        <nav className="home-shortcuts" aria-label="Acesso rápido">
          <Link to="/missions"><Sword size={18} aria-hidden="true" />Ver missões</Link>
          <Link to="/profile"><UserRound size={18} aria-hidden="true" />Meus personagens</Link>
          <Link to={hubConfig.routes.html5} onClick={() => chooseMode('game')}><Coffee size={18} aria-hidden="true" />Passar na taverna</Link>
        </nav>
      </div>
      <div className="arena-home-feature"><HomeMapArtwork /><ArenaHomeResults /></div>
    </header>

    <div className="home-main">
      <section className="home-adventures" aria-labelledby="home-adventures-title">
        <div className="home-section-heading">
          <div><h2 id="home-adventures-title">Próximas aventuras</h2><p>Missões e avisos que a turma está preparando.</p></div>
          <Button className="home-create-mission" onClick={() => setShowCreateMission(true)}><Plus size={16} aria-hidden="true" />Nova missão</Button>
        </div>
        {missionsError && <StatePanel kind="error" title="Não foi possível atualizar as missões" action={<Button onClick={loadMissions}>Tentar novamente</Button>}>{missionsError}</StatePanel>}
        {loadingMissions && !missions.length ? <div className="home-missions-loading" role="status"><span className="sr-only">Carregando aventuras…</span><div className="skeleton" /><div className="skeleton" /></div>
          : !missions.length && !missionsError ? <StatePanel title="A próxima aventura ainda está por vir">Quando alguém publicar uma missão ou um aviso, vai aparecer aqui.</StatePanel>
          : <div className="home-mission-list" id="home-mission-list">{visibleMissions.map(mission => <HomeMissionSummary key={mission.id} mission={mission} />)}</div>}
        <div className="home-adventures-footer">
          <Link to="/missions">Ver o mural completo<ArrowRight size={16} aria-hidden="true" /></Link>
          {missions.length > 2 && <Button variant="ghost" aria-expanded={missionsExpanded} aria-controls="home-mission-list" onClick={() => setMissionsExpanded(value => !value)}>
            {missionsExpanded ? <><ChevronUp size={16} aria-hidden="true" />Recolher resumo</> : <><ChevronDown size={16} aria-hidden="true" />Mostrar mais ({missions.length - 2})</>}
          </Button>}
        </div>
      </section>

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
      <CalendarWidget />
      <section className="home-tavern-card" aria-labelledby="home-tavern-title">
        <TavernDoorArtwork />
        <div><h2 id="home-tavern-title">Um lugar na taverna</h2><p>Entre com seu personagem e encontre a turma.</p><Link to={hubConfig.routes.html5} onClick={() => chooseMode('game')}>Entrar na taverna<ArrowRight size={16} aria-hidden="true" /></Link></div>
      </section>
    </aside>
    {showCreateMission && <CreateMissionModal onClose={() => setShowCreateMission(false)} onCreated={handleMissionCreated} />}
  </div>;
}
