import {randomInt} from 'node:crypto';

export function shuffled(values,draw=randomInt){
  const result=[...values];
  for(let i=result.length-1;i>0;i--){const j=draw(i+1);[result[i],result[j]]=[result[j],result[i]];}
  return result;
}

// Randomize eligible opponents, with a short per-character cooldown. If the
// entire pool was met recently, rotate the oldest opponent instead of blocking.
export function rotateNpcs(candidates,recentIds,draw=randomInt){
  const pool=shuffled(candidates,draw),recent=new Set(recentIds);
  const fresh=pool.filter(n=>!recent.has(n.id));
  const previous=pool.filter(n=>recent.has(n.id)).sort((a,b)=>recentIds.indexOf(b.id)-recentIds.indexOf(a.id));
  return [...fresh,...previous];
}

export async function randomNpcOrder(db,characterId,candidates){
  const recent=(await db.query(`SELECT opponent.npc_id,max(m.created_at) AS last_met
    FROM arena_participants own JOIN arena_matches m ON m.id=own.match_id
    JOIN arena_participants opponent ON opponent.match_id=m.id AND opponent.slot<>own.slot
    WHERE own.character_id=$1 AND opponent.npc_id IS NOT NULL AND m.status<>'cancelled'
    GROUP BY opponent.npc_id ORDER BY last_met DESC,opponent.npc_id LIMIT 3`,[characterId])).rows.map(r=>r.npc_id);
  return rotateNpcs(candidates,recent);
}
