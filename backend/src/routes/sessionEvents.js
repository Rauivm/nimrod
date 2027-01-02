import { splitVisualPayload,saveVisualFrame } from '../services/replayVisualStore.js';
import { registerReplayRoute } from '../services/sessionReplay.js';
import { captureContext } from '../services/sessionContext.js';
import { publishSession, eventWindow, lockOpenSession, checkReplay, projectConnection } from '../services/sessionAudit.js';
/**
 * src/routes/sessionEvents.js
 *
 * Endpoints para session_events — o Event Store de fatos estruturais da
 * sessão (presença, cena, combate, tokens, e futuros: portas, macros,
 * journals, etc.). Deliberadamente separado de sessions.js/resource_deltas:
 * são domínios diferentes (ver comentário no topo da migration 028).
 *
 * Rotas:
 *   POST /sessions/:id/session-events        — GM/narrador/módulo Foundry: registra um evento estrutural
 *   GET  /sessions/:id/session-events         — GM/GM_PRINCIPAL: lista a timeline da sessão
 *
 * Autenticação: mesmo padrão dual de /sessions/:id/events —
 * X-Nimrod-Key (módulo Foundry) OU Cloudflare Access (GM/GM_PRINCIPAL via UI).
 *
 * Diferença chave em relação a resource_deltas: aqui, actorId/playerId/
 * characterId são TODOS opcionais. Muitos eventos genuinamente não têm
 * dono (SCENE_CHANGED, COMBAT_STARTED) — não fabricamos um proprietário.
 * Quando actorId é enviado mas não resolve para um personagem sincronizado
 * (ex: um NPC, que nunca existe como player_characters), o evento ainda é
 * gravado — actor_id (bruto) fica preenchido, character_id/player_id ficam
 * null. Isso é intencional: session_events existe para capturar TUDO, não
 * só o que já está sincronizado com o Nimrod.
 *
 * A projeção de presença é atômica com o evento.
 */

import { query, transaction } from '../db/index.js';
import { assertRateLimit } from '../middleware/rateLimit.js';
import { isGMPrincipal, requireGM } from '../lib/roles.js';
import { isFoundryRequest } from '../lib/foundryAuth.js';
import { isValidUuid } from '../lib/validation.js';
import { resolveActorOwnership } from '../services/actorResolution.js';

function serializeSessionEvent(row) {
  return {
    id:             row.id,
    sessionId:      row.session_id,
    contextId:      row.context_id ?? null,
    submittedBy:    row.submitted_by ?? null,
    schemaVersion:  row.schema_version ?? null,
    missionId:      row.mission_id ?? null,
    eventType:      row.event_type,
    occurredAt:     row.occurred_at,
    actorId:        row.actor_id     ?? null,
    actorName:      row.actor_name   ?? null,
    characterId:    row.character_id ?? null,
    playerId:       row.player_id    ?? null,
    playerName:     row.player_name  ?? null,
    payload:        row.payload      ?? {},
    foundryEventId: row.foundry_event_id ?? null,
    createdAt:      row.created_at,
  };
}
const PLAYER_HANDLERS_EVENT_TYPES = Object.freeze({
  CONNECTED:    'PLAYER_CONNECTED',
  DISCONNECTED: 'PLAYER_DISCONNECTED',
  RECONNECTED:  'PLAYER_RECONNECTED',
  HEARTBEAT:    'PLAYER_HEARTBEAT',
});

const ATTENDANCE_PROJECTED_TYPES = new Set(Object.values(PLAYER_HANDLERS_EVENT_TYPES));

function compactObject(obj) {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  );
}

