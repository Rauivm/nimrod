import { publishSession } from '../services/sessionAudit.js';
import { query, transaction } from '../db/index.js';
import { joinMission, participantAction, editMission, transitionMission, gmRequest, resolveGmRequest, vacancyAlert, missionHistory } from '../services/missionBoard.js';
import { fail,validateMissionFields,requireUuid,validateRequestBody } from '../services/missionRules.js';
import { broadcast } from '../ws/broadcast.js';
import { notifyMissionCreated, notifyNoticeCreated } from '../services/notifier/notifier.js';
import { assertRateLimit } from '../middleware/rateLimit.js';
import { isGM } from '../lib/roles.js';
import { emailAvailable } from '../services/notifier/email.js';

// Rank the whole board before pagination. A newer notice must never push an
// older booking off the home page. This query does not grant registration.
function homeBoard(sql) {
  return `WITH board AS (${sql}), personal AS (
    SELECT b.*,
      (b.kind = 'MISSION' AND (b.gm_id IS NOT DISTINCT FROM $1 OR EXISTS (
        SELECT 1 FROM mission_participants mine WHERE mine.mission_id=b.id
        AND mine.user_id=$1 AND mine.type='PLAYER' AND mine.approval_status='APPROVED'
      ))) AS confirmed,
      (SELECT c.name FROM player_characters c
        WHERE b.kind='MISSION' AND NOT b.user_joined AND b.gm_id IS DISTINCT FROM $1
          AND b.status IN ('OPEN','CLOSED','PAUSED') AND b.registrations_open
          AND (b.registration_deadline IS NULL OR b.registration_deadline > now())
          AND (b.datetime IS NULL OR b.datetime > now()) AND b.player_count < b.max_players
          AND c.user_id=$1 AND c.active AND NOT c.retired AND NOT COALESCE(c.dead,FALSE)
          AND c.level >= b.min_level AND (b.max_level IS NULL OR c.level <= b.max_level)
        ORDER BY c.updated_at DESC,c.id LIMIT 1) AS recommended_character
    FROM board b
  )
  SELECT * FROM personal
  ORDER BY CASE
    WHEN confirmed AND status='RUNNING' THEN 0
    WHEN confirmed AND datetime >= now() THEN 1
    WHEN confirmed THEN 2
    WHEN user_joined THEN 3
    WHEN recommended_character IS NOT NULL THEN 4
    ELSE 5 END,
    CASE WHEN (confirmed OR user_joined OR recommended_character IS NOT NULL)
      AND datetime >= now() THEN datetime END ASC NULLS LAST,
    created_at DESC, id DESC`;
}

function isValidDateValue(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const dt = new Date(year, month - 1, day);
  return dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
}

function isValidTimeValue(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeMissionDateTime({ datetime, date, time }) {
  if (typeof datetime === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(datetime)) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(datetime) || !Number.isFinite(Date.parse(datetime))) throw new Error('Agendamento inválido.');
    return new Date(datetime).toISOString();
  }
  let resolvedDate = String(date || '').trim();
  let resolvedTime = String(time || '').trim();

  if (datetime && (!resolvedDate || !resolvedTime)) {
    const match = String(datetime).trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?$/);
    if (!match) throw new Error('datetime must use YYYY-MM-DDTHH:MM');
    resolvedDate ||= match[1];
    resolvedTime ||= match[2];
  }

  if (!resolvedDate && !resolvedTime) return null;
  if (!resolvedDate || !resolvedTime) throw new Error('Informe data e hora juntas ou deixe ambas vazias.');

  if (!isValidDateValue(resolvedDate)) throw new Error('date must use a valid YYYY-MM-DD value');
  if (!isValidTimeValue(resolvedTime)) throw new Error('time must use a valid HH:MM value');

  return `${resolvedDate}T${resolvedTime}`;
}

