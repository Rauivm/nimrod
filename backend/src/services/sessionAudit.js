import { query } from '../db/index.js';
import { getOnlineUserIds, sendToUser } from '../ws/broadcast.js';
import { isValidUuid } from '../lib/validation.js';

// Authorize against current membership, not the role captured when the socket connected.
export async function publishSession(type, data) {
  const online = getOnlineUserIds();
  if (!online.length) return;
  const presence = type === 'SESSION_ATTENDANCE_UPDATED' || type === 'SESSION_CONNECTION_UPDATED';
  try {
    const {rows} = await query(`SELECT u.id FROM session_logs s
      JOIN users u ON u.id = ANY($2::uuid[])
      LEFT JOIN missions m ON m.id = s.mission_id
      WHERE s.id=$1 AND s.deleted_at IS NULL AND
      CASE WHEN $3 THEN m.id IS NOT NULL AND
        (u.id IN (m.creator_id,m.gm_id) OR u.id=ANY(s.player_ids)
         OR EXISTS (SELECT 1 FROM mission_participants p WHERE p.mission_id=m.id AND p.user_id=u.id
                    AND p.type='PLAYER' AND p.approval_status='APPROVED'))
      ELSE u.role='GM_PRINCIPAL' OR (u.role='GM' AND u.id=ANY(s.narrator_ids)) END`,
      [data.sessionId ?? data.id, online, presence]);
    for (const user of rows) sendToUser(user.id, type, data);
  } catch (error) {
    // A failed notification must not resend a committed event or fall back to a global broadcast.
    console.warn('Falha ao distribuir atualização de sessão', type, error.code);
  }
}

// Resolve the cursor in PostgreSQL to retain microseconds even when JS dates collide.
export function eventWindow(req, params, where, alias, limit) {
  const table = alias === 'se' ? 'session_events' : 'resource_deltas';
  const {beforeId, page} = req.query;
  if (beforeId !== undefined) {
    if (!isValidUuid(beforeId)) throw Object.assign(new Error('Cursor inválido.'),{statusCode:400});
    params.push(beforeId);
    where.push(`(${alias}.occurred_at,${alias}.id) < (SELECT occurred_at,id FROM ${table}
      WHERE session_id=$1 AND id=$${params.length})`);
  }
  const paged = page === '1';
  params.push(limit + Number(paged));
  return {
    order: `ORDER BY ${alias}.occurred_at DESC, ${alias}.id DESC LIMIT $${params.length}`,
    result(rows, serialize) {
      const items = rows.slice(0,limit).map(serialize);
      if (!paged) return alias === 'se' ? items.reverse() : items;
      return {items, next: rows.length > limit ? items.at(-1).id : null};
    }
  };
}

// Serialize with close, keep the immutable event and its presence projection atomic.
export async function lockOpenSession(client, id) {
  const {rows} = await client.query("SELECT id FROM session_logs WHERE id=$1 AND deleted_at IS NULL AND status='open' FOR UPDATE",[id]);
  if (!rows.length) throw Object.assign(new Error('Sessão encerrada. Confira a sessão ativa no Nimrod.'),{statusCode:409});
}

export async function projectConnection(client, event) {
  if (!event.player_id || !event.mission_id) return;
  await client.query(`INSERT INTO session_attendance AS a
    (session_id,mission_id,user_id,character_id,actor_name,entered_at,last_seen_at,left_at)
    SELECT session_id,mission_id,player_id,character_id,actor_name,occurred_at,occurred_at,
      CASE WHEN event_type='PLAYER_DISCONNECTED' THEN occurred_at END
    FROM session_events WHERE id=$1
    ON CONFLICT(session_id,user_id) DO UPDATE SET
      character_id=CASE WHEN a.confirmed_at IS NULL THEN COALESCE(EXCLUDED.character_id,a.character_id) ELSE a.character_id END,
      actor_name=COALESCE(EXCLUDED.actor_name,a.actor_name),
      last_seen_at=EXCLUDED.last_seen_at,left_at=EXCLUDED.left_at
    WHERE EXCLUDED.last_seen_at>a.last_seen_at OR
      (EXCLUDED.last_seen_at=a.last_seen_at AND EXCLUDED.left_at IS NOT NULL)`,[event.id]);
}

// A collision in another session or with a different payload is never an acknowledgement.
export async function checkReplay(client, kind, sessionId, body, playerId, characterId, payload, contextId, author, actorName, source) {
  const structural = kind === 'session_events';
  const params = [sessionId, body.foundryEventId, playerId, characterId, body.occurredAt ?? null, JSON.stringify(payload)];
  const detail = structural
    ? 'payload=$6::jsonb AND event_type=$7 AND actor_id IS NOT DISTINCT FROM $8'
    : 'delta_meta=$6::jsonb AND resource_type=$7 AND delta IS NOT DISTINCT FROM $8 AND value_before IS NOT DISTINCT FROM $9 AND value_after IS NOT DISTINCT FROM $10 AND description IS NOT DISTINCT FROM $11 AND deleted_at IS NULL';
  if (structural) params.push(body.eventType.trim(), body.actorId ?? null);
  else params.push(body.resourceType,body.delta,body.valueBefore,body.valueAfter,body.description?.trim() ?? null);
  params.push(contextId,author,actorName);
  const match=`context_id IS NOT DISTINCT FROM $${params.length-2}
    AND ${structural?'submitted_by':'registered_by'} IS NOT DISTINCT FROM $${params.length-1}
    AND actor_name IS NOT DISTINCT FROM $${params.length}`;
  const origin=structural?'':` AND source=$${params.push(source)}`;
  const {rows}=await client.query(`SELECT id FROM ${structural?'session_events':'resource_deltas'}
    WHERE session_id=$1 AND foundry_event_id=$2 AND player_id IS NOT DISTINCT FROM $3
    AND character_id IS NOT DISTINCT FROM $4 AND ($5::timestamptz IS NULL OR occurred_at=$5) AND ${detail} AND ${match}${origin}`,params);
  if (!rows.length) throw Object.assign(new Error('Identificador já utilizado em outro registro.'),{statusCode:409});
  return {duplicate:true,code:'EVENT_ALREADY_RECORDED',sessionId,foundryEventId:body.foundryEventId};
}