export async function sessionEventRoutes(fastify) {
  registerReplayRoute(fastify);

  // ── POST /sessions/:id/session-events ──────────────────────────────────
  fastify.post('/sessions/:id/session-events', async (req, reply) => {
    const isFoundryOrigin = await isFoundryRequest(req);

    if (!isFoundryOrigin) {
      if (!requireGM(req, reply)) return reply;
    }
    // Chave de rate limit inclui o sessionId: chamadas com origem Foundry
    // (X-Nimrod-Key) não têm req.user, então o fallback padrão seria só o
    // IP — o que faria TODAS as sessões concorrentes (possivelmente vários
    // mundos Foundry atrás do mesmo proxy/NAT) dividirem um único balde.
    // Prefixar com o sessionId garante um balde por sessão.
    if (!assertRateLimit(req, reply, `sessions:session-events:${req.params.id}`, { limit: 600, windowMs: 60_000 })) return reply;

    //if (!assertRateLimit(req, reply, 'sessions:session-events', { limit: 240, windowMs: 60_000 })) return reply;

    if (!isValidUuid(req.params.id)) {
      return reply.code(400).send({ error: `ID de sessão inválido: "${req.params.id}".` });
    }

    const session = await query(
      `SELECT id, status, narrator_ids, mission_id FROM session_logs WHERE id = $1 AND deleted_at IS NULL`,
      [req.params.id],
    );
    if (!session.rows.length) return reply.code(404).send({ error: 'Sessão não encontrada.' });

    const sl = session.rows[0];

    if (sl.status !== 'open') {
      return reply.code(409).send({ code: 'SESSION_CLOSED', error: `Sessão já está com status "${sl.status}" e não aceita novos eventos.` });
    }

    if (!isFoundryOrigin && !isGMPrincipal(req.user) && !sl.narrator_ids.includes(req.user.id)) {
      return reply.code(403).send({ error: 'Você não é narrador desta sessão.' });
    }

    const {
      eventType,
      actorId        = null,
      actorName      = null,
      foundryName    = null,
      characterId    = null,
      playerId       = null,
      payload        = {},
      foundryEventId = null,
      occurredAt     = null,
    } = req.body ?? {};

    if (typeof eventType !== 'string' || !eventType.trim()) {
      return reply.code(400).send({ error: 'eventType é obrigatório.' });
    }
    if ((occurredAt !== null && (typeof occurredAt !== 'string' || !Number.isFinite(Date.parse(occurredAt)))) ||
        [actorId,actorName,foundryName,foundryEventId].some(v => v !== null && (typeof v !== 'string' || !v.trim()))) {
      return reply.code(400).send({error:'Data ou identificação do evento inválida.'});
    }
    if (payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
      return reply.code(400).send({ error: 'payload deve ser um objeto.' });
    }

    if (['TABLE_SELECTED','TABLE_RELEASED'].includes(eventType.trim()))
      return reply.code(403).send({error:'Evento reservado à confirmação da mesa.'});
    const connection = ATTENDANCE_PROJECTED_TYPES.has(eventType.trim());
    const isFoundryConnection = isFoundryOrigin && connection;
    if (!isFoundryOrigin && ((playerId && !isValidUuid(playerId)) || (characterId && !isValidUuid(characterId)))) {
      return reply.code(400).send({error:'Identificação inválida.'});
    }
    const owner = actorId ? await resolveActorOwnership(actorId,isFoundryOrigin ? req.body.worldId : null) : null;
    // Never infer ownership from a display name or from IDs provided by the module.
    let resolvedPlayerId = owner?.userId ?? (!isFoundryOrigin ? playerId : null);
    let resolvedCharacterId = owner?.characterId ?? (!isFoundryOrigin ? characterId : null);
    if (!isFoundryOrigin && ((playerId && playerId !== resolvedPlayerId) || (characterId && characterId !== resolvedCharacterId))) {
      return reply.code(400).send({error:'Ator e ficha incompatíveis.'});
    }
    if (resolvedCharacterId && !owner) {
      const pc=(await query('SELECT user_id FROM player_characters WHERE id=$1 AND active AND NOT retired AND NOT COALESCE(dead,false)',[resolvedCharacterId])).rows[0];
      if (!pc?.user_id || (playerId && pc.user_id!==playerId)) return reply.code(400).send({error:'Ficha incompatível com o jogador.'});
      resolvedPlayerId=pc.user_id;
    }
    if (connection && resolvedPlayerId && sl.mission_id) {
      const seat = await query(`SELECT 1 FROM session_logs s
        JOIN mission_participants p ON p.mission_id=s.mission_id AND p.user_id=$2 AND p.type='PLAYER' AND p.approval_status='APPROVED'
        LEFT JOIN session_character_roster r ON r.session_id=s.id AND r.user_id=p.user_id
        WHERE s.id=$1 AND $2=ANY(s.player_ids) AND ($3::uuid IS NULL OR r.character_id IS NULL OR r.character_id=$3)`,
        [sl.id,resolvedPlayerId,resolvedCharacterId]);
      if (!seat.rows.length) {
        if (!isFoundryOrigin) return reply.code(400).send({error:'Jogador ou ficha fora da sessão.'});
        resolvedPlayerId=null;
        resolvedCharacterId=null;
      }
    }
    const resolvedActorName = owner?.actorName ?? actorName;
    const resolvedIdentity = resolvedPlayerId ? {playerId:resolvedPlayerId,characterId:resolvedCharacterId} : null;
    const basePayload = {...(payload ?? {})};
    if(isFoundryConnection) {
      // Labels and client-provided Nimrod IDs are never an identity proof.
      for(const field of ['user_id','user_name','display_name','character_id','character_name','is_gm'])delete basePayload[field];
    }
    const enrichedPayload = eventType.trim() === PLAYER_HANDLERS_EVENT_TYPES.HEARTBEAT
      ? {
          ...basePayload,
          ...compactObject({
            user_id:           resolvedIdentity?.playerId ?? resolvedPlayerId,
            user_name:         resolvedIdentity?.userName,
            display_name:      resolvedIdentity?.displayName,
            character_id:      resolvedIdentity?.characterId ?? resolvedCharacterId,
            character_name:    resolvedIdentity?.characterName ?? resolvedActorName,
            foundry_user_id:   basePayload.foundry_user_id,
            foundry_user_name: basePayload.foundry_user_name ?? foundryName,
            is_gm:             basePayload.is_gm ?? (
              resolvedIdentity?.userRole ? ['GM', 'GM_PRINCIPAL'].includes(resolvedIdentity.userRole) : undefined
            ),
          }),
        }
      : basePayload;

    const saved = await transaction(async client => {
      await lockOpenSession(client, sl.id);
      const {contextId,submittedBy}=await captureContext(client,req,sl,isFoundryOrigin,resolvedIdentity);
      const {audit,visual}=contextId?splitVisualPayload(eventType.trim(),enrichedPayload):{audit:enrichedPayload,visual:null};
      const res = await client.query(
        `INSERT INTO session_events
           (session_id, mission_id, event_type, occurred_at,
            actor_id, actor_name, character_id, player_id,
            payload, foundry_event_id, context_id, submitted_by, schema_version)
         VALUES ($1, $2, $3, COALESCE($4::timestamptz, NOW()),
                 $5, $6, $7, $8, $9, $10, $11, $12, 1)
         ON CONFLICT (foundry_event_id) DO NOTHING RETURNING *`,
        [
          req.params.id,
          sl.mission_id ?? null,
          eventType.trim(),
          occurredAt,
          actorId ?? null,
          resolvedActorName,
          resolvedCharacterId,
          resolvedPlayerId,
          JSON.stringify(audit),
          foundryEventId ?? null, contextId, submittedBy,
        ],
      );
      if (!res.rows.length) return checkReplay(client,'session_events',sl.id,req.body,resolvedPlayerId,resolvedCharacterId,audit,contextId,submittedBy,resolvedActorName);
      if(visual)await saveVisualFrame(client,{sessionId:sl.id,worldId:req.body.worldId,eventId:res.rows[0].id,visual});
      if (connection) await projectConnection(client,res.rows[0]);
      return res.rows[0];
    });
    if (saved.duplicate) return reply.code(409).send(saved);
    const event = serializeSessionEvent(saved);
    if (connection && saved.player_id && sl.mission_id) await publishSession('SESSION_CONNECTION_UPDATED',{sessionId:sl.id});
    await publishSession('SESSION_EVENT_LOGGED', { sessionId: req.params.id, event });
    return reply.code(201).send(event);
  });

  // ── GET /sessions/:id/session-events ───────────────────────────────────
  // Timeline cronológica da sessão. Filtro opcional por eventType
  // (separado por vírgula, mesmo padrão já usado em GET /missions?status=).
  fastify.get('/sessions/:id/session-events', async (req, reply) => {
    if (!requireGM(req, reply)) return reply;

    if (!isValidUuid(req.params.id)) {
      return reply.code(400).send({ error: `ID de sessão inválido: "${req.params.id}".` });
    }

    const session = await query(
      `SELECT id, narrator_ids FROM session_logs WHERE id = $1 AND deleted_at IS NULL`,
      [req.params.id],
    );
    if (!session.rows.length) return reply.code(404).send({ error: 'Sessão não encontrada.' });

    if (!isGMPrincipal(req.user) && !session.rows[0].narrator_ids.includes(req.user.id)) {
      return reply.code(403).send({ error: 'Você não é narrador desta sessão.' });
    }

    const { eventType, limit = '500' } = req.query ?? {};
    const params = [req.params.id];
    const where  = ['session_id = $1'];

    if (eventType) {
      const types = String(eventType).split(',').map(t => t.trim()).filter(Boolean);
      params.push(types);
      where.push(`event_type = ANY($${params.length})`);
    }

    const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 500, 1), 2000);
    if (req.query.technical === 'hide') where.push("event_type <> 'PLAYER_HEARTBEAT'");
    const window = eventWindow(req,params,where,'se',parsedLimit);


    const res = await query(
      `SELECT se.*, COALESCE(u.display_name, u.name) AS player_name
       FROM session_events se
       LEFT JOIN users u ON u.id = se.player_id
       WHERE ${where.join(' AND ')}
       ${window.order}`,
      params,
    );

    return window.result(res.rows,serializeSessionEvent);
  });
}
