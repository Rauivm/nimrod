import { TableChooser } from './TableChooser.jsx';
import NotificationCenter from './NotificationCenter.jsx';
import { NotificationProvider } from '../contexts/NotificationContext.jsx';
import { Outlet, NavLink, Link, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { useAuth, roleLabel, isGM } from '../contexts/AuthContext.jsx';
import { useWs } from '../contexts/WsContext.jsx';
import { useExperience } from '../contexts/ExperienceContext.jsx';
import { Sword, Skull, Map, Home, Wifi, WifiOff, ExternalLink, Pencil, UserCircle, BookOpen, Calendar, Compass, Gamepad2, Menu, X, Bell, Shield, ChevronDown } from 'lucide-react';
import EditDisplayNameModal from './EditDisplayNameModal.jsx';
import { useFoundryLaunch } from '../hooks/useFoundryLaunch.js';
import { Button, useToast } from './ui.jsx';
import BrandSeal from './BrandSeal.jsx';
import ElementThemePicker, { ElementIcon } from './ElementThemePicker.jsx';
import { useElementTheme } from '../contexts/ElementThemeContext.jsx';
import '../styles/layout.css';
import '../styles/paper-shell.css';
import { hubConfig } from '../features/social-hub/config/hubConfig';

const primaryItems = [
  { to: '/', label: 'Início', icon: Home, mode: 'classic', end: true },
  { to: '/missions', label: 'Missões', icon: Sword },
  { to: '/arena', label: 'Arena', icon: Shield, end: true },
  { to: '/calendar', label: 'Calendário', icon: Calendar },
  { to: '/profile', label: 'Personagens', icon: UserCircle },
  { to: hubConfig.routes.html5, label: 'Taverna', icon: Gamepad2, mode: 'game' },
];
const groups = [
  { title: 'Outras aventuras', items: [
    { to: '/sidequests', label: 'Side Quests', icon: Compass },
    { to: '/arena/ranking', label: 'Ranking da Arena', icon: Shield },
    { to: '/lobby', label: 'Source of Mana', icon: Gamepad2, mode: 'game', end: true },
  ] },
  { title: 'O mundo', items: [
    { to: '/maps', label: 'Mapas', icon: Map },
    { to: '/cemetery', label: 'Cemitério', icon: Skull },
    { to: '/patch-notes', label: 'Atualizações', icon: Bell },
  ] },
  { title: 'Sua conta', items: [
    { to: '/foundry-connect', label: 'Conexão com Foundry', icon: Shield },
    { to: '/gm/sessions', label: 'Sessões', icon: BookOpen, gm: true },
  ] },
];

function isCurrentPath(path, item) {
  return item.end ? path === item.to : path === item.to || path.startsWith(`${item.to}/`);
}

export default function Layout() {
  const { user } = useAuth();
  const { connected } = useWs();
  const { mode, chooseMode } = useExperience();
  const { launch, loading, error: launchError } = useFoundryLaunch();
  const notify = useToast();
  useEffect(() => { if (launchError) notify(launchError, 'error'); }, [launchError, notify]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showThemes, setShowThemes] = useState(false);
  const { theme } = useElementTheme();
  const location = useLocation();
  const isClassicHome = location.pathname === '/' && (mode === 'classic' || new URLSearchParams(location.search).get('experience') === 'classic');
  const secondaryRoute = groups.flatMap(group => group.items).some(item => isCurrentPath(location.pathname, item));
  const [moreOpen, setMoreOpen] = useState(secondaryRoute);
  const currentPage = [...primaryItems, ...groups.flatMap(group => group.items)]
    .filter(item => isCurrentPath(location.pathname, item)).at(-1);
  const menuButton = useRef(null);
  const sidebar = useRef(null);
  const restoreMenuFocus = useRef(false);
  const previousPath = useRef(location.pathname);
  useEffect(() => {
    setMenuOpen(false);
    if (groups.flatMap(group => group.items).some(item => isCurrentPath(location.pathname, item))) setMoreOpen(true);
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    const frame = requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [location.pathname]);
  useEffect(() => {
    if (!menuOpen) {
      if (!restoreMenuFocus.current) return;
      restoreMenuFocus.current = false;
      const frame = requestAnimationFrame(() => menuButton.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const menuItems = () => [...sidebar.current.querySelectorAll('button:not(:disabled), a[href], summary')]
      .filter(item => {
        const closedDetails = item.closest('details:not([open])');
        return item.getClientRects().length > 0
          && (!closedDetails || (item.tagName === 'SUMMARY' && item.parentElement === closedDetails));
      });
    // Wait for the drawer's visibility transition before moving focus.
    let focusFrame = requestAnimationFrame(() => {
      focusFrame = requestAnimationFrame(() => menuItems()[0]?.focus({ preventScroll: true }));
    });
    const handleKey = event => {
      if (event.target?.closest?.('dialog') || document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') { restoreMenuFocus.current = true; setMenuOpen(false); }
      if (event.key === 'Tab') {
        const items = menuItems();
        const first = items[0], last = items.at(-1);
        if (!first) return;
        if (!sidebar.current.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
        else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    const handleResize = () => { if (window.innerWidth > 1024) setMenuOpen(false); };
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleResize);
    return () => { cancelAnimationFrame(focusFrame); document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', handleKey); window.removeEventListener('resize', handleResize); };
  }, [menuOpen]);
  const closeMenu = () => { restoreMenuFocus.current = true; setMenuOpen(false); };
  const renderLink = ({ to, label, icon: Icon, mode, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => isActive ? 'app-nav-link active' : 'app-nav-link'} onClick={() => { if (mode) chooseMode(mode); setMenuOpen(false); }}><Icon size={19} aria-hidden="true" /><span>{label}</span></NavLink>;
  return <NotificationProvider key={user?.id}><div className={`app-shell paper-shell${isClassicHome ? ' paper-home' : ''}`}>
    <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
    <header className="app-topbar" inert={menuOpen ? '' : undefined}>
      <button ref={menuButton} className="ui-button ui-button-ghost ui-icon-button mobile-menu-button" aria-label="Abrir navegação" aria-expanded={menuOpen} aria-controls="app-navigation" onClick={() => setMenuOpen(true)}><Menu size={22} /></button>
      <Link className="app-brand" to="/" onClick={() => chooseMode('classic')} aria-label="Nimrod · Comunidade"><BrandSeal /><span>NIMROD<small>O encontro dos elementos</small></span></Link>
      <span className="app-page-label">{currentPage?.label || 'Nosso ponto de encontro'}</span>
      <div className="app-topbar-actions">
        <span className={connected ? 'connection-status is-connected' : 'connection-status'} role="status" title={connected ? 'Atualizações em tempo real conectadas' : 'Reconectando atualizações'}>{connected ? <Wifi size={15} /> : <WifiOff size={15} />}<span>{connected ? 'Ao vivo' : 'Reconectando'}</span></span>
        <NotificationCenter />
        <Button variant="ghost" className="element-trigger" aria-label="Escolher tema elemental" data-tooltip={`Afinidade: ${theme.name}`} onClick={() => setShowThemes(true)}><ElementIcon icon={theme.icon} /><span>{theme.name}</span></Button>
        <Button variant="primary" className="app-foundry" aria-label={isGM(user) ? 'Entrar na mesa · Iniciar aventura' : 'Entrar na mesa · Entrar na aventura'} onClick={launch} disabled={loading}><Sword size={17} /><span className="app-foundry-label">{loading ? 'Abrindo…' : 'Entrar na mesa'}</span><span className="app-foundry-short" aria-hidden="true">{loading ? '…' : 'Entrar'}</span><ExternalLink size={14} /></Button>
      </div>
    </header>
    {menuOpen && <div className="app-menu-backdrop" aria-hidden="true" onClick={closeMenu} />}
    <aside ref={sidebar} id="app-navigation" className={menuOpen ? 'app-sidebar is-open' : 'app-sidebar'} role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen || undefined} aria-label="Navegação principal">
      <div className="app-sidebar-mobile-heading"><strong>Por aqui</strong><Button variant="ghost" className="ui-icon-button" aria-label="Fechar navegação" onClick={closeMenu}><X size={20} /></Button></div>
      <nav aria-label="Menu principal">
        <div className="app-nav-group app-nav-primary">{primaryItems.map(renderLink)}</div>
        <details className="app-nav-more" open={moreOpen} onToggle={event => setMoreOpen(event.currentTarget.open)}>
          <summary><Compass size={19} aria-hidden="true" /><span>Mais do mundo</span><ChevronDown size={16} aria-hidden="true" /></summary>
          {groups.map(group => <div className="app-nav-group" key={group.title}>
            <p>{group.title}</p>{group.items.filter(item => !item.gm || isGM(user)).map(renderLink)}
          </div>)}
        </details>
      </nav>
      {user && <div className="app-account"><span className="app-account-avatar">{(user.displayName || user.name || '?')[0]}</span><div><Link to="/profile">{user.displayName || user.name}</Link><small>{roleLabel(user.role)}</small></div><Button variant="ghost" className="ui-icon-button" aria-label="Editar nome de exibição" onClick={() => setShowEdit(true)}><Pencil size={15} /></Button></div>}
      <p className="app-sidebar-footnote"><span className="element-affinity-mark"><ElementIcon icon={theme.icon} size={14} /></span>{theme.epithet}</p>
    </aside>
    <TableChooser />
    <div className="app-workspace" inert={menuOpen ? '' : undefined}><main id="main-content" className="site-main" tabIndex={-1}><Outlet /></main><footer className="app-footer"><span>NIMROD</span> Um mundo. Infinitas histórias.</footer></div>
    {showEdit && <EditDisplayNameModal onClose={() => setShowEdit(false)} />}
    {showThemes && <ElementThemePicker onClose={() => setShowThemes(false)} />}
  </div></NotificationProvider>;
}