export async function getMissionWithCounts(missionId, userId) {
  const res = await query(
    `SELECT m.*,
            (SELECT COALESCE(gm.display_name,gm.name) FROM users gm WHERE gm.id=m.gm_id) AS gm_name,
            COALESCE(u.display_name, u.name) AS creator_name,
            COUNT(DISTINCT mp.id) FILTER (WHERE mp.type = 'PLAYER' AND mp.approval_status = 'APPROVED') as player_count,
            COUNT(DISTINCT mp.id) FILTER (WHERE mp.type = 'RESERVE' AND mp.approval_status = 'APPROVED') as reserve_count,
            EXISTS(SELECT 1 FROM mission_participants WHERE mission_id = m.id AND user_id = $2) as user_joined,
            (SELECT type FROM mission_participants WHERE mission_id = m.id AND user_id = $2) as user_type,
            EXISTS (
              SELECT 1 FROM mission_participants
              WHERE mission_id = m.id AND user_id = $2 AND type = 'RESERVE' AND approval_status='APPROVED'
            ) AS user_is_reserve,
            ROUND(AVG(mr.stars), 1) as avg_rating,
            COUNT(DISTINCT mr.user_id) as rating_count
     FROM missions m
     JOIN users u ON u.id = m.creator_id
     LEFT JOIN mission_participants mp ON mp.mission_id = m.id
     LEFT JOIN mission_ratings mr ON mr.mission_id = m.id
     WHERE m.id = $1
     GROUP BY m.id, u.id, u.name, u.display_name`,
    [missionId, userId]
  );
  if (!res.rows[0]) return null;

  const reactions = await getReactions(missionId, userId);
  let poll = null;
  if (res.rows[0].poll_id) {
    poll = await getPollForMission(res.rows[0].poll_id, userId);
  }

  const [mission] = await attachMissionRuntime([{ ...res.rows[0], reactions, poll }], userId);
  return mission;
}

export function serializeSessionSummary(row) {
  if (!row) return null;
  return {
    id: row.id,
    arcId: row.arc_id ?? null,
    missionId: row.mission_id ?? null,
    title: row.title,
    sessionNumber: row.session_number ?? null,
    status: row.status,
    startedAt: row.started_at,
    closedAt: row.closed_at ?? null,
    eventCount: row.event_count != null ? Number(row.event_count) : 0,
  };
}

