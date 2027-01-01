import SessionReplay from '../components/SessionReplay.jsx';
import { PageHeader, Modal, StatePanel, Button } from '../components/ui.jsx';
/**
 * pages/SessionsPage.jsx
 *
 * Painel exclusivo para GM_PRINCIPAL e GM.
 * Rota: /gm/sessions
 *
 * Seções:
 *   • Sidebar: lista de sessões com filtros
 *   • Painel central: log de eventos em tempo real
 *   • Drawer lateral: formulário de entrada manual de recurso
 *
 * Funcionalidades:
 *   • Abre/fecha sessão (GM_PRINCIPAL)
 *   • Registra eventos manualmente (GM e GM_PRINCIPAL)
 *   • Filtra log por jogador, tipo de recurso e fonte
 *   • WS: atualização em tempo real via SESSION_EVENT_CREATED
 *   • Edição e cancelamento de eventos (GM_PRINCIPAL, com motivo obrigatório)
 */

import {
  useState, useEffect, useCallback, useRef, useMemo, memo,
} from 'react';
import {
  BookOpen, Plus, X, ChevronDown, ChevronUp,
  Scroll, Coins, Star, Beaker, Zap, Heart, Package,
  Pencil, Trash2, Filter, AlertCircle,
  CheckCircle, Lock, Copy, Check,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth, isGM, isGMPrincipal as isGMPrincipalFn } from '../contexts/AuthContext.jsx';
import { useWs } from '../contexts/WsContext.jsx';

// ─────────────────────────────────────────────────────────────────────────────
// Constantes
// ─────────────────────────────────────────────────────────────────────────────

const RESOURCE_TYPES = [
  { value: 'gold',       label: 'Ouro',          icon: Coins,   color: '#c9a84c' },
  { value: 'xp',         label: 'XP',            icon: Star,    color: '#7fb3e8' },
  { value: 'potion',     label: 'Poção',          icon: Beaker,  color: '#7ecba1' },
  { value: 'spell_slot', label: 'Espaço de Magia',icon: Zap,     color: '#b07fe8' },
  { value: 'item',       label: 'Item',           icon: Package, color: '#d4956a' },
  { value: 'hp',         label: 'HP',             icon: Heart,   color: '#e87f7f' },
  { value: 'custom',     label: 'Personalizado',  icon: Scroll,  color: '#8a9ba8' },
];

const AUDIT_RESOURCE = { value: 'audit', label: 'Auditoria', icon: Scroll, color: '#8a9ba8' };
const FILTER_RESOURCE_TYPES = [...RESOURCE_TYPES, AUDIT_RESOURCE];

const STATUS_LABELS = { open: 'Aberta', closed: 'Encerrada', archived: 'Arquivada' };

const AUDIT_EVENT_LABELS = {
  TABLE_SELECTED: 'Mesa confirmada',
  TABLE_RELEASED: 'Mesa liberada',
  SESSION_STARTED: 'Sessão iniciada',
  SESSION_ENDED: 'Sessão encerrada',
  PLAYER_CONNECTED: 'Jogador entrou na sessão',
  PLAYER_DISCONNECTED: 'Jogador saiu da sessão',
  PLAYER_RECONNECTED: 'Jogador reconectou',
  PLAYER_IDLE: 'Jogador ficou inativo',
  PLAYER_ACTIVE: 'Jogador voltou à atividade',
  PLAYER_HEARTBEAT: 'Sinal de conexão',
  SCENE_CHANGED: 'Cena alterada',
  PLAYER_VIEWED_SCENE: 'Jogador visualizou cena',
  SCENE_SNAPSHOT: 'Posições da cena registradas',
  TOKEN_MOVED: 'Token se moveu',
  DICE_ROLLED: 'Rolagem de dados',
  TOKEN_APPEARED: 'Token apareceu na cena',
  TOKEN_REMOVED: 'Token removido da cena',
  COMBAT_STARTED: 'Combate iniciado',
  COMBAT_ENDED: 'Combate encerrado',
  COMBAT_ENTERED: 'Entrou no combate',
  COMBAT_EXITED: 'Saiu do combate',
  COMBAT_ROUND_CHANGED: 'Rodada do combate alterada',
  COMBAT_TURN_CHANGED: 'Turno do combate alterado',
  COMBAT_DEFEATED: 'Marcado como derrotado',
  ITEM_EQUIPPED: 'Item equipado',
  ITEM_UNEQUIPPED: 'Item desequipado',
  ITEM_IDENTIFIED: 'Item identificado',
  ITEM_ATTUNED: 'Item sintonizado',
  ITEM_UNATTUNED: 'Sintonia removida',
  FEATURE_USED: 'Habilidade usada',
  FEATURE_RECOVERED: 'Habilidade recuperada',
  SPELL_CAST: 'Magia conjurada',
  DEATH_SAVE_SUCCESS: 'Teste contra morte: sucesso',
  DEATH_SAVE_FAILURE: 'Teste contra morte: falha',
  UNCONSCIOUS: 'Personagem inconsciente',
  DEAD: 'Personagem morreu',
  REVIVED: 'Personagem revivido',
  REST_COMPLETED: 'Descanso concluido',
};


// ─────────────────────────────────────────────────────────────────────────────
// Utilitários
// ─────────────────────────────────────────────────────────────────────────────

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
}

function fmtTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function fmtDelta(delta, resourceType) {
  if (delta == null || resourceType === 'audit') {
    return { text: 'log', color: 'var(--text-faint)' };
  }
  const sign  = delta > 0 ? '+' : '';
  const color = delta > 0 ? 'var(--emerald-bright)' : 'var(--crimson-bright)';
  const unit  = resourceType === 'gold' ? ' po' : resourceType === 'xp' ? ' xp' : '';
  return { text: `${sign}${delta}${unit}`, color };
}

function resourceMeta(type) {
  if (type === 'audit') return AUDIT_RESOURCE;
  return RESOURCE_TYPES.find(r => r.value === type) ?? RESOURCE_TYPES[6];
}

function eventTime(event) {
  return new Date(event.occurredAt ?? event.createdAt ?? 0).getTime();
}

function sortEventsDesc(events) {
  return [...events].sort((a, b) => eventTime(b) - eventTime(a) || b.id.localeCompare(a.id));
}

function humanizeAuditType(type) {
  return AUDIT_EVENT_LABELS[type] ?? String(type ?? 'Evento').replace(/_/g, ' ').toLowerCase();
}

function auditDescription(event) {
  const payload = event.payload ?? {};
  if (payload.description) return payload.description;
  const sceneName = payload.sceneName ?? payload.scene_name;
  const itemName = payload.itemName ?? payload.item_name;
  const actorName = payload.actorName ?? payload.actor_name;
  const characterName = payload.characterName ?? payload.character_name;
  if (sceneName) return `${humanizeAuditType(event.eventType)}: ${sceneName}`;
  if (itemName) return `${humanizeAuditType(event.eventType)}: ${itemName}`;
  if (actorName) return `${humanizeAuditType(event.eventType)}: ${actorName}`;
  if (characterName) return `${humanizeAuditType(event.eventType)}: ${characterName}`;
  return humanizeAuditType(event.eventType);
}

