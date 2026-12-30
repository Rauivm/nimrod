import { cfAuthMiddleware } from './auth.js';
import { isFoundryRequest } from '../lib/foundryAuth.js';
import { requireManaServer } from '../services/manaAccess.js';

export async function authenticateHttpRequest(req, reply) {
  const path = req.url.split('?')[0];

  // Game server calls use their dedicated credential, never a human session.
  if (req.method === 'POST' && (path === '/mana/redeem' || path === '/mana/authorize')) {
    await requireManaServer(req);
    return;
  }

  // Rotas que não precisam de autenticação
  if (
    path === '/health'              ||
    path.startsWith('/nimrod/identity/') ||
    path.startsWith('/nimrod/missions') ||
    path.startsWith('/nimrod/sessions/') ||
    path.startsWith('/nimrod/arena/currency/') || // authenticated by linked GM JWT in each route
    path === '/config'              ||
    path === '/ws'                  ||
    path.startsWith('/uploads/')    ||
    path === '/nimrod/verify'           ||
    path === '/nimrod/handshake'        ||
    path === '/nimrod/handshake/status' ||
    path === '/nimrod/session/presence' ||
    path === '/nimrod/session/status'   ||
    path === '/nimrod/session/enter'    ||
    path === '/nimrod/calendar/status'  ||
    path === '/nimrod/session/leave'    ||
    path === '/nimrod/actor-map'        ||
    path === '/foundry/push-actors'       // autenticado por X-Nimrod-Key na rota
  ) return;
  // POST /sessions/:id/events e POST /sessions/:id/session-events aceitam
  // dois caminhos de autenticação:
  // POST /sessions/:id/events aceita dois caminhos de autenticação:
  //   - Cloudflare Access (humano, via UI do Nimrod) → segue o fluxo normal abaixo
  //   - X-Nimrod-Key (módulo Foundry) → pula cfAuthMiddleware; a própria rota
  //     valida a chave novamente (via isFoundryRequest) e não depende de req.user.
  // Chave ausente ou inválida cai no fluxo normal (nega acesso não autenticado).
  if (/^\/sessions\/[^/]+\/(events|session-events)$/.test(path) && req.method === 'POST') {
    if (await isFoundryRequest(req)) return; // rota trata como origem Foundry
  }

  await cfAuthMiddleware(req, reply);
}
