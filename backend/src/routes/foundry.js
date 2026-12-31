import { tableAccess, tableChoices, validateLaunch } from '../services/sessionContext.js';
import { recordConnection } from '../services/missionAttendance.js';
import { query } from '../db/index.js';
import { signFoundryToken, verifyFoundryToken } from '../services/foundryAuth.js';
import { resolveFoundryMapping } from '../services/foundryMap.js';
import { readFoundryActorsDb, syncFoundryActors, upsertFoundryActors } from '../services/foundrySync.js';
import { isFoundryRequest } from '../lib/foundryAuth.js';
import { isGM, isGMPrincipal, isAdmin, requireGM, requireGMPrincipal, requireAdmin } from '../lib/roles.js';
import { getCalendarState, getSeasonKey } from '../services/calendarService.js';

// The configured world disambiguates multiple links. Never infer a session from a world.
async function launchWorld(user) {
  const configured=(await query('SELECT world FROM user_foundry_map WHERE email=$1',[user.email])).rows[0]?.world;
  const links=(await query('SELECT world_id FROM foundry_user_links WHERE user_id=$1',[user.id])).rows;
  if(!links.length)return configured || 'main';
  if(links.some(l=>l.world_id===configured))return configured;
  // A single verified link supersedes a stale legacy world mapping.
  // Multiple verified worlds still need an explicit matching mapping.
  if(links.length===1)return links[0].world_id;
  throw Object.assign(new Error('Confira o mundo associado à conta em Gerenciar associações.'),{statusCode:409});
}

function resolveFoundryLaunchUrl() {
  const publicUrl = process.env.FOUNDRY_PUBLIC_URL?.trim();
  if (publicUrl) return publicUrl.replace(/\/$/, '');

  const configuredUrl = process.env.FOUNDRY_URL?.trim();
  if (!configuredUrl) return null;

  const devUrl = process.env.FOUNDRY_LOCAL_URL?.trim() || process.env.FOUNDRY_DEV_URL?.trim();
  if (process.env.NODE_ENV !== 'production' && configuredUrl.includes('host.docker.internal')) {
    return (devUrl || configuredUrl.replace('host.docker.internal', 'localhost')).replace(/\/$/, '');
  }

  return configuredUrl.replace(/\/$/, '');
}

function buildFoundryLaunchUrl(baseUrl, token) {
  const base = baseUrl.replace(/\/game$/, '');
  const url = new URL(`${base}/game`);
  url.searchParams.set('t', token);
  return url.toString();
}

/**
 * Foundry VTT integration routes.
 *
 * GET  /foundry/launch            – returns signed-JWT launch URL
 * POST /nimrod/verify             – Foundry module calls to decode JWT
 * GET  /foundry/mapping           – GM: list all mappings
 * PUT  /foundry/mapping           – GM: upsert mapping
 * DELETE /foundry/mapping/:email  – GM: remove mapping
 * GET  /foundry/asset             – proxy Foundry image URLs (no filesystem)
 * GET  /nimrod/calendar/status    – estação/ano atual, p/ nimrod-bridge trocar clima via FXMaster

 */

