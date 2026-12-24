import { arenaError } from './catalog.js';
import { sourceHash } from './canonical.js';
import { regulationProfileFromNpc } from './regulation/profile.js';

// Only deliberately targeted NPC fights are practice. Regular matchmaking
// and player rematches retain their existing settlement rules.
export function isNpcPractice(match) {
  const data = match.request_data;
  return data?.mode === 'free-regulation' && Boolean(data.dailyKey || data.rematchMatchId)
    && match.snapshots.some(s => s.npcId);
}

export function freeNpcParticipant(npc) {
  const profile = regulationProfileFromNpc(npc);
  return { npc, snapshot: {
    profile, strategy: npc.strategy, npcId: npc.id, isLegendaryNpc: Boolean(npc.is_legendary),
    image: npc.image_id ? { kind: 'media', id: npc.image_id } : { kind: 'builtin', key: 'gladiator-v1' },
  } };
}

export async function exactFreeNpc(db, level, id) {
  const npc = (await db.query(`
    SELECT * FROM arena_npcs WHERE id=$1 AND active AND 'free'=ANY(modes)
      AND $2=ANY(categories) AND profile->>'level'=$3 FOR SHARE
  `, [id, Math.ceil(level / 2), String(level)])).rows[0];
  if (npc) {
    try { return freeNpcParticipant(npc); }
    catch (error) { if (!error.statusCode) throw error; }
  }
  throw arenaError('Este NPC não está disponível para a Arena Livre no seu nível.', 409);
}

// Stable rotation for a level, independent of the order in which players log in.
export function dailyOpponent(day, candidates) {
  if (!candidates.length) return null;
  const offset = Date.parse(day + 'T00:00:00Z') / 86400000;
  return candidates[offset % candidates.length];
}

function dailyKey(day, characterId, { npc, snapshot }) {
  return sourceHash({ day, characterId, npcId: npc.id, profile: snapshot.profile, strategy: snapshot.strategy });
}

export async function dailyChallenges(db, characters) {
  const challenges = new Map();
  if (!characters.length) return challenges;
  const { day, reset } = (await db.query(`
    SELECT today::text AS day, (today+1)::timestamp AT TIME ZONE 'America/Sao_Paulo' AS reset
    FROM (SELECT (statement_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date AS today) d
  `)).rows[0];
  const played = await db.query(`
    SELECT p.character_id, m.id, m.status, m.snapshots->1->'profile'->>'name' AS opponent,
      m.snapshots->1->'image' AS image, m.result->>'winner' AS winner
    FROM arena_participants p JOIN arena_matches m ON m.id=p.match_id
    WHERE p.character_id=ANY($1::uuid[]) AND p.owner_id=$2 AND p.slot=0
      AND m.request_data->>'dailyDay'=$3 AND m.status<>'cancelled'
  `, [characters.map(c => c.id), characters[0].user_id, day]);
  for (const row of played.rows) {
    challenges.set(row.character_id, { day, reset, matchId: row.id, status: row.status,
      opponent: row.opponent, image: row.image, outcome: row.status !== 'completed' ? null :
        row.winner === '0' ? 'win' : row.winner === '1' ? 'loss' : 'draw' });
  }
  const levels = [...new Set(characters.filter(c => !challenges.has(c.id)).map(c => String(c.level)))];
  if (!levels.length) return challenges;
  const npcs = await db.query(`
    SELECT * FROM arena_npcs WHERE active AND 'free'=ANY(modes)
      AND profile->>'level'=ANY($1::text[]) ORDER BY id
  `, [levels]);
  const pools = new Map();
  for (const npc of npcs.rows) {
    const level = npc.profile.level;
    if (!npc.categories.includes(Math.ceil(level / 2))) continue;
    try {
      const candidate = freeNpcParticipant(npc);
      if (!pools.has(level)) pools.set(level, []);
      pools.get(level).push(candidate);
    } catch (error) { if (!error.statusCode) throw error; }
  }
  for (const c of characters) {
    if (challenges.has(c.id)) continue;
    const target = dailyOpponent(day, pools.get(c.level) || []);
    challenges.set(c.id, target ? {
      day, reset, status: 'available', key: dailyKey(day, c.id, target),
      npcId: target.npc.id, opponent: target.snapshot.profile.name, image: target.snapshot.image,
    } : { day, reset, status: 'unavailable' });
  }
  return challenges;
}

// Called under the same matchmaking lock as normal enrollment and rematches.
export async function confirmDaily(db, character, key) {
  const offer = (await dailyChallenges(db, [character])).get(character.id);
  if (offer.matchId) throw arenaError('Este personagem já participou do desafio de hoje.', 409);
  const stale = () => arenaError('O desafio mudou. Atualize a Arena para conferir o adversário.', 409);
  if (!offer.key || offer.key !== key) throw stale();
  const opponent = await exactFreeNpc(db, character.level, offer.npcId);
  if (key !== dailyKey(offer.day, character.id, opponent)) throw stale();
  return { opponent, day: offer.day };
}