function normalizeResourceEvent(event) {
  return { ...event, kind: 'resource' };
}

function normalizeAuditEvent(event) {
  const payload = event.payload ?? {};
  return {
    ...event,
    id: `audit:${event.id}`,
    rawId: event.id,
    kind: 'audit',
    source: 'audit',
    resourceType: 'audit',
    delta: null,
    valueBefore: null,
    valueAfter: null,
    deltaMeta: event.eventType==='TABLE_SELECTED' ? {versão:payload.version,sessão:payload.sessionNumber,fichasNaEscalação:payload.roster?.length} : payload,
    description: auditDescription(event),
    actorName: event.actorName ?? event.playerName ?? payload.actorName ?? payload.actor_name ?? payload.characterName ?? payload.character_name ?? 'Mesa',
    registeredByName: event.playerName ?? null,
  };
}

function yesNo(value) {
  if (value === true) return 'Sim';
  if (value === false) return 'Nao';
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook: useSessionList
// ─────────────────────────────────────────────────────────────────────────────

function useSessionList() {
  const [error, setError] = useState('');
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading]   = useState(true);
  const { on } = useWs();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setSessions(await api.get('/sessions')); } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const u1 = on('SESSION_CREATED', load);
    const u2 = on('SESSION_CLOSED', load);
    return () => {u1();u2();};
  }, [on,load]);

  return { sessions, loading, error, reload: load };
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook: useSessionEvents
// ─────────────────────────────────────────────────────────────────────────────

function useSessionEvents(sessionId, technical) {
  const {on,connected}=useWs();
  const [data,setData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const version=useRef(0);
  const key=sessionId+'-'+technical;
  const current=data?.key===key?data:null;
  const load=useCallback(async(cursor=null)=>{
    if(!sessionId)return;
    const n=++version.current;
    setLoading(true);setError('');
    const read=async(path,after,extra='')=>{
      if(after===null)return {items:[],next:null};
      const page=await api.get('/sessions/'+sessionId+'/'+path+'?page=1&limit=80'+extra+(after?'&beforeId='+after:''));
      return Array.isArray(page)?{items:page,next:null}:page;
    };
    try{
      const [resources,audit]=await Promise.all([
        read('events',technical?null:cursor?.resources),
        read('session-events',cursor?.audit,technical?'&eventType=PLAYER_HEARTBEAT':'&technical=hide')
      ]);
      if(version.current!==n)return;
      const incoming=[...resources.items.map(normalizeResourceEvent),...audit.items.map(normalizeAuditEvent)];
      setData(prev=>{
        const old=cursor && prev?.key===key ? prev.events:[];
        const events=sortEventsDesc([...new Map([...old,...incoming].map(e=>[e.id,e])).values()]);
        return {key,events,cursor:{resources:resources.next,audit:audit.next}};
      });
    }catch(e){if(version.current===n){setError(e.message);if(!cursor)setData(null);}}
    finally{if(version.current===n)setLoading(false);}
  },[key,sessionId,technical]);
  const invalidate=useCallback(()=>{version.current++;},[]);
  useEffect(()=>{
    load();
    let timer;
    const refresh=({sessionId:sid,event,eventId})=>{
      if(sid!==sessionId || (event && technical!==(event.eventType==='PLAYER_HEARTBEAT')))return;
      if(event?.id || eventId){
        const row=event && (event.eventType?normalizeAuditEvent(event):normalizeResourceEvent(event));
        setData(prev=>{
          if(prev?.key!==key)return prev;
          const remaining=prev.events.filter(e=>e.id!==(row?.id ?? eventId));
          return {...prev,events:row?sortEventsDesc([row,...remaining]):remaining};
        });
        return;
      }
      if(timer)return;
      timer=setTimeout(()=>{timer=null;load();},350);
    };
    const off=['SESSION_EVENT_CREATED','SESSION_EVENT_UPDATED','SESSION_EVENT_DELETED','SESSION_EVENT_LOGGED','SESSION_AUDIT_CHANGED']
      .map(type=>on(type,refresh));
    return ()=>{invalidate();clearTimeout(timer);off.forEach(fn=>fn());};
  },[sessionId,load,on,connected,technical,invalidate,key]);
  return {events:current?.events??[],loading,error,reload:()=>load(),more:!!(current?.cursor.resources || current?.cursor.audit),
    older:()=>load(current?.cursor)};
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: SessionBadge — status da sessão
// ─────────────────────────────────────────────────────────────────────────────

function SessionBadge({ status }) {
  const cfg = {
    open:     { color: 'var(--emerald-bright)', bg: 'rgba(26,92,58,0.25)',  dot: true  },
    closed:   { color: 'var(--text-muted)',      bg: 'rgba(42,37,24,0.5)',   dot: false },
    archived: { color: 'var(--text-faint)',      bg: 'rgba(30,26,18,0.5)',   dot: false },
  }[status] ?? { color: 'var(--text-muted)', bg: 'transparent', dot: false };

  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      fontSize: 10, fontFamily: 'var(--font-display)',
      letterSpacing: '0.8px', textTransform: 'uppercase',
      color: cfg.color, background: cfg.bg,
      border: `1px solid ${cfg.color}33`,
      borderRadius: 3, padding: '2px 7px',
    }}>
      {cfg.dot && (
        <span style={{
          width: 5, height: 5, borderRadius: '50%',
          background: cfg.color, animation: 'pulse 1.5s infinite',
          flexShrink: 0,
        }} />
      )}
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: SessionIdBadge — exibe UUID com botão copiar
// Usado pelo GM para configurar o activeSessionId no módulo Foundry.
// ─────────────────────────────────────────────────────────────────────────────

function SessionIdBadge({ id }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy(e) {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback para ambientes sem clipboard API (ex: HTTP)
      const ta = document.createElement('textarea');
      ta.value = id;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  // Exibe apenas os primeiros 8 caracteres para não poluir visualmente
  const short = id.slice(0, 8) + '…';

  return (
    <button
      onClick={handleCopy}
      title="Copiar referência da sessão"
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4,
        padding: '2px 7px 2px 6px',
        background: copied ? 'rgba(26,92,58,0.2)' : 'rgba(201,168,76,0.06)',
        border: `1px solid ${copied ? 'var(--emerald)' : 'var(--border)'}`,
        borderRadius: 3, cursor: 'pointer',
        transition: 'all 0.15s',
        flexShrink: 0,
      }}
    >
      <span style={{
        fontFamily: 'var(--font-mono)', fontSize: 10,
        color: copied ? 'var(--emerald-bright)' : 'var(--text-faint)',
        letterSpacing: '0.3px', userSelect: 'none',
      }}>
        {copied ? 'copiado!' : short}
      </span>
      {copied
        ? <Check size={10} style={{ color: 'var(--emerald-bright)', flexShrink: 0 }} />
        : <Copy size={10} style={{ color: 'var(--text-faint)', flexShrink: 0 }} />
      }
    </button>
  );
}