export async function foundryRoutes(fastify) {
  // Foundry actor IDs are used by integrations. Character management lives in
  // profileRoutes and uses player_characters UUIDs instead.
  async function listFoundryActors(req) {
    const result = await readFoundryActorsDb();
    if (result.available) {
      return result.actors.map(a => ({
        id: a.id,
        name: a.name,
        img: a.img,
        tokenImg: a.tokenImg,
        token: { img: a.tokenImg },
        system: {
          details: {
            level: a.level,
            xp: a.xp,
            biography: a.biography,
          },
        },
      }));
    }

    const cached = await query(
      `SELECT foundry_actor_id AS id, name, portrait_img AS img, token_img,
              level, xp, biography
       FROM player_characters
       WHERE foundry_actor_id IS NOT NULL
       ORDER BY name ASC`,
    );
    return cached.rows.map(a => ({
      id: a.id,
      name: a.name,
      img: a.img,
      tokenImg: a.token_img,
      token: { img: a.token_img },
      system: {
        details: {
          level: a.level,
          xp: a.xp,
          biography: a.biography,
        },
      },
      cached: true,
    }));
  }

  fastify.get('/foundry/actors', listFoundryActors);


  // ── GET /nimrod/actor-map ──────────────────────────────────────────────────
  // Mapeamento direto Foundry actor._id → usuário Nimrod, usado pelo
  // PlayerMap.autoDiscover() no módulo Foundry (presença/handshake apenas —
  // eventos de recurso resolvem actorId diretamente em /sessions/:id/events
  // e não dependem deste endpoint nem do PlayerMap).
  // Autenticado via X-Nimrod-Key — não requer Cloudflare Access.
  fastify.get('/nimrod/actor-map', async (req, reply) => {
    if (!(await isFoundryRequest(req))) return reply.code(401).send({ error: 'Invalid API key.' });

    const res = await query(
      `SELECT pc.foundry_actor_id AS "actorId",
              pc.user_id          AS "userId",
              pc.name             AS "characterName",
              COALESCE(u.display_name, u.name) AS "displayName"
       FROM player_characters pc
       JOIN users u ON u.id = pc.user_id
       WHERE pc.foundry_actor_id IS NOT NULL
         AND pc.active = TRUE AND pc.retired = FALSE AND COALESCE(pc.dead, FALSE) = FALSE
       ORDER BY pc.name ASC`,
    );

    return res.rows;
  });



  // ── GET /foundry/launch ────────────────────────────────────────────────────
  fastify.get('/foundry/choices',async req=>{
    return tableChoices(req.user,await launchWorld(req.user));
  });

  fastify.get('/foundry/launch', async (req, reply) => {
    const foundryBaseUrl = resolveFoundryLaunchUrl();
    if (!foundryBaseUrl) {
      return reply.code(503).send({ error: 'Foundry URL is not configured on the server.' });
    }
    const secret = process.env.FOUNDRY_JWT_SECRET;
    if (!secret) {
      return reply.code(503).send({ error: 'Foundry JWT secret is not configured.' });
    }

    const { email } = req.user;
    const sessionId=req.query?.sessionId || req.query?.activeSessionId;
    if (!sessionId) return reply.code(400).send({error:'Escolha uma sessão antes de entrar na mesa.'});
    const context=await tableAccess({query},sessionId,req.user,await launchWorld(req.user),req.query?.missionId);
    const mapping = await resolveFoundryMapping(undefined, email);
    const role=context.narrator && context.worldId===mapping.world ? mapping.role : "PLAYER";
    const sessionContext = {...context, activeSessionId:sessionId,userId:req.user.id};
    const token   = signFoundryToken({
      e:         email,
      r:         role,
      w:         context.worldId,
      a:         null,
      email,
      role,
      world:     context.worldId,
      actorName: null,
      actor:     null,
      ...sessionContext,
      exp:Math.floor(Date.now()/1000)+300,
    }, secret);

    return { url: buildFoundryLaunchUrl(foundryBaseUrl, token) };
  });

  // ── POST /nimrod/verify ────────────────────────────────────────────────────
  fastify.post('/nimrod/verify', async (req, reply) => {
    const secret = process.env.FOUNDRY_JWT_SECRET;
    if (!secret) return reply.code(503).send({ error: 'Foundry JWT secret is not configured.' });

    const token = req.body?.token;
    if (!token) return reply.code(400).send({ error: 'token is required' });

    try {
      const payload = verifyFoundryToken(token, secret);
      await validateLaunch(payload);
      return reply.send(payload);
    } catch {
      return reply.code(401).send({ error: 'Invalid token' });
    }
  });

  // ── GET /foundry/mapping ───────────────────────────────────────────────────
  async function registerSessionPresence(req, reply, leaving = false) {
    const secret = process.env.FOUNDRY_JWT_SECRET;
    if (!secret) return reply.code(503).send({ error: 'Foundry JWT secret is not configured.' });

    const token = req.body?.token;
    if (!token) return reply.code(400).send({ error: 'token is required' });

    let payload;
    try {
      payload = verifyFoundryToken(token, secret);
    } catch {
      return reply.code(401).send({ error: 'Invalid token' });
    }

    const sessionId = payload.sessionId || payload.activeSessionId;
    const missionId = payload.missionId ?? null;
    const userId = payload.userId ?? null;
    if (!sessionId || !missionId || !userId) return reply.code(400).send({ error:'Token sem contexto de sessão.' });
    await validateLaunch(payload);
    const result = await recordConnection(sessionId,{ userId,worldId:payload.world,contextId:payload.contextId,eventType:leaving?'leave':'enter' });
    return { ok:true,...result };
  }

  fastify.post('/nimrod/session/enter', async (req, reply) => registerSessionPresence(req, reply, false));
  fastify.post('/nimrod/session/leave', async (req, reply) => registerSessionPresence(req, reply, true));

  // ── POST /nimrod/handshake ─────────────────────────────────────────────────
  // Chamado pelo módulo Foundry ao inicializar.
  // Gera um código curto, armazena o estado do mundo e retorna o código.
  // Autenticado via X-Nimrod-Key. Não requer auth Cloudflare/Nimrod.
  //
  // Body: { worldId, gmName?, players?, tokens? }
  // Retorna: { code, expiresAt }
  fastify.post('/nimrod/handshake', async (req, reply) => {
    if (!(await isFoundryRequest(req))) return reply.code(401).send({ error: 'Invalid API key.' });

    const { worldId, gmName = null, players = [], tokens = [] } = req.body ?? {};
    if (!worldId?.trim()) return reply.code(400).send({ error: 'worldId é obrigatório.' });

    // Limpa handshakes expirados do mesmo mundo (housekeeping inline)
    await query(
      `DELETE FROM foundry_handshakes
       WHERE world_id = $1 AND expires_at <= NOW() AND claimed_at IS NULL`,
      [worldId.trim()],
    );

    // Gera código único de 7 caracteres (sem 0/O/1/I para legibilidade)
    const ALPHABET = 'ACDEFGHJKLMNPQRTUVWXYZ234679';
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    let code;
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = Array.from({length:7},()=>ALPHABET[Math.floor(Math.random()*ALPHABET.length)]).join('');
      // A collision must never detach a previous table, including non-expiring codes.
      const inserted=await query(`INSERT INTO foundry_handshakes(code,world_id,gm_name,players,tokens,expires_at)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(code) DO NOTHING RETURNING code`,
        [candidate,worldId.trim(),gmName,JSON.stringify(players),JSON.stringify(tokens),expiresAt.toISOString()]);
      if(inserted.rowCount){code=candidate;break;}
    }
    if (!code) return reply.code(503).send({error:'Não foi possível gerar código. Tente novamente.'});
    req.log.info({ worldId }, 'foundry handshake created');
    return reply.code(201).send({ code, expiresAt: expiresAt.toISOString() });
  });

  // ── GET /nimrod/handshake/status ───────────────────────────────────────────
  // Polling do módulo Foundry — verifica se o GM já vinculou a sessão.
  // Autenticado via X-Nimrod-Key. Não requer auth Cloudflare/Nimrod.
  //
  // Query: ?code=XXXXXXX
  // Retorna:
  //   { linked: false }                              → aguardando GM digitar o código
  //   { linked: true, sessionId, missionId }         → sessão vinculada
  //   404                                            → código não encontrado ou expirado
  fastify.get('/nimrod/handshake/status', async (req, reply) => {
    if (!(await isFoundryRequest(req))) return reply.code(401).send({ error: 'Invalid API key.' });

    const { code } = req.query;
    if (!code?.trim()) return reply.code(400).send({ error: 'code é obrigatório.' });

    const res = await query(
      `SELECT fh.code, fh.world_id, fh.claimed_at, fh.session_id, fh.expires_at,
              sl.mission_id, sl.status AS session_status
       FROM foundry_handshakes fh
       LEFT JOIN session_logs sl ON sl.id = fh.session_id
       WHERE fh.code = $1`,
      [code.trim().toUpperCase()],
    );

    if (!res.rows.length) return reply.code(404).send({ error: 'Código não encontrado.' });

    const hs = res.rows[0];

    if(req.query.worldId && hs.world_id!==req.query.worldId)return reply.code(404).send({error:'Código inválido neste mundo.'});
    if ((hs.expires_at && new Date(hs.expires_at) <= new Date()) || (hs.session_id && hs.session_status !== 'open')) {
      return reply.code(404).send({ error: 'Código expirado.' });
    }

    if (!hs.claimed_at || !hs.session_id) {
      return { linked: false };
    }

    return {
      linked:        true,
      sessionId:     hs.session_id,
      missionId:     hs.mission_id    ?? null,
      sessionStatus: hs.session_status ?? null,
    };
  });

  // ── POST /nimrod/session/presence ──────────────────────────────────────────
  // Registra eventos de presença do módulo Foundry em session_attendance.
  // Autenticado via X-Nimrod-Key. Não requer auth Nimrod/CF.
  //
  // Body: { sessionId, eventType, foundryUserId, foundryName, characterName?,
  //         actorId?, hp?, occurredAt? }
  // eventType: 'enter' | 'leave' | 'reconnect'
  //
  // Compatibilidade para mesas antigas sem vínculo autenticado.
  fastify.post('/nimrod/session/presence', async (req, reply) => {
    if (!(await isFoundryRequest(req))) return reply.code(401).send({ error: 'Invalid API key.' });

    const { sessionId,eventType,actorId } = req.body || {};
    // Actor ID must already belong to a synchronized Nimrod account. Names are labels only.
    return { ok:true,...await recordConnection(sessionId,{ actorId,eventType }) };
  });

  // ── GET /nimrod/calendar/status ─────────────────────────────────────────────
  // Consulta a estação/ano atual — usado pelo nimrod-bridge para decidir
  // quando trocar o clima via FXMaster.
  // Autenticado via X-Nimrod-Key. Não requer auth Nimrod/CF.
  fastify.get('/nimrod/calendar/status', async (req, reply) => {
    if (!(await isFoundryRequest(req))) return reply.code(401).send({ error: 'Invalid API key.' });

    const state = await getCalendarState();
    return {
      seasonKey: getSeasonKey(state.season),
      season: state.season,
      year: state.year,
      weekOfSeason: state.weekOfSeason,
      currentSession: state.currentSession,
      sessionsUntilNextSeason: state.sessionsUntilNextSeason,
      nextSeasonKey: getSeasonKey(state.nextSeason),
    };
  });

  // ── GET /nimrod/session/status ─────────────────────────────────────────────
  // Consulta o status de uma sessão — usado pelo nimrod-bridge para detectar
  // quando a sessão foi encerrada no Nimrod.
  // Autenticado via X-Nimrod-Key. Não requer auth Nimrod/CF.
  //
  // Query: ?sessionId=<uuid>
  fastify.get('/nimrod/session/status', async (req, reply) => {
    if (!(await isFoundryRequest(req))) return reply.code(401).send({ error: 'Invalid API key.' });

    const { sessionId } = req.query;
    if (!sessionId) return reply.code(400).send({ error: 'sessionId é obrigatório.' });

    const res = await query(
      `SELECT id, status, closed_at FROM session_logs WHERE id = $1 AND deleted_at IS NULL`,
      [sessionId],
    );
    if (!res.rows.length) return reply.code(404).send({ error: 'Sessão não encontrada.' });

    const sl = res.rows[0];
    return { sessionId: sl.id, status: sl.status, closedAt: sl.closed_at ?? null };
  });

  fastify.get('/foundry/mapping', async (req, reply) => {
    if (!isGM(req.user)) return reply.code(403).send({ error: 'GM only' });
    const result = await query(
      `SELECT email, role, world, actor_name AS "actorName" FROM user_foundry_map ORDER BY email`,
    );
    return result.rows;
  });

  // ── PUT /foundry/mapping ───────────────────────────────────────────────────
  fastify.put('/foundry/mapping', async (req, reply) => {
    if (!isGM(req.user)) return reply.code(403).send({ error: 'GM only' });

    const { email, role, world, actorName } = req.body ?? {};
    if (!email || !role || !world) {
      return reply.code(400).send({ error: 'email, role and world are required' });
    }

    const result = await query(
      `INSERT INTO user_foundry_map (email, role, world, actor_name)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET
         role = EXCLUDED.role, world = EXCLUDED.world, actor_name = EXCLUDED.actor_name
       RETURNING email, role, world, actor_name AS "actorName"`,
      [email, role, world, actorName ?? null],
    );
    return result.rows[0];
  });

  // ── DELETE /foundry/mapping/:email ─────────────────────────────────────────
  fastify.delete('/foundry/mapping/:email', async (req, reply) => {
    if (!isGM(req.user)) return reply.code(403).send({ error: 'GM only' });

    const result = await query(
      'DELETE FROM user_foundry_map WHERE email = $1 RETURNING email',
      [req.params.email],
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: 'Mapping not found' });
    return { deleted: req.params.email };
  });

  // ── GET /foundry/asset ─────────────────────────────────────────────────────
  // Proxies Foundry-hosted image URLs to avoid CORS issues in the browser.
  // The `path` param is a URL path as served by Foundry (e.g. /worlds/my-world/tokens/hero.png).
  // The asset is fetched from FOUNDRY_URL and streamed to the client.
  // NO filesystem access — works while Foundry is open.
  async function proxyFoundryAsset(req, reply) {
    const { path: assetPath } = req.query;
    if (!assetPath) return reply.code(400).send({ error: 'path is required' });

    const foundryBase = (process.env.FOUNDRY_PUBLIC_URL || process.env.FOUNDRY_URL)?.replace(/\/$/, '');
    if (!foundryBase) return reply.code(503).send({ error: 'FOUNDRY_URL not configured' });

    // Only allow relative paths (no external URLs via this proxy)
    if (/^https?:\/\//i.test(assetPath)) {
      return reply.code(400).send({ error: 'Absolute URLs not allowed' });
    }

    // Prevent path traversal
    const safe = assetPath.replace(/\.\./g, '').replace(/^\/+/, '/');
    const url  = `${foundryBase}${safe.startsWith('/') ? safe : `/${safe}`}`;

    const timeout    = parseInt(process.env.FOUNDRY_SYNC_TIMEOUT_MS) || 10_000;
    const controller = new AbortController();
    const timer      = setTimeout(() => controller.abort(), timeout);

    try {
      const upstream = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (!upstream.ok) return reply.code(upstream.status).send({ error: 'Asset not found in Foundry' });

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      reply.header('Content-Type', contentType);
      reply.header('Cache-Control', 'public, max-age=3600');

      // Stream response body
      return reply.send(upstream.body);
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') return reply.code(504).send({ error: 'Foundry asset request timed out' });
      return reply.code(502).send({ error: 'Could not reach Foundry' });
    }
  }

  fastify.get('/foundry/asset', proxyFoundryAsset);
  fastify.get('/foundry/assets', proxyFoundryAsset);
  // ── POST /foundry/push-actors ──────────────────────────────────────────────
  fastify.options('/foundry/push-actors', async (req, reply) => {
    reply
      .header('Access-Control-Allow-Origin', '*')
      .header('Access-Control-Allow-Headers', 'Content-Type, X-Nimrod-Key')
      .header('Access-Control-Allow-Methods', 'POST, OPTIONS')
      .send();
  });

  // Combat projections contain the actor's items and can exceed Fastify's 1 MiB
  // default. Keep the larger allowance confined to this authenticated endpoint.
  fastify.post('/foundry/push-actors', { bodyLimit: 16 * 1024 * 1024 }, async (req, reply) => {
    reply.header('Access-Control-Allow-Origin', '*');

    if (!(await isFoundryRequest(req))) {
      if (!process.env.FOUNDRY_API_KEY?.trim()) {
        req.log.error('FOUNDRY_API_KEY is not set');
        return reply.code(503).send({ error: 'Service not configured' });
      }
      req.log.warn({ ip: req.ip }, 'push-actors: invalid API key');
      return reply.code(401).send({ error: 'Invalid API key' });
    }

    const actors = Array.isArray(req.body?.actors) ? req.body.actors : [];

    if (!actors.length) {
      return reply.code(400).send({ error: 'actors array is required and must be non-empty' });
    }

    const result = await upsertFoundryActors(actors);

    req.log.info({ ...result }, 'push-actors complete');
    return { ok: true, ...result };
  });

  fastify.post('/foundry/actors/sync', async (req, reply) => {
    if (!isGM(req.user)) return reply.code(403).send({ error: 'GM only' });
    return syncFoundryActors();
  });
}