async function attachMissionRuntime(missions, userId) {
  if (!missions.length) return missions;
  const ids = missions.map(m => m.id);

  const participantRes = await query(
      `SELECT
         mp.id AS participant_id,
         mp.mission_id,
         mp.user_id,
         mp.type,
         mp.invited,
         mp.approval_status,
         mp.approved_at,
         mp.joined_at,
         u.role,
         COALESCE(u.display_name, u.name) AS player_name,
         pc.id AS character_id,
         pc.name AS character_name,
         pc.level,
         pc.token_img,
         pc.portrait_img,
         pc.active,
         pc.retired,
         pc.dead
       FROM mission_participants mp
       JOIN users u ON u.id = mp.user_id
       LEFT JOIN player_characters pc ON pc.id = mp.character_id
       WHERE mp.mission_id = ANY($1)
       ORDER BY mp.type ASC, mp.joined_at ASC`,
      [ids],
    );
  const participantRows = participantRes.rows;

  const sessionRes = await query(
      `SELECT
         COALESCE(sl.mission_id, ma.mission_id) AS resolved_mission_id,
         sl.*,
         COUNT(rd.id) AS event_count
       FROM session_logs sl
       LEFT JOIN mission_arcs ma ON ma.id = sl.arc_id
       LEFT JOIN resource_deltas rd ON rd.session_id = sl.id AND rd.deleted_at IS NULL
       WHERE sl.deleted_at IS NULL
         AND (sl.mission_id = ANY($1) OR ma.mission_id = ANY($1))
       GROUP BY sl.id, ma.mission_id
       ORDER BY sl.started_at DESC`,
      [ids],
    );
  const sessionRows = sessionRes.rows;

  const participantsByMission = new Map();
  for (const row of participantRows) {
    const list = participantsByMission.get(row.mission_id) ?? [];
    list.push({
      // Preserve the original detail endpoint's snake_case fields.
      id:row.participant_id,
      mission_id:row.mission_id,
      user_id:row.user_id,
      character_id:row.character_id ?? null,
      joined_at:row.joined_at,
      name:row.player_name,
      approval_status:row.approval_status,
      userId: row.user_id,
      type: row.type,
      invited: row.invited ?? false,
      approvalStatus: row.approval_status,
      approvedAt: row.approved_at,
      joinedAt: row.joined_at,
      playerName: row.player_name,
      role: row.role,
      isGM: isGM({ role: row.role }),
      characterId: row.character_id ?? null,
      characterName: row.character_name ?? row.player_name,
      level: row.level ?? null,
      tokenImg: row.token_img ?? null,
      portraitImg: row.portrait_img ?? null,
      active: row.active ?? true,
      retired: row.retired ?? false,
      dead: row.dead ?? false,
    });
    participantsByMission.set(row.mission_id, list);
  }

  const sessionsByMission = new Map();
  for (const row of sessionRows) {
    const missionId = row.resolved_mission_id;
    if (!missionId) continue;
    const state = sessionsByMission.get(missionId) ?? { active: null, last: null };
    if (!state.last) state.last = row;
    if (!state.active && row.status === 'open') state.active = row;
    sessionsByMission.set(missionId, state);
  }

  const gmRows = (await query(`SELECT r.*,COALESCE(u.display_name,u.name) AS name FROM mission_gm_requests r
    JOIN users u ON u.id=r.user_id WHERE r.mission_id=ANY($1) AND (r.user_id=$2 OR EXISTS(
      SELECT 1 FROM missions m WHERE m.id=r.mission_id AND m.creator_id=$2)) ORDER BY r.created_at`,[ids,userId])).rows;
  const watches = (await query('SELECT mission_id FROM mission_vacancy_alerts WHERE mission_id=ANY($1) AND user_id=$2',[ids,userId])).rows;
  return missions.map(m => {
    const sessionState = sessionsByMission.get(m.id) ?? {};
    return {
      ...m,
      gmRequests:gmRows.filter(r=>r.mission_id===m.id),
      watching: watches.some(r=>r.mission_id===m.id),
      emailAlertsAvailable:emailAvailable(),
      canManage:m.creator_id===userId || m.gm_id===userId,
      user_approval_status:participantRows.find(r=>r.mission_id===m.id && r.user_id===userId)?.approval_status ?? null,
      sessions:sessionRows.filter(r=>r.resolved_mission_id===m.id).map(serializeSessionSummary),
      participants: participantsByMission.get(m.id) ?? [],
      activeSession: serializeSessionSummary(sessionState.active),
      lastSession: serializeSessionSummary(sessionState.last),
      sessionStatus: sessionState.active ? 'open' : sessionState.last ? sessionState.last.status : null,
    };
  });
}

async function getReactions(missionId, userId) {
  try {
    const res = await query(
      `SELECT emoji,
              COUNT(*) as count,
              COUNT(*) FILTER (WHERE user_id = $2) > 0 as reacted_by_me
       FROM mission_reactions
       WHERE mission_id = $1
       GROUP BY emoji
       ORDER BY count DESC`,
      [missionId, userId]
    );
    return res.rows;
  } catch {
    return [];
  }
}

async function getPollForMission(pollId, userId) {
  try {
    const poll = await query(
      `SELECT p.*, COALESCE(u.display_name, u.name) AS creator_name,
              (SELECT option_id FROM poll_votes WHERE poll_id = p.id AND user_id = $2) as my_vote_option_id,
              (SELECT COUNT(*) FROM poll_votes WHERE poll_id = p.id) as total_votes
       FROM polls p JOIN users u ON u.id = p.creator_id WHERE p.id = $1`,
      [pollId, userId]
    );
    if (!poll.rows.length) return null;
    const opts = await query('SELECT * FROM poll_options WHERE poll_id = $1 ORDER BY id', [pollId]);
    return { ...poll.rows[0], options: opts.rows };
  } catch {
    return null;
  }
}

