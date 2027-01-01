/**
 * foundry-bridge/index.js
 *
 * Recebe eventos do módulo Foundry (browser → localhost:3999)
 * e enfileira jobs no BullMQ / Redis.
 *
 * Rotas:
 *  POST /sync        – incremental (debounced, 1..N actors)
 *  POST /sync/full   – reconciliation completa (todos os player chars)
 *  GET  /health      – health check
 *  GET  /admin/queues – Bull Board UI
 */

import Fastify           from 'fastify';
import cors              from '@fastify/cors';
import { syncRoutes } from './src/syncRoutes.js';
import { currencyRoutes } from './src/currencyRoutes.js';
import { missionRoutes } from './src/missionRoutes.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv            from 'dotenv';

import { syncQueue }       from './src/queue.js';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter }   from '@bull-board/api/bullMQAdapter';
import { FastifyAdapter }  from '@bull-board/fastify';

// ── Env ───────────────────────────────────────────────────────────────────────
const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../../.env') });

// ── App ───────────────────────────────────────────────────────────────────────
const app = Fastify({ logger: true });

// CORS: aceita chamadas do browser do Foundry (localhost:30000 e localhost:30001)
// e do worker (sem origem). origin: true aceita qualquer origem — seguro porque
// a porta 3999 nunca é exposta externamente (bind em 127.0.0.1).
await app.register(cors, {
  origin:  true,
  methods: ['GET', 'POST', 'OPTIONS'],
});

// ── Bull Board ────────────────────────────────────────────────────────────────
const serverAdapter = new FastifyAdapter();
serverAdapter.setBasePath('/admin/queues');
createBullBoard({ queues: [new BullMQAdapter(syncQueue)], serverAdapter });
await app.register(serverAdapter.registerPlugin(), {
  prefix:   '/admin/queues',
  basePath: '/admin/queues',
});

await app.register(syncRoutes, { queue: syncQueue });
await app.register(currencyRoutes);
await app.register(missionRoutes);

// ── GET /health ───────────────────────────────────────────────────────────────
app.get('/health', async () => ({ ok: true, ts: Date.now() }));

// ── Start ─────────────────────────────────────────────────────────────────────
// Bind em 0.0.0.0 para ser acessível pelo nginx dentro da rede Docker.
// A proteção externa é garantida pelo docker-compose:
//   - porta 3999 exposta apenas em 127.0.0.1 no host (nunca pública)
//   - nginx roteia /bridge/* → foundry-bridge:3999 (rede interna Docker)
await app.listen({ host: '0.0.0.0', port: 3999 });