const SessionItem = memo(function SessionItem({ session, active, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%', textAlign: 'left',
        padding: '12px 14px',
        background: active ? 'rgba(201,168,76,0.07)' : 'transparent',
        borderLeft: `2px solid ${active ? 'var(--gold)' : 'transparent'}`,
        borderBottom: '1px solid var(--border)',
        transition: 'all 0.15s',
        display: 'flex', flexDirection: 'column', gap: 4,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{
          fontSize: 13, color: active ? 'var(--gold)' : 'var(--text)',
          fontFamily: 'var(--font-display)', letterSpacing: '0.3px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          flex: 1,
        }}>
          {session.title}
        </span>
        <SessionBadge status={session.status} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>
          {fmtDate(session.startedAt)}
        </span>
        {session.eventCount > 0 && (
          <span style={{
            fontSize: 10, color: 'var(--text-muted)',
            background: 'var(--bg-card)', border: '1px solid var(--border)',
            borderRadius: 3, padding: '1px 5px',
          }}>
            {session.eventCount} evento{session.eventCount !== 1 ? 's' : ''}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span className="session-reference">Ref. {session.id.slice(0, 8)}</span>
      </div>
      {session.campaign && (
        <span style={{ fontSize: 11, color: 'var(--text-muted)', fontStyle: 'italic' }}>
          {session.campaign}
        </span>
      )}
    </button>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Componente: EventRow — linha do log
// ─────────────────────────────────────────────────────────────────────────────

const EventRow = memo(function EventRow({ event, isGMPrincipal, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(false);
  const meta   = resourceMeta(event.resourceType);
  const Icon   = meta.icon;
  const delta  = fmtDelta(event.delta, event.resourceType);
  const isAudit = event.kind === 'audit';
  const isDeleted = !!event.deletedAt;
  const isEdited  = !!event.editedAt;
  const actorName = event.actorName ?? event.playerName ?? 'Mesa';
  const sourceLabel =
    event.source === 'audit'   ? 'Auditoria' :
    event.source === 'foundry' ? 'Foundry' :
    event.source === 'manual'  ? 'Manual'  : 'Sistema';

  return (
    <div style={{
      borderBottom: '1px solid var(--border)',
      opacity: isDeleted ? 0.45 : 1,
      transition: 'opacity 0.15s',
    }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '32px 1fr auto auto',
          alignItems: 'center',
          gap: 10, padding: '10px 14px',
          cursor: 'pointer',
        }}
        role="button" tabIndex={0} aria-expanded={expanded} aria-label="Ver detalhes do evento"
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded(v => !v); } }}
        onClick={() => setExpanded(v => !v)}
      >
        {/* Ícone do recurso */}
        <div style={{
          width: 28, height: 28, borderRadius: '50%',
          background: `${meta.color}18`,
          border: `1px solid ${meta.color}40`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          flexShrink: 0,
        }}>
          <Icon size={13} style={{ color: meta.color }} />
        </div>

        {/* Texto principal */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500 }}>
              {actorName}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {meta.label}
            </span>
            {isEdited && (
              <span style={{ fontSize: 10, color: 'var(--gold-dim)', fontStyle: 'italic' }}>
                editado
              </span>
            )}
            {isDeleted && (
              <span style={{ fontSize: 10, color: 'var(--crimson-bright)', fontStyle: 'italic' }}>
                cancelado
              </span>
            )}
          </div>
          {event.description && (
            <div style={{
              fontSize: 12, color: 'var(--text-muted)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {event.description}
            </div>
          )}
        </div>

        {/* Delta */}
        <span style={{
          fontSize: 14, fontFamily: 'var(--font-mono)',
          fontWeight: 600, color: delta.color,
          flexShrink: 0,
        }}>
          {delta.text}
        </span>

        {/* Hora */}
        <span style={{ fontSize: 11, color: 'var(--text-faint)', flexShrink: 0, minWidth: 36 }}>
          {fmtTime(event.occurredAt)}
        </span>
      </div>

      {/* Linha expandida */}
      {expanded && (
        <div style={{
          padding: '8px 14px 12px 54px',
          background: 'var(--bg-elevated)',
          borderTop: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 20px', marginBottom: 8 }}>
            {event.valueBefore != null && (
              <DetailPill label="Antes" value={event.valueBefore} />
            )}
            {event.valueAfter != null && (
              <DetailPill label="Depois" value={event.valueAfter} />
            )}
            <DetailPill label="Fonte" value={sourceLabel} />
            <DetailPill label="Registrado por" value={event.registeredByName ?? '—'} />
            {event.playerName && (
              <DetailPill label="Jogador" value={event.playerName} />
            )}
            {isAudit && event.eventType && (
              <DetailPill label="Tipo" value={event.eventType} />
            )}
          </div>

          {isAudit && event.eventType === 'PLAYER_HEARTBEAT' && (
            <HeartbeatAuditDetails event={event} />
          )}

          {event.deltaMeta && Object.keys(event.deltaMeta).length > 0 && event.eventType !== 'PLAYER_HEARTBEAT' && (
            <div style={{
              fontSize: 11, color: 'var(--text-muted)',
              fontFamily: 'var(--font-mono)',
              background: 'var(--bg-card)', border: '1px solid var(--border)',
              borderRadius: 3, padding: '4px 8px', marginBottom: 8,
            }}>
              {JSON.stringify(event.deltaMeta)}
            </div>
          )}

          {isGMPrincipal && !isDeleted && !isAudit && (
            <div style={{ display: 'flex', gap: 8 }}>
              <ActionBtn icon={Pencil} label="Editar" onClick={() => onEdit(event)} />
              <ActionBtn icon={Trash2} label="Cancelar" danger onClick={() => onDelete(event)} />
            </div>
          )}

          {event.editReason && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6, fontStyle: 'italic' }}>
              Motivo da edição: {event.editReason}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function HeartbeatAuditDetails({ event }) {
  const payload = event.deltaMeta ?? event.payload ?? {};
  const mainRows = [
    ['Jogador', payload.display_name ?? event.playerName],
    ['Personagem', payload.character_name ?? event.actorName],
    ['Perfil', payload.user_name],
    ['Foundry', payload.foundry_user_name],
    ['Mestre', yesNo(payload.is_gm)],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '');

  const detailRows = [
    ['User ID', payload.user_id],
    ['Character ID', payload.character_id],
    ['Foundry User ID', payload.foundry_user_id],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '');

  if (!mainRows.length && !detailRows.length) {
    return event.deltaMeta && Object.keys(event.deltaMeta).length > 0 ? (
      <div style={{
        fontSize: 11, color: 'var(--text-muted)',
        fontFamily: 'var(--font-mono)',
        background: 'var(--bg-card)', border: '1px solid var(--border)',
        borderRadius: 3, padding: '4px 8px', marginBottom: 8,
      }}>
        {JSON.stringify(event.deltaMeta)}
      </div>
    ) : null;
  }

  return (
    <div style={{
      background: 'var(--bg-card)',
      border: '1px solid var(--border)',
      borderRadius: 4,
      padding: '8px 10px',
      marginBottom: 8,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
    }}>
      <div style={{ display: 'grid', gap: 4 }}>
        {mainRows.map(([label, value]) => (
          <div key={label} style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            <span style={{ color: 'var(--text-faint)' }}>{label}: </span>
            <span style={{ color: 'var(--text)' }}>{String(value)}</span>
          </div>
        ))}
      </div>

      {detailRows.length > 0 && (
        <div style={{
          borderTop: '1px solid var(--border)',
          paddingTop: 7,
          display: 'grid',
          gap: 3,
        }}>
          <div style={{
            fontSize: 10,
            color: 'var(--text-faint)',
            textTransform: 'uppercase',
            letterSpacing: '0.6px',
          }}>
            Detalhes
          </div>
          {detailRows.map(([label, value]) => (
            <div key={label} style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              {label}: {String(value)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DetailPill({ label, value }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <span style={{ fontSize: 10, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
        {label}
      </span>
      <span style={{ fontSize: 12, color: 'var(--text)' }}>{value}</span>
    </div>
  );
}

function ActionBtn({ icon: Icon, label, onClick, danger = false }) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      style={{
        display: 'flex', alignItems: 'center', gap: 5,
        padding: '4px 10px', borderRadius: 3,
        fontSize: 11, fontFamily: 'var(--font-display)',
        letterSpacing: '0.5px', textTransform: 'uppercase',
        background: danger ? 'rgba(125,36,36,0.15)' : 'rgba(201,168,76,0.08)',
        border: `1px solid ${danger ? 'var(--crimson)' : 'var(--gold-dim)'}`,
        color: danger ? 'var(--crimson-bright)' : 'var(--gold)',
        transition: 'all 0.15s',
      }}
    >
      <Icon size={11} />
      {label}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: EventFilters
// ─────────────────────────────────────────────────────────────────────────────

function EventFilters({ filter, onChange, playerOptions }) {
  return (
    <div style={{
      display: 'flex', gap: 8, padding: '10px 14px',
      borderBottom: '1px solid var(--border)',
      flexWrap: 'wrap', alignItems: 'center',
    }}>
      <Filter size={12} style={{ color: 'var(--text-faint)', flexShrink: 0 }} />

      <select
        aria-label="Filtrar por recurso" value={filter.resourceType}
        onChange={e => onChange({ ...filter, resourceType: e.target.value })}
        style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
      >
        <option value="">Todos os recursos</option>
        {FILTER_RESOURCE_TYPES.map(r => (
          <option key={r.value} value={r.value}>{r.label}</option>
        ))}
      </select>

      <select
        aria-label="Filtrar por jogador" value={filter.playerId}
        onChange={e => onChange({ ...filter, playerId: e.target.value })}
        style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
      >
        <option value="">Todos os jogadores</option>
        {playerOptions.map(p => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </select>

      <select
        aria-label="Filtrar por origem" value={filter.source}
        onChange={e => onChange({ ...filter, source: e.target.value })}
        style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
      >
        <option value="">Todas as fontes</option>
        <option value="manual">Manual</option>
        <option value="foundry">Foundry</option>
        <option value="system">Sistema</option>
        <option value="audit">Auditoria</option>
      </select>

      {(filter.resourceType || filter.playerId || filter.source) && (
        <button
          onClick={() => onChange({ resourceType: '', playerId: '', source: '' })}
          style={{
            fontSize: 11, color: 'var(--text-muted)',
            background: 'none', padding: '3px 8px',
            border: '1px solid var(--border)', borderRadius: 3,
          }}
        >
          Limpar
        </button>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: NewSessionModal
// ─────────────────────────────────────────────────────────────────────────────

function NewSessionModal({ onClose, onCreated }) {
  const saving=useRef(false), request=useRef(null);
  const [form, setForm]   = useState({ title: '', campaign: '', gmNotes: '' });
  const [busy, setBusy]   = useState(false);
  const [error, setError] = useState('');
  const titleRef = useRef(null);

  useEffect(() => { titleRef.current?.focus(); }, []);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (saving.current)return;
    if (!form.title.trim()) { setError('Nome da sessão é obrigatório.'); return; }
    setBusy(true); setError('');
    try {
      saving.current=true;
      request.current ??= window.crypto.randomUUID();
      const session = await api.post('/sessions', {
        requestId:request.current,
        title:    form.title.trim(),
        campaign: form.campaign.trim() || null,
        gmNotes:  form.gmNotes.trim() || null,
      });
      onCreated(session);
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao criar sessão.');
    } finally {
      saving.current=false;
      setBusy(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <ModalHeader title="Registro avulso" icon={BookOpen} onClose={onClose} />
        <p>Este registro manual não abre uma aventura no Foundry. Para jogar, use Entrar na mesa.</p>

        <FormField label="Nome da sessão *" htmlFor="s-title">
          <input
            id="s-title" ref={titleRef}
            value={form.title} onChange={set('title')}
            placeholder="Sessão 12 — A Cripta Esquecida"
            maxLength={200}
          />
        </FormField>

        <FormField label="Campanha" htmlFor="s-campaign">
          <input
            id="s-campaign"
            value={form.campaign} onChange={set('campaign')}
            placeholder="Liga Nimrod"
          />
        </FormField>

        <FormField label="Notas privadas (só para GMs)" htmlFor="s-notes">
          <textarea
            id="s-notes"
            value={form.gmNotes} onChange={set('gmNotes')}
            placeholder="Informações secretas sobre a sessão..."
            rows={3}
          />
        </FormField>

        {error && <ErrorMsg>{error}</ErrorMsg>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <GhostBtn onClick={onClose} disabled={busy}>Cancelar</GhostBtn>
          <PrimaryBtn type="submit" disabled={busy}>{busy ? 'Criando...' : 'Abrir Sessão'}</PrimaryBtn>
        </div>
      </form>
    </ModalOverlay>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: CloseSessionModal
// ─────────────────────────────────────────────────────────────────────────────

function CloseSessionModal({ session, onClose, onClosed }) {
  const [summary, setSummary] = useState('');
  const [busy, setBusy]       = useState(false);
  const [error, setError]     = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const closed = await api.post(`/sessions/${session.id}/close`, {
        summary: summary.trim() || null,
      });
      onClosed(closed);
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao encerrar sessão.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <ModalHeader title="Encerrar Sessão" icon={Lock} onClose={onClose} />

        <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Encerrar <strong style={{ color: 'var(--text)' }}>{session.title}</strong>?
          Após encerrada, novos eventos não poderão ser registrados.
        </p>

        <FormField label="Resumo da sessão (opcional)" htmlFor="cl-summary">
          <textarea
            id="cl-summary"
            value={summary}
            onChange={e => setSummary(e.target.value)}
            placeholder="Os heróis derrotaram o dragão e recuperaram o artefato..."
            rows={4}
          />
        </FormField>

        {error && <ErrorMsg>{error}</ErrorMsg>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <GhostBtn onClick={onClose} disabled={busy}>Cancelar</GhostBtn>
          <DangerBtn type="submit" disabled={busy}>{busy ? 'Encerrando...' : 'Encerrar Sessão'}</DangerBtn>
        </div>
      </form>
    </ModalOverlay>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Hook: useSessionPlayers
// Busca jogadores com personagens elegíveis do backend — independente dos eventos.
// ─────────────────────────────────────────────────────────────────────────────

function useSessionPlayers() {
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/sessions/players-with-characters')
      .then(data => setPlayers(data ?? []))
      .catch(() => setPlayers([]))
      .finally(() => setLoading(false));
  }, []);

  return { players, loading };
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: EventFormDrawer — formulário de entrada manual
// ─────────────────────────────────────────────────────────────────────────────

function EventFormDrawer({ session, onClose, onCreated }) {
  const { players, loading: loadingPlayers } = useSessionPlayers();

  const EMPTY = {
    playerId: '', characterId: '', resourceType: 'gold',
    delta: '', description: '', deltaMeta: '',
  };
  const [form, setForm]   = useState(EMPTY);
  const [busy, setBusy]   = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk]       = useState(false);

  const set = (k) => (e) => {
    setError(''); setOk(false);
    setForm(f => ({ ...f, [k]: e.target.value }));
  };

  // Ao trocar jogador, limpa personagem selecionado
  function handlePlayerChange(e) {
    setError(''); setOk(false);
    setForm(f => ({ ...f, playerId: e.target.value, characterId: '' }));
  }

  // Personagens elegíveis do jogador selecionado
  const availableChars = players.find(p => p.id === form.playerId)?.characters ?? [];

  async function submit(e) {
    e.preventDefault();
    const deltaNum = parseFloat(form.delta);

    if (!form.playerId)                                   { setError('Selecione um jogador.'); return; }
    if (!form.characterId)                                { setError('Selecione um personagem.'); return; }
    if (!form.delta || isNaN(deltaNum) || deltaNum === 0) { setError('Delta deve ser um número diferente de zero.'); return; }

    let parsedMeta = {};
    if (form.deltaMeta.trim()) {
      try { parsedMeta = JSON.parse(form.deltaMeta); }
      catch { setError('Metadados inválidos — use JSON válido.'); return; }
    }

    setBusy(true); setError('');
    try {
      const event = await api.post(`/sessions/${session.id}/events`, {
        playerId:     form.playerId,
        characterId:  form.characterId,
        resourceType: form.resourceType,
        delta:        deltaNum,
        description:  form.description.trim() || null,
        deltaMeta:    parsedMeta,
        source:       'manual',
      });
      onCreated(event);
      setOk(true);
      // Preserva jogador e personagem para facilitar múltiplos registros em sequência
      setForm(f => ({ ...EMPTY, playerId: f.playerId, characterId: f.characterId }));
    } catch (err) {
      setError(err.message || 'Erro ao registrar evento.');
    } finally {
      setBusy(false);
    }
  }

  const meta = resourceMeta(form.resourceType);
  const Icon = meta.icon;

  return (
    <Modal title="Registrar evento" onClose={onClose} dismissible={!busy}>
      <form onSubmit={submit} style={{ flex: 1, overflowY: 'auto', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>

        {/* Jogador */}
        <FormField label="Jogador *" htmlFor="ev-player">
          <select
            id="ev-player"
            value={form.playerId}
            onChange={handlePlayerChange}
            disabled={loadingPlayers}
          >
            <option value="">
              {loadingPlayers ? 'Carregando...' : 'Selecione...'}
            </option>
            {players
              .filter(p => p.characters.length > 0)
              .map(p => (
                <option key={p.id} value={p.id}>{p.displayName}</option>
              ))
            }
          </select>
        </FormField>

        {/* Personagem — carregado dinamicamente após selecionar jogador */}
        <FormField label="Personagem *" htmlFor="ev-character">
          <select
            id="ev-character"
            value={form.characterId}
            onChange={set('characterId')}
            disabled={!form.playerId || availableChars.length === 0}
          >
            <option value="">
              {!form.playerId
                ? 'Selecione um jogador primeiro'
                : availableChars.length === 0
                  ? 'Sem personagens ativos'
                  : 'Selecione...'}
            </option>
            {availableChars.map(ch => (
              <option key={ch.id} value={ch.id}>
                {ch.name}{ch.level ? ` (Nível ${ch.level})` : ''}
              </option>
            ))}
          </select>
        </FormField>

        {/* Tipo de recurso */}
        <FormField label="Tipo de recurso *" htmlFor="ev-type">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {RESOURCE_TYPES.map(r => {
              const RIcon = r.icon;
              const active = form.resourceType === r.value;
              return (
                <button
                  key={r.value} type="button"
                  onClick={() => { setForm(f => ({ ...f, resourceType: r.value })); setError(''); }}
                  title={r.label}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                    gap: 4, padding: '8px 4px', borderRadius: 4,
                    background: active ? `${r.color}18` : 'var(--bg-field)',
                    border: `1px solid ${active ? r.color + '60' : 'var(--border-field)'}`,
                    color: active ? r.color : 'var(--text-muted)',
                    transition: 'all 0.15s',
                  }}
                >
                  <RIcon size={14} />
                  <span style={{ fontSize: 9, letterSpacing: '0.3px', textAlign: 'center', lineHeight: 1.1 }}>
                    {r.label}
                  </span>
                </button>
              );
            })}
          </div>
        </FormField>

        {/* Delta */}
        <FormField label="Delta (+ ganho / − gasto) *" htmlFor="ev-delta">
          <div style={{ position: 'relative' }}>
            <input
              id="ev-delta" type="number" step="any"
              value={form.delta} onChange={set('delta')}
              placeholder="-50 ou +100"
              style={{ paddingLeft: 36 }}
            />
            <Icon size={14} style={{
              position: 'absolute', left: 12, top: '50%',
              transform: 'translateY(-50%)',
              color: meta.color, pointerEvents: 'none',
            }} />
          </div>
        </FormField>

        {/* Descrição */}
        <FormField label="Descrição" htmlFor="ev-desc">
          <input
            id="ev-desc" value={form.description} onChange={set('description')}
            placeholder="Pagou hospedagem na taverna..."
          />
        </FormField>

        {/* Metadados */}
        <FormField label="Metadados (JSON opcional)" htmlFor="ev-meta">
          <input
            id="ev-meta" value={form.deltaMeta} onChange={set('deltaMeta')}
            placeholder='{"slot_level": 3}'
            style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
          />
        </FormField>

        {error && <ErrorMsg>{error}</ErrorMsg>}
        {ok    && <SuccessMsg>Evento registrado!</SuccessMsg>}

        <PrimaryBtn type="submit" disabled={busy || loadingPlayers} style={{ marginTop: 4 }}>
          {busy ? 'Registrando...' : 'Registrar Evento'}
        </PrimaryBtn>
      </form>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: EditEventModal
// ─────────────────────────────────────────────────────────────────────────────

function EditEventModal({ event, onClose, onEdited }) {
  const [form, setForm] = useState({
    delta:      String(event.delta),
    description: event.description ?? '',
    editReason: '',
  });
  const [busy, setBusy]   = useState(false);
  const [error, setError] = useState('');

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (!form.editReason.trim()) { setError('Motivo da edição é obrigatório.'); return; }
    const deltaNum = parseFloat(form.delta);
    if (isNaN(deltaNum) || deltaNum === 0) { setError('Delta deve ser um número diferente de zero.'); return; }
    setBusy(true); setError('');
    try {
      const updated = await api.patch(`/sessions/${event.sessionId}/events/${event.id}`, {
        delta:       deltaNum,
        description: form.description.trim() || null,
        editReason:  form.editReason.trim(),
      });
      onEdited(updated);
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao editar evento.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <ModalHeader title="Editar Evento" icon={Pencil} onClose={onClose} />

        <div style={{
          padding: '8px 12px', background: 'var(--bg-card)',
          border: '1px solid var(--border)', borderRadius: 4,
          fontSize: 12, color: 'var(--text-muted)',
        }}>
          {event.actorName} — {resourceMeta(event.resourceType).label} — {fmtDate(event.occurredAt)}
        </div>

        <FormField label="Novo delta *" htmlFor="ed-delta">
          <input id="ed-delta" type="number" step="any" value={form.delta} onChange={set('delta')} />
        </FormField>

        <FormField label="Nova descrição" htmlFor="ed-desc">
          <input id="ed-desc" value={form.description} onChange={set('description')} />
        </FormField>

        <FormField label="Motivo da edição *" htmlFor="ed-reason">
          <textarea
            id="ed-reason" value={form.editReason} onChange={set('editReason')}
            placeholder="Ex: valor cobrado pela taverna era diferente"
            rows={2}
          />
        </FormField>

        {error && <ErrorMsg>{error}</ErrorMsg>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <GhostBtn onClick={onClose} disabled={busy}>Cancelar</GhostBtn>
          <PrimaryBtn type="submit" disabled={busy}>{busy ? 'Salvando...' : 'Salvar Edição'}</PrimaryBtn>
        </div>
      </form>
    </ModalOverlay>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente: DeleteEventModal
// ─────────────────────────────────────────────────────────────────────────────

function DeleteEventModal({ event, onClose, onDeleted }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy]     = useState(false);
  const [error, setError]   = useState('');

  async function submit(e) {
    e.preventDefault();
    if (!reason.trim()) { setError('Motivo do cancelamento é obrigatório.'); return; }
    setBusy(true); setError('');
    try {
      await api.delete(`/sessions/${event.sessionId}/events/${event.id}`, { deleteReason: reason.trim() });
      onDeleted(event.id);
      onClose();
    } catch (err) {
      setError(err.message || 'Erro ao cancelar evento.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <ModalHeader title="Cancelar Evento" icon={Trash2} onClose={onClose} />

        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Cancela o evento de <strong style={{ color: 'var(--text)' }}>{event.actorName}</strong> ({resourceMeta(event.resourceType).label}: {event.delta}).
          O registro permanece no histórico marcado como cancelado.
        </p>

        <FormField label="Motivo do cancelamento *" htmlFor="del-reason">
          <textarea
            id="del-reason" value={reason} onChange={e => setReason(e.target.value)}
            placeholder="Ex: evento registrado por engano"
            rows={2}
          />
        </FormField>

        {error && <ErrorMsg>{error}</ErrorMsg>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <GhostBtn onClick={onClose} disabled={busy}>Voltar</GhostBtn>
          <DangerBtn type="submit" disabled={busy}>{busy ? 'Cancelando...' : 'Confirmar Cancelamento'}</DangerBtn>
        </div>
      </form>
    </ModalOverlay>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Primitivos de UI
// ─────────────────────────────────────────────────────────────────────────────

function ModalOverlay({ children, onClose }) {
  return <Modal title="Gerenciar sessão" onClose={onClose} showHeader={false}>{children}</Modal>;
}

function ModalHeader({ title, icon: Icon, onClose }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon size={15} style={{ color: 'var(--gold)' }} />
        <h2 style={{
          fontFamily: 'var(--font-display)', fontSize: 14,
          letterSpacing: '1px', textTransform: 'uppercase', color: 'var(--gold)',
        }}>
          {title}
        </h2>
      </div>
      <button onClick={onClose} style={{ background: 'none', color: 'var(--text-muted)', padding: 4 }}>
        <X size={16} />
      </button>
    </div>
  );
}

function FormField({ label, htmlFor, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <label htmlFor={htmlFor} style={{
        fontSize: 11, color: 'var(--text-muted)',
        fontFamily: 'var(--font-display)', letterSpacing: '0.6px',
        textTransform: 'uppercase',
      }}>
        {label}
      </label>
      {children}
    </div>
  );
}

function ErrorMsg({ children }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 7,
      padding: '8px 12px', borderRadius: 4,
      background: 'rgba(125,36,36,0.15)',
      border: '1px solid var(--crimson)',
      fontSize: 12, color: 'var(--crimson-bright)',
    }}>
      <AlertCircle size={13} /> {children}
    </div>
  );
}

function SuccessMsg({ children }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 7,
      padding: '8px 12px', borderRadius: 4,
      background: 'rgba(26,92,58,0.15)',
      border: '1px solid var(--emerald)',
      fontSize: 12, color: 'var(--emerald-bright)',
    }}>
      <CheckCircle size={13} /> {children}
    </div>
  );
}

function PrimaryBtn({ children, style: sx, ...props }) {
  return (
    <button {...props} style={{
      padding: '9px 18px', borderRadius: 4,
      background: 'linear-gradient(135deg, #8b6914 0%, #5a420a 100%)',
      border: '1px solid var(--gold-dim)',
      color: 'var(--gold-bright)',
      fontFamily: 'var(--font-display)', fontSize: 12,
      letterSpacing: '1px', textTransform: 'uppercase',
      boxShadow: '0 2px 12px rgba(201,168,76,0.2)',
      opacity: props.disabled ? 0.5 : 1,
      cursor: props.disabled ? 'not-allowed' : 'pointer',
      ...sx,
    }}>
      {children}
    </button>
  );
}

function DangerBtn({ children, ...props }) {
  return (
    <button {...props} style={{
      padding: '9px 18px', borderRadius: 4,
      background: 'linear-gradient(135deg, #8b2020 0%, #5a1010 100%)',
      border: '1px solid var(--crimson)',
      color: '#f0d0d0',
      fontFamily: 'var(--font-display)', fontSize: 12,
      letterSpacing: '1px', textTransform: 'uppercase',
      opacity: props.disabled ? 0.5 : 1,
      cursor: props.disabled ? 'not-allowed' : 'pointer',
    }}>
      {children}
    </button>
  );
}

function GhostBtn({ children, ...props }) {
  return (
    <button {...props} style={{
      padding: '9px 18px', borderRadius: 4,
      background: 'transparent',
      border: '1px solid var(--border)',
      color: 'var(--text-muted)',
      fontFamily: 'var(--font-display)', fontSize: 12,
      letterSpacing: '1px', textTransform: 'uppercase',
      opacity: props.disabled ? 0.5 : 1,
      cursor: props.disabled ? 'not-allowed' : 'pointer',
    }}>
      {children}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Componente principal: SessionsPage
// ─────────────────────────────────────────────────────────────────────────────

export default function SessionsPage() {
  const { user } = useAuth();
  if (!isGM(user)) return <StatePanel title="Acesso restrito a mestres">As ferramentas de sessão ficam disponíveis para os narradores da comunidade.</StatePanel>;
  return <SessionsWorkspace />;
}

function SessionsWorkspace() {
  const { user } = useAuth();
  const isGMPrincipal = isGMPrincipalFn(user);
  const { sessions, loading: loadingSessions, error: sessionsError, reload: reloadSessions } = useSessionList();

  const [replaySession, setReplaySession] = useState(null);
  const [activeId,      setActiveId]      = useState(null);
  const [filter,        setFilter]        = useState({ resourceType: '', playerId: '', source: '' });
  const [showNewModal,  setShowNewModal]  = useState(false);
  const [showCloseModal,setShowCloseModal]= useState(false);
  const [showDrawer,    setShowDrawer]    = useState(false);
  const [editEvent,     setEditEvent]     = useState(null);
  const [deleteEvent,   setDeleteEvent]   = useState(null);
  const [sidebarOpen,   setSidebarOpen]   = useState(true);

  const activeSession = useMemo(
    () => sessions.find(s => s.id === activeId) ?? null,
    [sessions, activeId],
  );

  const [technical,setTechnical]=useState(false);
  const {events,loading:loadingEvents,error:eventsError,reload:reloadEvents,more,older}=useSessionEvents(activeSession?.id,technical);

  // Filtra eventos
  const filteredEvents = useMemo(() => {
    if(technical)return events;
    return events.filter(e => {
      if (filter.resourceType && e.resourceType !== filter.resourceType) return false;
      if (filter.playerId     && e.playerId     !== filter.playerId)     return false;
      if (filter.source       && e.source       !== filter.source)       return false;
      return true;
    });
  }, [events, filter, technical]);

  // Lista de jogadores únicos nos eventos (para o filtro)
  const playerOptions = useMemo(() => {
    const seen = new Map();
    events.forEach(e => {
      if (!e.playerId) return;
      if (!seen.has(e.playerId)) seen.set(e.playerId, e.playerName ?? e.actorName);
    });
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }, [events]);

  // Handlers de modal
  function handleCreated(session) { reloadSessions(); setActiveId(session.id); }
  function handleClosed(session)  { /* WS cuida da atualização */ }
  function handleEventCreated()   { /* WS cuida do append */ }
  function handleEdited(event)    { /* WS cuida do update */ }
  function handleDeleted(id)      { /* WS cuida da remoção */ }

  return (
    <section className="sessions-page"><PageHeader eyebrow="A mesa do narrador" title="Sessões" description="Acompanhe encontros, presença e o registro das aventuras da comunidade." />
      <div className="session-errors">{sessionsError && <StatePanel kind="error" title="Não foi possível carregar as sessões" action={<Button onClick={reloadSessions}>Tentar novamente</Button>}>{sessionsError}</StatePanel>}{eventsError && <StatePanel kind="error" title="Não foi possível carregar os registros" action={<Button onClick={reloadEvents}>Tentar novamente</Button>}>{eventsError}</StatePanel>}</div>
    <div className="sessions-workspace">

      {/* ── Sidebar: lista de sessões ─────────────────────────────────── */}
<aside id="sessions-list" className={sidebarOpen ? 'sessions-sidebar' : 'sessions-sidebar is-collapsed'} aria-label="Lista de sessões">
        {/* Header sidebar */}
        <div style={{
          padding: '14px 14px 10px',
          borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexShrink: 0,
        }}>
          <span style={{
            fontFamily: 'var(--font-display)', fontSize: 11,
            letterSpacing: '1.5px', textTransform: 'uppercase', color: 'var(--gold)',
          }}>
            Sessões
          </span>
          {isGMPrincipal && (
            <button
              onClick={() => setShowNewModal(true)}
              title="Abrir registro manual sem aventura"
              style={{
                display: 'flex', alignItems: 'center', gap: 5,
                padding: '4px 10px', borderRadius: 3,
                background: 'rgba(201,168,76,0.08)',
                border: '1px solid var(--gold-dim)',
                color: 'var(--gold)', fontSize: 11,
                fontFamily: 'var(--font-display)', letterSpacing: '0.5px',
              }}
            >
              <Plus size={11} /> Registro avulso
            </button>
          )}
        </div>

        {/* Lista */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {loadingSessions ? (
            [1, 2, 3].map(i => (
              <div key={i} className="skeleton" style={{ height: 60, margin: '6px 10px', borderRadius: 4 }} />
            ))
          ) : sessions.length === 0 ? (
            <div style={{
              padding: 24, textAlign: 'center',
              color: 'var(--text-faint)', fontSize: 12, fontStyle: 'italic',
            }}>
              {isGMPrincipal ? 'Abra a primeira sessão.' : 'Nenhuma sessão disponível.'}
            </div>
          ) : (
            sessions.map(s => (
              <SessionItem
                key={s.id}
                session={s}
                active={s.id === activeId}
                onClick={() => { setActiveId(s.id); setShowDrawer(false); setTechnical(false); setFilter({resourceType:'',source:'',playerId:''}); setSidebarOpen(false); }}
              />
            ))
          )}
        </div>
      </aside>

      {/* ── Painel central ─────────────────────────────────────────────── */}
<div className="sessions-main">
        {/* Toolbar */}
<div className="sessions-toolbar">
          {/* Toggle sidebar */}
          <button
            aria-controls="sessions-list" aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Recolher lista de sessões' : 'Mostrar lista de sessões'}
            onClick={() => setSidebarOpen(v => !v)}
            title={sidebarOpen ? 'Recolher lista' : 'Mostrar lista'}
            style={{
              background: 'none', color: 'var(--text-muted)',
              padding: 6, borderRadius: 3, display: 'flex',
              border: '1px solid var(--border)',
            }}
          >
            {sidebarOpen ? <ChevronDown size={13} style={{ transform: 'rotate(90deg)' }} /> : <ChevronUp size={13} style={{ transform: 'rotate(90deg)' }} />}
          </button>

          {activeSession ? (
            <>
              <div style={{ flex: '1 1 190px', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{
                    fontFamily: 'var(--font-display)', fontSize: 14,
                    color: 'var(--text)', letterSpacing: '0.3px',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {activeSession.title}
                  </span>
                  <SessionBadge status={activeSession.status} />
                  <SessionIdBadge id={activeSession.id} />
                </div>
                {activeSession.campaign && (
                  <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{activeSession.campaign}</span>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                {['closed','archived'].includes(activeSession.status) && <Button onClick={()=>setReplaySession(activeSession)}>Assistir replay</Button>}
                {/* Registrar evento — qualquer GM em sessão aberta */}
                {activeSession.status === 'open' && (
                  <button
                    onClick={() => setShowDrawer(v => !v)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      padding: '6px 14px', borderRadius: 4,
                      background: showDrawer ? 'rgba(201,168,76,0.1)' : 'rgba(201,168,76,0.06)',
                      border: `1px solid ${showDrawer ? 'var(--gold)' : 'var(--gold-dim)'}`,
                      color: showDrawer ? 'var(--gold-bright)' : 'var(--gold)',
                      fontFamily: 'var(--font-display)', fontSize: 11,
                      letterSpacing: '0.8px', textTransform: 'uppercase',
                    }}
                  >
                    <Plus size={12} /> Evento
                  </button>
                )}

                {/* Encerrar — só GM_PRINCIPAL em sessão aberta */}
                {isGMPrincipal && activeSession.status === 'open' && (
                  <button
                    onClick={() => setShowCloseModal(true)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6,
                      padding: '6px 14px', borderRadius: 4,
                      background: 'rgba(125,36,36,0.12)',
                      border: '1px solid var(--crimson)',
                      color: 'var(--crimson-bright)',
                      fontFamily: 'var(--font-display)', fontSize: 11,
                      letterSpacing: '0.8px', textTransform: 'uppercase',
                    }}
                  >
                    <Lock size={11} /> Encerrar
                  </button>
                )}
              </div>
            </>
          ) : (
            <span style={{ color: 'var(--text-faint)', fontSize: 13, fontStyle: 'italic' }}>
              Selecione uma sessão
            </span>
          )}
        </div>

        {activeSession && <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8,padding:'8px 12px'}}>
          <Button aria-pressed={!technical} onClick={()=>setTechnical(false)}>Linha do tempo</Button>
          <Button aria-pressed={technical} onClick={()=>setTechnical(true)}>Sinais técnicos</Button>
          <Button disabled={loadingEvents} onClick={reloadEvents}>Atualizar</Button>
          <small>{technical?'Sinais de conexão não confirmam presença.':'Mais recentes primeiro · sem sinais periódicos'}</small>
        </div>}
        {/* Filtros do log */}
        {activeSession && !technical && (
          <EventFilters
            filter={filter}
            onChange={setFilter}
            playerOptions={playerOptions}
          />
        )}

        {/* Log de eventos */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {!activeSession ? (
            <EmptyState
              icon={BookOpen}
              title="Nenhuma sessão selecionada"
              sub={isGMPrincipal ? 'Abra uma nova sessão ou selecione uma existente.' : 'Selecione uma sessão na lista.'}
            />
          ) : loadingEvents && !events.length ? (
            [1, 2, 3, 4].map(i => (
              <div key={i} className="skeleton" style={{ height: 52, margin: '4px 8px', borderRadius: 4 }} />
            ))
          ) : filteredEvents.length === 0 ? (
            <EmptyState
              icon={Scroll}
              title="Sem eventos"
              sub={technical ? 'Ainda não há sinais de conexão nesta sessão.' : events.length > 0 ? 'Nenhum evento corresponde aos filtros.' : activeSession.status === 'open' ? 'Registre o primeiro evento desta sessão.' : 'Esta sessão não tem eventos registrados.'}
            />
          ) : (
            filteredEvents.map(event => (
              <EventRow
                key={event.id}
                event={event}
                isGMPrincipal={isGMPrincipal}
                onEdit={setEditEvent}
                onDelete={setDeleteEvent}
              />
            ))
          )}
          {activeSession && more && <Button disabled={loadingEvents} onClick={older}>{loadingEvents?'Carregando…':'Carregar registros anteriores'}</Button>}
        </div>

        {/* Contagem */}
        {activeSession && filteredEvents.length > 0 && (
          <div style={{
            padding: '6px 14px', borderTop: '1px solid var(--border)',
            fontSize: 11, color: 'var(--text-faint)',
            background: 'var(--bg-elevated)', flexShrink: 0,
          }}>
            {filteredEvents.length} evento{filteredEvents.length !== 1 ? 's' : ''}
            {filter.resourceType || filter.playerId || filter.source ? ' (filtrados)' : ''}
          </div>
        )}
      </div>

      {/* ── Drawer: formulário de evento ──────────────────────────────── */}
      {showDrawer && activeSession && (
        <EventFormDrawer
          session={activeSession}
          onClose={() => setShowDrawer(false)}
          onCreated={handleEventCreated}
        />
      )}

      {/* ── Modais ────────────────────────────────────────────────────── */}
      {replaySession && <SessionReplay session={replaySession} onClose={()=>setReplaySession(null)}/>}
      {showNewModal  && <NewSessionModal   onClose={() => setShowNewModal(false)}   onCreated={handleCreated} />}
      {showCloseModal && activeSession && (
        <CloseSessionModal
          session={activeSession}
          onClose={() => setShowCloseModal(false)}
          onClosed={handleClosed}
        />
      )}
      {editEvent   && <EditEventModal   event={editEvent}   onClose={() => setEditEvent(null)}   onEdited={handleEdited} />}
      {deleteEvent && <DeleteEventModal event={deleteEvent} onClose={() => setDeleteEvent(null)} onDeleted={handleDeleted} />}

      <style>{`
        @keyframes slideInRight {
          from { transform: translateX(100%); opacity: 0; }
          to   { transform: translateX(0);    opacity: 1; }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50%       { opacity: 0.4; }
        }
      `}</style>
    </div></section>
  );
}

function EmptyState({ icon: Icon, title, sub }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', height: '100%', gap: 10,
      padding: 40, textAlign: 'center',
    }}>
      <Icon size={28} style={{ color: 'var(--text-faint)' }} />
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 13, color: 'var(--text-muted)',
        letterSpacing: '0.5px', textTransform: 'uppercase' }}>
        {title}
      </div>
      {sub && <div style={{ fontSize: 12, color: 'var(--text-faint)', maxWidth: 260 }}>{sub}</div>}
    </div>
  );
}
