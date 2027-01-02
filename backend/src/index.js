/**
 * src/index.js — entry point do servidor Nimrod.
 *
 * Arquitetura de autenticação:
 *
 *   Internet → Cloudflare Access → Cloudflare Tunnel → Fastify (localhost)
 *
 * O Fastify NÃO deve ser acessível diretamente da internet.
 * A porta 3001 não deve ser exposta no docker-compose em produção.
 * Toda a segurança de autenticação é garantida pelo Cloudflare Tunnel.
 */

import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import multipart from '@fastify/multipart';
import staticFiles from '@fastify/static';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';
import { randomUUID } from 'node:crypto';
import { installHttpDiagnostics } from './lib/httpDiagnostics.js';

import { runMigrations } from './db/index.js';
import { authenticateHttpRequest } from './middleware/httpAuth.js';
import { connectNimrodSocket } from './ws/connection.js';
import { socialHubRoom } from './services/socialHub/index.js';
import { postRoutes } from './routes/posts.js';
import { missionRoutes } from './routes/missions.js';
import { missionIntegrationRoutes } from './routes/missionIntegration.js';
import { pollRoutes } from './routes/polls.js';
import { cemeteryRoutes, cemeteryCharacterRoutes } from './routes/cemetery.js';
import { mapRoutes } from './routes/maps.js';
import { userRoutes, configRoutes } from './routes/users.js';
import { foundryRoutes } from './routes/foundry.js';
import { diaryRoutes } from './routes/diary.js';
import { profileRoutes } from './routes/profile.js';
import { startCemeteryDecay } from './jobs/cemeteryDecay.js';
import { startFoundryActorSyncJob } from './services/foundrySync.js';
import { patchNoteRoutes } from './routes/patchNotes.js';
import { sessionRoutes } from './routes/sessions.js';
import { arcRoutes }     from './routes/arcs.js';
import { startReplayRetentionWorker } from './services/replayVisualStore.js';
import { sessionEventRoutes } from './routes/sessionEvents.js';
import { calendarRoutes } from './routes/calendar.js';
import { seasonEffectsRoutes } from './routes/seasonEffects.js';
import { sideQuestRoutes } from './routes/sideQuests.js';
import { manaBridgeRoutes, manaPlayerRoutes } from './routes/mana.js';
import { startTickEngine } from './jobs/tickEngine.js';
import { startNotifierWorker } from './services/notifier/worker.js';
import { arenaRoutes } from './routes/arena.js';
import { arenaCurrencyRoutes } from './routes/arenaCurrency.js';
import { publicUploadPathAllowed } from './lib/arenaMediaPolicy.js';
import { startArenaWorker } from './jobs/arenaWorker.js';
import { startCompetitiveWorker } from './jobs/arenaCompetitiveWorker.js';


const __dirname = dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = process.env.UPLOADS_DIR || 'uploads';
mkdirSync(UPLOADS_DIR, { recursive: true });
mkdirSync(join(UPLOADS_DIR, 'avatars'), { recursive: true });
mkdirSync(join(UPLOADS_DIR, 'patch-notes'), { recursive: true });

const fastify = Fastify({
  logger: { redact: ['req.headers.authorization', 'req.headers["x-nimrod-key"]'] },
  requestIdHeader: false,
  genReqId: () => randomUUID(),
  disableRequestLogging: true,
});
installHttpDiagnostics(fastify);

// ── Plugins ───────────────────────────────────────────────────────────────────
await fastify.register(cors, {
  origin:         true,
  credentials:    false,
  methods:        ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-Nimrod-Key', 'Authorization'],
  exposedHeaders: ['X-Request-Id'],
});

await fastify.register(websocket, { options: { maxPayload: 16384 } });
fastify.addHook('onClose', async () => socialHubRoom.destroy());
await fastify.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });

await fastify.register(staticFiles, {
  root:   UPLOADS_DIR,
  prefix: '/uploads/',
  allowedPath:publicUploadPathAllowed,
});

// ── Rotas públicas (sem auth) ─────────────────────────────────────────────────
await fastify.register(configRoutes);
await fastify.register(manaBridgeRoutes);

fastify.get('/health', async () => ({ status: 'ok', ts: Date.now() }));

// ── WebSocket ─────────────────────────────────────────────────────────────────
fastify.register(async function wsPlugin(app) {
  app.get('/ws', { websocket: true }, (connection, req) => connectNimrodSocket(connection, req, app.log));
});

// ── Hook de autenticação global ───────────────────────────────────────────────
fastify.addHook('onRequest', authenticateHttpRequest);

// ── Rotas autenticadas ────────────────────────────────────────────────────────
await fastify.register(userRoutes);
await fastify.register(postRoutes);
await fastify.register(missionRoutes);
await fastify.register(missionIntegrationRoutes);
await fastify.register(pollRoutes);
await fastify.register(cemeteryRoutes);
await fastify.register(cemeteryCharacterRoutes);
await fastify.register(mapRoutes);
await fastify.register(foundryRoutes);
await fastify.register(profileRoutes);
await fastify.register(diaryRoutes);
await fastify.register(manaPlayerRoutes);
await fastify.register(sessionRoutes);
await fastify.register(sessionEventRoutes);
await fastify.register(seasonEffectsRoutes);
await fastify.register(arcRoutes);
await fastify.register(patchNoteRoutes);
await fastify.register(calendarRoutes);
await fastify.register(sideQuestRoutes);
await fastify.register(arenaRoutes);
await fastify.register(arenaCurrencyRoutes);

// ── Start ─────────────────────────────────────────────────────────────────────
try {
  await runMigrations();
  const stopReplayRetention=startReplayRetentionWorker(fastify.log);
  fastify.addHook('onClose',stopReplayRetention);
  const stopArena = startArenaWorker(fastify.log);
  const stopCompetitive = startCompetitiveWorker(fastify.log);
  fastify.addHook('onClose', stopCompetitive);
  fastify.addHook('onClose', stopArena);
  startNotifierWorker();
  startCemeteryDecay();
  startFoundryActorSyncJob();
  startTickEngine();
  await fastify.listen({
    port: parseInt(process.env.PORT) || 3001,
    host: '0.0.0.0',   // necessário para Docker — proteção é feita pelo Tunnel + firewall
  });
  console.log('🎲 Nimrod backend running on port', process.env.PORT || 3001);
} catch (err) {
  fastify.log.error(err);
  process.exit(1);
}
