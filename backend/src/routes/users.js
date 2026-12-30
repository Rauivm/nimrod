import { validateUuidParams } from '../lib/validation.js';
import { query } from '../db/index.js';
import { getOnlineUserIds, broadcast } from '../ws/broadcast.js';
import { pickFallbackName } from '../middleware/auth.js';
import { isGM, isGMPrincipal, isAdmin, requireGM, requireGMPrincipal, requireAdmin } from '../lib/roles.js';

export async function userRoutes(fastify) {
  validateUuidParams(fastify, 'id');

  // ── GET /me ───────────────────────────────────────────────────────────────
  fastify.get('/me', async (req) => serializeMe(req.user));

  // ── PATCH /me/display-name ────────────────────────────────────────────────
  // First-login name assignment + general rename.
  // Empty / missing input → backend picks a random fallback (never frontend).
  fastify.patch('/me/display-name', async (req, reply) => {
    const raw = req.body?.displayName ?? req.body?.name ?? '';
    if (typeof raw !== 'string') return reply.code(400).send({ error: 'O nome deve ser um texto.' });
    const displayName = raw.trim() || pickFallbackName();

    if (displayName.length > 40) {
      return reply.code(400).send({ error: 'displayName max 40 chars' });
    }

    const res = await query(
      `UPDATE users SET display_name = $1, name = $1 WHERE id = $2 RETURNING *`,
      [displayName, req.user.id],
    );
    const u = res.rows[0];
    broadcast('DISPLAY_NAME_UPDATED', { userId: u.id, displayName: u.display_name });
    return serializeMe(u);
  });

  // ── PATCH /me  (legacy / general update, kept for compat) ─────────────────
  fastify.patch('/me', async (req, reply) => {
    const raw = req.body?.displayName ?? req.body?.name ?? '';
    if (typeof raw !== 'string') return reply.code(400).send({ error: 'O nome deve ser um texto.' });
    const displayName = raw.trim() || pickFallbackName();

    if (displayName.length > 40) {
      return reply.code(400).send({
        error: 'displayName max 40 chars',
      });
    }

    const res = await query(
      `UPDATE users
      SET display_name = $1,
          name = $1
      WHERE id = $2
      RETURNING *`,
      [displayName, req.user.id],
    );

    const u = res.rows[0];

    broadcast('DISPLAY_NAME_UPDATED', {
      userId: u.id,
      displayName: u.display_name,
    });

    return serializeMe(u);
  });

  // ── POST /me/consent ──────────────────────────────────────────────────────
  fastify.post('/me/consent', async (req, reply) => {
    if (req.body?.consent !== true) {
      return reply.code(400).send({ error: 'consent must be true' });
    }
    const res = await query(
      `UPDATE users SET lgpd_consent = TRUE, lgpd_consent_at = NOW()
       WHERE id = $1 RETURNING *`,
      [req.user.id],
    );
    return serializeMe(res.rows[0]);
  });

  // ── GET /users ─────────────────────────────────────────────────────────────
  fastify.get('/users', async () => {
    const res = await query(
      `SELECT id,
              COALESCE(display_name, name) AS "displayName",
              role,
              avatar_url
       FROM users ORDER BY display_name NULLS LAST`,
    );

    const charRes = await query(
      `SELECT id,
              user_id,
              name,
              level,
              token_img,
              portrait_img
       FROM player_characters
       WHERE user_id IS NOT NULL
         AND active = TRUE
         AND retired = FALSE
         AND dead = FALSE
       ORDER BY name ASC`,
    );

    const charsByUser = new Map();
    for (const ch of charRes.rows) {
      const list = charsByUser.get(ch.user_id) ?? [];
      list.push({
        id:          ch.id,
        name:        ch.name,
        level:       ch.level,
        tokenImg:    ch.token_img,
        portraitImg: ch.portrait_img,
      });
      charsByUser.set(ch.user_id, list);
    }

    return res.rows.map(u => ({
      id:          u.id,
      displayName: u.displayName,
      role:        u.role,
      avatarUrl:   u.avatar_url ?? null,
      characters:  charsByUser.get(u.id) ?? [],
    }));
  });

  // ── GET /online-users ──────────────────────────────────────────────────────
  fastify.get('/online-users', async () => {
    const onlineIds = getOnlineUserIds();
    if (!onlineIds.length) return [];
    const res = await query(
      `SELECT id,
              COALESCE(display_name, name) AS "displayName",
              role
       FROM users WHERE id = ANY($1) ORDER BY display_name NULLS LAST`,
      [onlineIds],
    );
    return res.rows;
  });

  // ── PATCH /users/:id/role (GM_PRINCIPAL only) ─────────────────────────────
  // GM_PRINCIPAL pode atribuir qualquer role. GM comum pode promover a GM mas
  // não pode criar outro GM_PRINCIPAL.
  fastify.patch('/users/:id/role', {
    schema: {
      body: {
        type: 'object', required: ['role'],
        properties: { role: { type: 'string', enum: ['PLAYER', 'GM', 'GM_PRINCIPAL'] } },
      },
    },
  }, async (req, reply) => {
    if (!isGM(req.user)) return reply.code(403).send({ error: 'Apenas GMs podem alterar roles.' });

    // Apenas GM_PRINCIPAL pode conceder GM_PRINCIPAL
    if (req.body.role === 'GM_PRINCIPAL' && !isGMPrincipal(req.user)) {
      return reply.code(403).send({ error: 'Apenas o GM Principal pode conceder este nível de acesso.' });
    }

    const res = await query(
      "UPDATE users SET role = $1 WHERE id = $2 AND ($3::boolean OR role <> 'GM_PRINCIPAL') RETURNING *",
      [req.body.role, req.params.id, isGMPrincipal(req.user)],
    );
    if (!res.rows.length) {
      const target = await query('SELECT id FROM users WHERE id = $1', [req.params.id]);
      if (target.rows.length) return reply.code(403).send({error:'Apenas o GM Principal pode alterar outro GM Principal.'});
      return reply.code(404).send({ error: 'User not found' });
    }

    const updated = res.rows[0];
    broadcast('ROLE_UPDATED', { userId: updated.id, role: updated.role });
    return { id: updated.id, displayName: updated.display_name, role: updated.role };
  });
}

export async function configRoutes(fastify) {
  fastify.get('/config', { preHandler: [] }, async () => ({
    foundryUrl: process.env.FOUNDRY_PUBLIC_URL || process.env.FOUNDRY_URL || null,
  }));
}

// ── Serializer ────────────────────────────────────────────────────────────────
// Single place that decides what /me returns — never exposes raw email.
function serializeMe(u) {
  return {
    id:          u.id,
    email:       maskEmail(u.email),
    role:        u.role,
    displayName: u.display_name ?? null,   // null = needs first-login modal
    avatarUrl:    u.avatar_url ?? null,
    lgpdConsent: u.lgpd_consent ?? true, // default to true for legacy users --- IGNORE ---
  };
}

function maskEmail(email) {
  const [local, domain] = email.split('@');
  return `${local.slice(0, 3)}***@${domain}`;
}
