import {Shield,Crown} from 'lucide-react';
const tones=['iron','bronze','silver','gold','emerald','diamond','purple','purple','gold'];
export default function LeagueBadge({league}){
  if(!league)return null;const Icon=Number(league.tier)>=6?Crown:Shield;
  return <div className={`arena-league arena-badge-${tones[league.tier]||'iron'}`}><Icon size={34} aria-hidden="true"/><div><strong>{league.name}</strong><span>{league.tier==='placement'?`${league.placementGames}/${league.placementTarget} partidas de posicionamento`:`${league.points} PdL`}</span></div>{league.division&&<progress max={100} value={league.points} aria-label={`Progresso em ${league.name}`} />}</div>;
}
