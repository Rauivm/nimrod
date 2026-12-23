import { z } from 'zod';

// The allowance is limited to actor sync, including legacy browsers that send
// a complete world in one request. Other endpoints keep Fastify defaults.
export async function syncRoutes(app, { queue }) {
  // ── Schemas Zod ───────────────────────────────────────────────────────────────
  const ActorSchema = z.object({
    id:         z.string().min(1),
    name:       z.string().min(1),
    img:        z.string().nullable().optional(),
    tokenImg:   z.string().nullable().optional(),
    level:      z.number().int().min(0).optional(),
    xp:         z.number().int().min(0).optional(),
    xpNext:     z.preprocess(value => value === null || value === 0 ? 300 : value, z.number().int().min(1)).optional(),
    classe:     z.string().nullable().optional(),
    race:       z.string().nullable().optional(),
    biography:  z.string().nullable().optional(),
    isDead:     z.boolean().optional(),
    isRetired:  z.boolean().optional(),
    modifiedAt: z.number().int().nonnegative().safe().optional(),
    documentModifiedAt: z.number().int().nonnegative().safe().nullable().optional(),
    worldId: z.string().min(1).max(120).optional(),
    currency: z.object({cp:z.number().int().min(0).max(1_000_000_000).optional(),sp:z.number().int().min(0).max(1_000_000_000).optional(),ep:z.number().int().min(0).max(1_000_000_000).optional(),gp:z.number().int().min(0).max(1_000_000_000).optional(),pp:z.number().int().min(0).max(1_000_000_000).optional()}).nullable().optional(),
    abilities: z.record(z.string(), z.number()).optional(),
    arenaSource: z.object({
      combatSchema: z.literal(2).optional(),
      combatFlags: z.record(z.string(), z.unknown()).optional(),
      systemId: z.string(), systemVersion: z.string(), foundryVersion: z.string(),
      system: z.record(z.string(), z.unknown()), items: z.array(z.record(z.string(), z.unknown())).max(500),
      effects: z.array(z.record(z.string(), z.unknown())), statuses: z.array(z.string()),
    }).optional(),
  });

  const IncrementalPayload = z.object({
    actors: z.array(ActorSchema).min(1),
  });

  const FullPayload = z.object({
    actors: z.array(ActorSchema).min(1),
  });

  // ── POST /sync — incremental ──────────────────────────────────────────────────
  app.post('/sync', { bodyLimit: 16 * 1024 * 1024 }, async (req, reply) => {
    const parsed = IncrementalPayload.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn({ errors: parsed.error.issues }, '[bridge] /sync Zod rejected');
      return reply.status(400).send({ ok: false, errors: parsed.error.issues });
    }

    await queue.add(
      'sync-actors',
      { actors: parsed.data.actors, fullSync: false },
      {
        removeOnComplete: 100,
        removeOnFail:     200,
        attempts:         5,
        backoff: { type: 'exponential', delay: 2_000 },
      },
    );

    req.log.info({ queued: parsed.data.actors.length }, '[bridge] incremental queued');
    return { ok: true, queued: parsed.data.actors.length };
  });

  // ── POST /sync/full — reconciliation ─────────────────────────────────────────
  app.post('/sync/full', { bodyLimit: 16 * 1024 * 1024 }, async (req, reply) => {
    const parsed = FullPayload.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn({ errors: parsed.error.issues }, '[bridge] /sync/full Zod rejected');
      return reply.status(400).send({ ok: false, errors: parsed.error.issues });
    }

    await queue.add(
      'sync-full',
      { actors: parsed.data.actors, fullSync: true },
      {
        // Jobs de reconciliation têm prioridade mais alta
        priority:         1,
        removeOnComplete: 50,
        removeOnFail:     100,
        attempts:         5,
        backoff: { type: 'exponential', delay: 2_000 },
      },
    );

    req.log.info({ queued: parsed.data.actors.length }, '[bridge] full sync queued');
    return { ok: true, queued: parsed.data.actors.length };
  });

}
