import { listWorldReplays, loadReplay } from '../services/sessionReplay.js';
import { selectTable, tableChoices } from '../services/sessionContext.js';
import { isGM } from '../lib/roles.js';
import { publishSession } from '../services/sessionAudit.js';
import { query } from '../db/index.js';
import { isFoundryRequest } from '../lib/foundryAuth.js';
import { fail, requireUuid,validateRequestBody } from '../services/missionRules.js';
import { createIdentityProof, approveIdentityProof, redeemIdentityProof, foundryClient } from '../services/foundryIdentity.js';
import { transitionMission } from '../services/missionBoard.js';
import { attendanceList, confirmAttendance, recordConnection } from '../services/missionAttendance.js';
import { broadcast, sendToUser } from '../ws/broadcast.js';
import { emailAvailable } from '../services/notifier/email.js';
import { assertRateLimit } from '../middleware/rateLimit.js';
export async function missionIntegrationRoutes(fastify) {
  fastify.addHook('preValidation', async req => {
    if (req.params.id !== undefined) requireUuid(req.params.id);
    validateRequestBody(req.body);
  });
  fastify.get('/notifications', async req => ({
    items: (await query(`SELECT n.id,n.mission_id,n.type,n.message,n.read_at,n.created_at,m.title AS mission_title,
        (count(*) FILTER (WHERE n.read_at IS NULL) OVER ())::int AS unread_count
      FROM user_notifications n LEFT JOIN missions m ON m.id=n.mission_id
      WHERE n.user_id=$1 ORDER BY n.read_at IS NULL DESC,n.created_at DESC,n.id DESC LIMIT 100`, [req.user.id])).rows,
    emailAvailable: emailAvailable()
  }));
  fastify.patch('/notifications/:id', async req => {
    const result = await query('UPDATE user_notifications SET read_at=COALESCE(read_at,NOW()) WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id, req.user.id]);
    if (!result.rows[0]) fail(404, 'Notificação não encontrada.');
    sendToUser(req.user.id, 'NOTIFICATIONS_CHANGED', {});
    return {
      read: true
    };
  });
  fastify.post('/foundry/identity/:id/approve', async req => approveIdentityProof(req.params.id, req.user));
  fastify.get('/foundry/identity/:id', async req => {
    const proof = (await query('SELECT world_id,foundry_user_id,requested_gm,expires_at FROM foundry_identity_proofs WHERE id=$1 AND consumed_at IS NULL AND expires_at>NOW()', [req.params.id])).rows[0];
    if (!proof) fail(410, 'Associação expirada ou indisponível.');
    return proof;
  });
  fastify.get('/foundry/identity-links', async req => (await query('SELECT world_id,foundry_user_id,verified_at FROM foundry_user_links WHERE user_id=$1', [req.user.id])).rows);
  fastify.delete('/foundry/identity-links/:worldId', async req => {
    await query('DELETE FROM foundry_user_links WHERE world_id=$1 AND user_id=$2', [req.params.worldId, req.user.id]);
    return {
      revoked: true
    };
  });
  fastify.post('/nimrod/identity/proofs', async (req, reply) => {
    if (!(await isFoundryRequest(req))) return reply.code(401).send({
      error: 'Invalid API key.'
    });
    if (!assertRateLimit(req, reply, 'foundry:identity', {
      limit: 20,
      windowMs: 60000
    })) return reply;
    return createIdentityProof(req.body || {});
  });
  fastify.post('/nimrod/identity/:id/redeem', async (req, reply) => {
    if (!assertRateLimit(req, reply, 'foundry:redeem', {
      limit: 60,
      windowMs: 60000
    })) return reply;
    return redeemIdentityProof(req.params.id, req.body?.secret);
  });
  fastify.get('/nimrod/missions/replays', async req=>{
    const {user,worldId}=await foundryClient(req);
    return listWorldReplays(user,worldId);
  });
  fastify.get('/nimrod/sessions/:id/replay',async(req,reply)=>{
    const {user,worldId}=await foundryClient(req);
    return loadReplay(req,reply,user,worldId);
  });
  fastify.get('/nimrod/missions', async req => {
    const {user,worldId}=await foundryClient(req);
    return tableChoices(user,worldId);
  });
  for (const action of ['select','release']) {
    fastify.post('/nimrod/sessions/:id/'+action, async req=>{
      const identity=await foundryClient(req);
      const result=await selectTable(req.params.id,identity,req.body ?? {},action==='release');
      await publishSession('SESSION_AUDIT_CHANGED',{sessionId:req.params.id});
      return result;
    });
  }
  for (const [path, action] of Object.entries({
    start: 'START',
    pause: 'PAUSE',
    finish: 'FINISH'
  })) {
    fastify.post(`/nimrod/missions/:id/${path}`, async req => {
      const {
        user
      } = await foundryClient(req);
      if (!isGM(user)) fail(403,'Conta de narrador necessária.');
      const result = await transitionMission(req.params.id, user, action, req.body || {}, true);
      const {
        getMissionWithCounts,
        serializeSessionSummary
      } = await import('./missions.js');
      const mission = await getMissionWithCounts(req.params.id, user.id);
      broadcast('MISSION_UPDATED', {
        id: mission.id
      });
      if (result.session && !result.reused) await publishSession(action === 'START' ? 'SESSION_CREATED' : 'SESSION_CLOSED', serializeSessionSummary(result.session));
      return {
        ...result,
        mission
      };
    });
  }
  fastify.get('/nimrod/sessions/:id/attendance', async req => attendanceList(req.params.id, (await foundryClient(req)).user));
  fastify.post('/nimrod/sessions/:id/attendance', async req => {
    const {
      user
    } = await foundryClient(req);
    const attendance = await confirmAttendance(req.params.id, user, req.body?.userId || user.id, req.body?.confirmed, req.body?.reason);
    await publishSession('SESSION_ATTENDANCE_UPDATED', {
      sessionId: req.params.id
    });
    return {
      attendance
    };
  });
  fastify.post('/nimrod/sessions/:id/connection', async req => {
    const {user,worldId}=await foundryClient(req);
    const result = await recordConnection(req.params.id, {
      userId: user.id,
      eventType: req.body?.eventType, worldId, contextId:req.body?.contextId
    });
    if(result.persisted) await publishSession('SESSION_AUDIT_CHANGED',{sessionId:req.params.id});
    if (result.persisted) await publishSession('SESSION_CONNECTION_UPDATED', {
      sessionId: req.params.id
    });
    return result;
  });
  fastify.get('/sessions/:id/attendance', async req => attendanceList(req.params.id, req.user));
  fastify.post('/sessions/:id/attendance', async req => {
    const attendance = await confirmAttendance(req.params.id, req.user, req.body?.userId || req.user.id, req.body?.confirmed, req.body?.reason);
    await publishSession('SESSION_ATTENDANCE_UPDATED', {
      sessionId: req.params.id
    });
    return {
      attendance
    };
  });
}
