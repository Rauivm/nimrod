import { Link } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, Compass, Megaphone, UserRound } from 'lucide-react';
import { MISSION_STATUSES, registrationSummary } from '../../lib/missionPresentation.js';

export default function HomeMissionSummary({ mission, userId }) {
  const registration = mission.gm_id && mission.gm_id === userId
    ? { label: 'Você narra', tone: 'info' } : registrationSummary(mission);
  const notice = mission.kind === 'NOTICE';
  const Icon = notice ? Megaphone : Compass;
  const date = mission.datetime ? new Date(mission.datetime) : null;
  const hasDate = date && Number.isFinite(date.getTime());
  const minLevel = mission.min_level;
  const maxLevel = mission.max_level;
  const levels = minLevel != null && maxLevel != null
    ? minLevel === maxLevel ? `Nível ${minLevel}` : `Níveis ${minLevel}–${maxLevel}`
    : minLevel != null ? `A partir do nível ${minLevel}` : maxLevel != null ? `Até o nível ${maxLevel}` : null;
  const destination = `/missions#mission-${mission.id}`;
  return <article className="home-mission-card">
    <div className="home-mission-mark" aria-hidden="true"><Icon size={29} strokeWidth={1.25} /></div>
    <div className="home-mission-copy">
      <div className="home-mission-labels">
        <span className={`home-status home-status-${registration.tone}`}>{registration.label}</span>
        {mission.recommended_character && <span className="home-match">Para {mission.recommended_character}</span>}
        {!notice && <span className="home-mission-stage">{MISSION_STATUSES[mission.status] || mission.status}</span>}
      </div>
      <h3><Link to={destination}>{mission.title}</Link></h3>
      {mission.description && <p className="home-mission-description">{mission.description}</p>}
      <div className="home-mission-meta">
        {!notice && levels && <span>{levels}</span>}
        {!notice && <span><CalendarDays size={14} aria-hidden="true" />{hasDate
          ? date.toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
          : 'Data a combinar'}</span>}
        {(mission.gm_name || mission.creator_name) && <span><UserRound size={14} aria-hidden="true" />{mission.gm_name || mission.creator_name}</span>}
      </div>
    </div>
    <Link className="home-mission-open" to={destination} aria-label={`${notice ? 'Ver aviso' : 'Ver missão'}: ${mission.title}`}>{notice ? 'Ver aviso' : 'Ver missão'}<ArrowUpRight size={16} aria-hidden="true" /></Link>
  </article>;
}
