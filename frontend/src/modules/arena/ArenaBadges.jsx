import {Swords,Trophy,Shield,Flame,Crown,Heart,Star} from 'lucide-react';
import '../../styles/arena.css';
const icons={swords:Swords,trophy:Trophy,shield:Shield,flame:Flame,crown:Crown,heart:Heart,star:Star};
export default function ArenaBadges({badges=[]}){
  if(!badges.length)return null;
  return <ul className="arena-badges" aria-label="Conquistas da Arena">{badges.map(b=>{const Icon=icons[b.icon]||Star;return <li key={`${b.code}:${b.season||''}`}><span className={`arena-earned-badge arena-badge-${b.tone}`} title={b.description}><Icon size={17} aria-hidden="true"/><span>{b.name}</span><span className="sr-only">: {b.description}</span></span></li>;})}</ul>;
}