export async function missionRoutes(fastify) {
  fastify.addHook('preValidation',async req=>{
    for(const name of ['id','userId','requestId'])if(req.params[name]!==undefined)requireUuid(req.params[name]);
    validateRequestBody(req.body);
  });
  // GET /missions
  fastify.get('/missions', async (req) => {
    const { status, kind, before } = req.query;
    const limit = Math.min(parseInt(req.query.limit) || 30, 60);
    if(limit<1)fail(400,'Limite inválido.');
    if(kind && !['MISSION','NOTICE'].includes(kind.toUpperCase()))fail(400,'Tipo inválido.');
    if(status && status.split(',').some(s=>!['OPEN','CLOSED','RUNNING','PAUSED','FINISHED','CANCELLED'].includes(s.trim().toUpperCase())))fail(400,'Estado inválido.');
    if(before && !Number.isFinite(Date.parse(before)))fail(400,'Cursor de data inválido.');
    let sql = `
      SELECT m.*,
            (SELECT COALESCE(gm.display_name,gm.name) FROM users gm WHERE gm.id=m.gm_id) AS gm_name,
             COALESCE(u.display_name, u.name) AS creator_name,
             COUNT(DISTINCT mp.id) FILTER (WHERE mp.type = 'PLAYER' AND mp.approval_status = 'APPROVED') as player_count,
             COUNT(DISTINCT mp.id) FILTER (WHERE mp.type = 'RESERVE' AND mp.approval_status = 'APPROVED') as reserve_count,
             EXISTS(SELECT 1 FROM mission_participants mp2 WHERE mp2.mission_id = m.id AND mp2.user_id = $1) as user_joined,
             EXISTS (
               SELECT 1 FROM mission_participants
               WHERE mission_id = m.id AND user_id = $1 AND type = 'RESERVE' AND approval_status='APPROVED'
             ) AS user_is_reserve,
             ROUND(AVG(mr.stars), 1) as avg_rating
      FROM missions m
      JOIN users u ON u.id = m.creator_id
      LEFT JOIN mission_participants mp ON mp.mission_id = m.id
      LEFT JOIN mission_ratings mr ON mr.mission_id = m.id
    `;
    const params = [req.user.id];
    const where = [];

    if (status) {
      const statuses = status.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
      if (statuses.length === 1) {
        params.push(statuses[0]); where.push(`m.status = $${params.length}`);
      } else {
        params.push(statuses); where.push(`m.status = ANY($${params.length})`);
      }
    }
    if (kind)   { params.push(kind.toUpperCase());   where.push(`m.kind = $${params.length}`); }
    if (before) { params.push(before); where.push(`m.created_at < $${params.length}`); }
    if (where.length) sql += ' WHERE ' + where.join(' AND ');

    sql += ' GROUP BY m.id, u.id, u.name, u.display_name';
    sql = req.query.view === 'home' ? homeBoard(sql) : sql + ' ORDER BY m.created_at DESC';
    params.push(limit);
    sql += ` LIMIT $${params.length}`;
    const res = await query(sql, params);
    if (!res.rows.length) return [];

    const ids = res.rows.map(r => r.id);

    // Reactions — safe fallback if table doesn't exist yet
    let rxRows = [];
    try {
      const rxRes = await query(
        `SELECT mission_id, emoji,
                COUNT(*) as count,
                COUNT(*) FILTER (WHERE user_id = $2) > 0 as reacted_by_me
         FROM mission_reactions
         WHERE mission_id = ANY($1)
         GROUP BY mission_id, emoji
         ORDER BY count DESC`,
        [ids, req.user.id]
      );
      rxRows = rxRes.rows;
    } catch { /* table not migrated yet */ }

    // Polls — safe fallback
    const pollIds = res.rows.map(r => r.poll_id).filter(Boolean);
    let polls = [];
    if (pollIds.length) {
      try {
        const pRes = await query(
          `SELECT p.*,
                  (SELECT option_id FROM poll_votes WHERE poll_id = p.id AND user_id = $2) as my_vote_option_id,
                  (SELECT COUNT(*) FROM poll_votes WHERE poll_id = p.id) as total_votes
           FROM polls p WHERE p.id = ANY($1)`,
          [pollIds, req.user.id]
        );
        const optRes = await query(
          'SELECT * FROM poll_options WHERE poll_id = ANY($1) ORDER BY poll_id, id',
          [pollIds]
        );
        polls = pRes.rows.map(p => ({
          ...p,
          options: optRes.rows.filter(o => o.poll_id === p.id),
        }));
      } catch { /* polls not migrated yet */ }
    }

    const missions = res.rows.map(m => ({
      ...m,
      reactions: rxRows.filter(r => r.mission_id === m.id),
      poll: polls.find(p => p.id === m.poll_id) || null,
    }));
    return attachMissionRuntime(missions, req.user.id);
  });

  // GET /missions/:id
  fastify.get('/missions/:id', async (req, reply) => {
    const mission = await getMissionWithCounts(req.params.id, req.user.id);
    if (!mission) return reply.code(404).send({ error: 'Mission not found' });

    return mission;
  });

  // POST /missions — kind-aware, datetime optional for NOTICE
  fastify.post('/missions', async (req, reply) => {
    if (!assertRateLimit(req, reply, 'missions:create', { limit: 6, windowMs: 60_000 })) return reply;
    const {
      kind,
      title,
      description,
      datetime,
      date,
      time,
      reward,
      level,
      maxPlayers,
      maxReserves,
      pollQuestion,
      pollOptions,
    } = req.body || {};

    // Manual validation
    if (typeof title !== 'string' || !title.trim())       return reply.code(400).send({ error: 'title is required' });
    if (typeof description !== 'string' || !description.trim()) return reply.code(400).send({ error: 'description is required' });

    const resolvedKind = (kind === 'NOTICE') ? 'NOTICE' : 'MISSION';

    let resolvedDateTime = null;
    if (resolvedKind === 'MISSION') {
      try {
        resolvedDateTime = normalizeMissionDateTime({ datetime, date, time });
      } catch (err) {
        return reply.code(400).send({ error: err.message });
      }
    }

    const rules = resolvedKind === 'MISSION' ? validateMissionFields(req.body) : null;
    const deadline = req.body.registrationDeadline ? new Date(req.body.registrationDeadline) : null;
    if (deadline && !Number.isFinite(deadline.getTime())) return reply.code(400).send({ error: 'Prazo inválido.' });
    const res = await transaction(async client => {
      let pollId = null;
      const cleanOptions = Array.isArray(pollOptions) ? pollOptions.map(o => String(o).trim()).filter(Boolean) : [];
      if (typeof pollQuestion === 'string' && pollQuestion.trim() && cleanOptions.length >= 2) {
        pollId = (await client.query('INSERT INTO polls(creator_id,question) VALUES($1,$2) RETURNING id', [req.user.id,pollQuestion.trim()])).rows[0].id;
        for (const text of cleanOptions) await client.query('INSERT INTO poll_options(poll_id,text) VALUES($1,$2)',[pollId,text]);
      }
      return client.query(`INSERT INTO missions
        (creator_id,kind,title,description,datetime,reward,level,max_players,max_reserves,poll_id,
         min_players,min_level,max_level,approval_required,registration_deadline,registrations_open)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
        [req.user.id,resolvedKind,title.trim(),description.trim(),resolvedDateTime,reward?.trim() || null,
         level?.trim() || null,rules?.maxPlayers ?? 4,rules?.maxReserves ?? 2,pollId,
         rules?.minPlayers ?? null,rules?.minLevel ?? null,rules?.maxLevel ?? null,rules?.approvalRequired ?? false,deadline,resolvedKind==='MISSION']);
    });

    const mission = await getMissionWithCounts(res.rows[0].id, req.user.id);
    broadcast('MISSION_CREATED', {id:mission.id});

    // Notify Discord — split by kind
    if (resolvedKind === 'NOTICE') {
      notifyNoticeCreated(mission);
    } else {
      notifyMissionCreated(mission);
    }

    return reply.code(201).send(mission);
  });

  async function changed(id, userId) {
    const mission = await getMissionWithCounts(id,userId);
    broadcast('MISSION_UPDATED',{id:mission.id});
    return mission;
  }

  fastify.patch('/missions/:id', async req => {
    const body = { ...(req.body || {}) };
    if (body.date !== undefined || body.time !== undefined) body.datetime = normalizeMissionDateTime(body);
    // Compatibility for OPEN/CLOSED callers, without bypassing transition validation.
    if (body.status && Object.keys(body).length === 1 && ['OPEN','CLOSED'].includes(body.status)) {
      await transitionMission(req.params.id,req.user,body.status==='OPEN'?'OPEN_REGISTRATIONS':'CLOSE_REGISTRATIONS');
    } else await editMission(req.params.id,req.user,body);
    return changed(req.params.id,req.user.id);
  });

  fastify.delete('/missions/:id', async (_req, reply) => reply.code(409).send({ error: 'Use o cancelamento com motivo; o histórico da missão deve ser preservado.' }));

  fastify.post('/missions/:id/join', async (req,reply) => {
    if (!assertRateLimit(req,reply,'missions:join',{ limit:20,windowMs:60000 })) return reply;
    const result = await joinMission(req.params.id,req.user,req.body || {});
    return { ...result,mission:await changed(req.params.id,req.user.id) };
  });
  fastify.delete('/missions/:id/join', async req => {
    const result = await participantAction(req.params.id,req.user,req.user.id,'LEAVE');
    return { ...result,mission:await changed(req.params.id,req.user.id) };
  });
  fastify.patch('/missions/:id/participants/:userId', async req => {
    const result = await participantAction(req.params.id,req.user,req.params.userId,req.body?.action,req.body || {});
    return { ...result,mission:await changed(req.params.id,req.user.id) };
  });
  for (const [path,action] of Object.entries({ start:'START',pause:'PAUSE',finish:'FINISH',cancel:'CANCEL',reopen:'REOPEN',reactivate:'REACTIVATE','close-registrations':'CLOSE_REGISTRATIONS','open-registrations':'OPEN_REGISTRATIONS' })) {
    fastify.post(`/missions/:id/${path}`, async req => {
      const result = await transitionMission(req.params.id,req.user,action,req.body || {});
      const mission = await changed(req.params.id,req.user.id);
      if (result.session && !result.reused) await publishSession(action==='START'?'SESSION_CREATED':'SESSION_CLOSED',serializeSessionSummary(result.session));
      if (action === 'START') return { ...result,mission };
      return mission;
    });
  }
  // Existing invite path now invites a narrator, without inserting a player or bypassing capacity.
  fastify.post('/missions/:id/invite', async req => {
    if(req.body?.kind!=='GM')fail(409,'O convite não inscreve jogadores automaticamente. Para convidar um narrador, informe kind: GM.');
    await gmRequest(req.params.id,req.user,{ ...req.body,kind:'INVITE' });
    return changed(req.params.id,req.user.id);
  });
  fastify.post('/missions/:id/gm-requests', async req => {
    await gmRequest(req.params.id,req.user,req.body || {});
    return changed(req.params.id,req.user.id);
  });
  fastify.patch('/missions/:id/gm-requests/:requestId', async req => {
    await resolveGmRequest(req.params.id,req.user,req.params.requestId,req.body || {});
    return changed(req.params.id,req.user.id);
  });
  fastify.post('/missions/:id/alerts', async req => vacancyAlert(req.params.id,req.user,true,req.body?.emailEnabled));
  fastify.delete('/missions/:id/alerts', async req => vacancyAlert(req.params.id,req.user,false));
  fastify.get('/missions/:id/history', async req => missionHistory(req.params.id,req.user));

  // POST /missions/:id/rate
  fastify.post('/missions/:id/rate', {
    schema: { body: { type: 'object', required: ['stars'], properties: { stars: { type: 'integer', minimum: 1, maximum: 5 } } } }
  }, async (req, reply) => {
    if (!assertRateLimit(req, reply, 'missions:rate', { limit: 20, windowMs: 60_000 })) return reply;
    const { id } = req.params;
    const { stars } = req.body;
    const mission = await query('SELECT status FROM missions WHERE id = $1', [id]);
    if (!mission.rows.length) return reply.code(404).send({ error: 'Not found' });
    if (mission.rows[0].status !== 'FINISHED') return reply.code(400).send({ error: 'Mission must be finished to rate' });
    const participated = await query('SELECT 1 FROM mission_participants WHERE mission_id = $1 AND user_id = $2', [id, req.user.id]);
    if (!participated.rows.length) return reply.code(403).send({ error: 'Must have participated to rate' });
    await query(
      `INSERT INTO mission_ratings (mission_id, user_id, stars) VALUES ($1, $2, $3)
       ON CONFLICT (mission_id, user_id) DO UPDATE SET stars = $3`,
      [id, req.user.id, stars]
    );
    return { rated: true };
  });

  // POST /missions/:id/react — toggle emoji reaction
  fastify.post('/missions/:id/react', {
    schema: {
      body: {
        type: 'object',
        required: ['emoji'],
        properties: { emoji: { type: 'string', maxLength: 8 } }
      }
    }
  }, async (req, reply) => {
    if (!assertRateLimit(req, reply, 'missions:react', { limit: 80, windowMs: 60_000 })) return reply;
    const { id } = req.params;
    const { emoji } = req.body;

    const exists = await query(
      'SELECT 1 FROM mission_reactions WHERE mission_id = $1 AND user_id = $2 AND emoji = $3',
      [id, req.user.id, emoji]
    );

    if (exists.rows.length) {
      await query(
        'DELETE FROM mission_reactions WHERE mission_id = $1 AND user_id = $2 AND emoji = $3',
        [id, req.user.id, emoji]
      );
    } else {
      await query(
        'INSERT INTO mission_reactions (mission_id, user_id, emoji) VALUES ($1, $2, $3)',
        [id, req.user.id, emoji]
      );
    }

    const updated = await getMissionWithCounts(id, req.user.id);
    broadcast('MISSION_UPDATED', {id:updated.id});
    return { reactions: updated.reactions };
  });

  // POST /missions/:id/poll/vote — vote on attached poll
  fastify.post('/missions/:id/poll/vote', {
    schema: { body: { type: 'object', required: ['optionId'], properties: { optionId: { type: 'string' } } } }
  }, async (req, reply) => {
    const { id } = req.params;
    const { optionId } = req.body;

    const mission = await query('SELECT poll_id FROM missions WHERE id = $1', [id]);
    if (!mission.rows.length || !mission.rows[0].poll_id) {
      return reply.code(404).send({ error: 'No poll attached to this mission' });
    }
    const pollId = mission.rows[0].poll_id;

    const opt = await query('SELECT * FROM poll_options WHERE id = $1 AND poll_id = $2', [optionId, pollId]);
    if (!opt.rows.length) return reply.code(400).send({ error: 'Invalid option' });

    const existing = await query('SELECT option_id FROM poll_votes WHERE user_id = $1 AND poll_id = $2', [req.user.id, pollId]);

    if (existing.rows.length) {
      const old = existing.rows[0].option_id;
      if (old === optionId) {
        const updated = await getMissionWithCounts(id, req.user.id);
        return { poll: updated.poll };
      }
      await query('UPDATE poll_options SET vote_count = GREATEST(vote_count - 1, 0) WHERE id = $1', [old]);
      await query('UPDATE poll_votes SET option_id = $1 WHERE user_id = $2 AND poll_id = $3', [optionId, req.user.id, pollId]);
    } else {
      await query('INSERT INTO poll_votes (user_id, poll_id, option_id) VALUES ($1, $2, $3)', [req.user.id, pollId, optionId]);
    }
    await query('UPDATE poll_options SET vote_count = vote_count + 1 WHERE id = $1', [optionId]);

    const updated = await getMissionWithCounts(id, req.user.id);
    broadcast('MISSION_UPDATED', {id:updated.id});
    return { poll: updated.poll };
  });
}
