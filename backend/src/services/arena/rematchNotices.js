import { transaction } from '../../db/index.js';
import { rematchPair } from './communityService.js';
import { findRegulationOpponent } from './freeRegulationService.js';
import { regulationProfileFromCharacter } from './regulation/profile.js';

// Run explicitly, never from migrations, startup or a scheduled job.
export async function publishRematchNotices({ publish = false } = {}) {
  return transaction(async db => {
    await db.query("SET LOCAL lock_timeout='3s'");
    await db.query("SET LOCAL statement_timeout='15s'");
    await db.query("SELECT pg_advisory_xact_lock(hashtext('nimrod-arena-matchmaking'))");
    const { config } = (await db.query('SELECT config FROM arena_settings WHERE id FOR SHARE')).rows[0];
    // Check the last actual encounter per pair before filtering losses, so a
    // later victory or draw never triggers a reminder about an older defeat.
    const { rows } = await db.query(`
      WITH latest AS (
        SELECT DISTINCT ON (a.character_id,b.character_id,b.npc_id)
          a.owner_id, m.id, m.finished_at, m.result->>'winner'=b.slot::text AS lost
        FROM arena_matches m
        JOIN arena_participants a ON a.match_id=m.id
        JOIN arena_participants b ON b.match_id=m.id AND b.slot<>a.slot
        JOIN users u ON u.id=a.owner_id AND u.role='PLAYER'
        WHERE m.status='completed' AND m.finished_at IS NOT NULL
          AND a.character_id IS NOT NULL
          AND (b.npc_id IS NOT NULL OR (b.character_id IS NOT NULL AND a.owner_id<>b.owner_id))
          AND m.request_data->>'mode'='free-regulation'
          AND NOT (m.request_data ?| ARRAY['batchId','automatedTest','tournamentId'])
        ORDER BY a.character_id,b.character_id,b.npc_id,m.finished_at DESC,m.id DESC
      )
      SELECT owner_id,id FROM latest WHERE lost
        AND NOT EXISTS (SELECT 1 FROM arena_rematch_notices n WHERE n.user_id=latest.owner_id)
      ORDER BY finished_at DESC,id DESC
    `);
    const recipients = new Set();
    let inserted = 0;
    for (const { owner_id: userId, id } of rows) {
      if (recipients.has(userId)) continue;
      let target;
      try { target = await rematchPair(db, userId, id); }
      catch (error) { if (error.statusCode === 404) continue; throw error; }
      const ids = [target.characterId, target.opponentId].filter(Boolean);
      const busy = await db.query(`
        SELECT 1 FROM arena_participants WHERE active AND character_id=ANY($1::uuid[])
        UNION ALL
        SELECT 1 FROM arena_competitive_queue WHERE status='waiting' AND character_id=ANY($1::uuid[])
      `, [ids]);
      if (busy.rowCount) continue;
      const me = (await db.query(`
        SELECT c.* FROM player_characters c JOIN users u ON u.id=c.user_id
        WHERE c.id=$1 AND u.id=$2 AND u.role='PLAYER' FOR UPDATE OF c FOR SHARE OF u
      `, [target.characterId, userId])).rows[0];
      if (!me) continue;
      try {
        regulationProfileFromCharacter(me);
        // A target is mandatory here. Never fall back to a random player or NPC.
        await findRegulationOpponent(db, me, config, target);
      } catch (error) {
        if ([400, 409].includes(error.statusCode)) continue;
        throw error;
      }
      recipients.add(userId);
      if (publish === true) {
        const result = await db.query(`
          INSERT INTO arena_rematch_notices(user_id,match_id) VALUES ($1,$2)
          ON CONFLICT (user_id) DO NOTHING
        `, [userId, id]);
        inserted += result.rowCount;
      }
    }
    return { candidates: rows.length, eligible: recipients.size, inserted };
  });
}
