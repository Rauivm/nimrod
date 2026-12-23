import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { FastifyInstance } from "fastify";
import websocketPlugin from "@fastify/websocket";
import { loadCollisionMap, type RawCollisionMap } from "./collision.js";
import { TavernRoom } from "./room.js";
import { issueTavernTicket, verifyTavernTicket } from "./wsTicket.js";
import type { CharacterRepository, TavernCharacterSnapshot } from "./characterRepository.js";
import type { TavernAuthAdapter } from "./authAdapter.js";
import type { ClientEvent } from "./protocol.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rawCollisionMap = JSON.parse(
  readFileSync(join(__dirname, "tavern-collision.json"), "utf-8")
) as RawCollisionMap;

export interface TavernGatewayDeps {
  characterRepository: CharacterRepository;
  authAdapter: TavernAuthAdapter;
  /** Segredo pra assinar/verificar o ws-ticket. Vem de env var (ex: process.env.TAVERN_WS_SECRET) — nunca hardcoded. */
  wsTicketSecret: string;
}

/**
 * Registra as DUAS unicas rotas novas que a Taverna precisa:
 *   POST /api/tavern/ws-ticket  — troca a sessao HTTP ja autenticada por um ticket curto
 *   GET  /api/tavern/ws         — WebSocket autoritativo (colisao, limites, velocidade)
 *
 * Tudo o mais (listar personagens do usuario, autenticacao) e reaproveitado
 * via CharacterRepository/TavernAuthAdapter — nao e criado aqui.
 */
export async function registerTavernGateway(
  fastify: FastifyInstance,
  deps: TavernGatewayDeps
): Promise<void> {
  await fastify.register(websocketPlugin);

  const collisionMap = loadCollisionMap(rawCollisionMap);
  // Uma unica sala/instancia de taverna por processo neste reference. Para
  // varias tavernas (ex: uma por campanha/servidor de Foundry), troque por
  // um Map<tavernId, TavernRoom> chaveado pelo que fizer sentido no Nimrod.
  const room = new TavernRoom(collisionMap, rawCollisionMap.imageWidth, rawCollisionMap.imageHeight);

  fastify.post<{ Body: { characterId?: string } }>("/api/tavern/ws-ticket", async (request, reply) => {
    const user = await deps.authAdapter.resolveUserFromRequest(request);
    if (!user) {
      return reply.code(401).send({ error: "unauthenticated" });
    }

    const characterId = request.body?.characterId;
    if (!characterId) {
      return reply.code(400).send({ error: "characterId obrigatorio" });
    }

    const character = await deps.characterRepository.getCharacterById(characterId, user.userId);
    if (!character) {
      // ou o personagem nao existe, ou nao pertence a esse usuario — mesma resposta pros dois casos
      return reply.code(404).send({ error: "personagem nao encontrado" });
    }

    const { ticket, expiresAt } = issueTavernTicket(deps.wsTicketSecret, user.userId, character.id);
    return reply.send({ ticket, expiresAt });
  });

  fastify.get<{ Querystring: { ticket?: string } }>(
    "/api/tavern/ws",
    { websocket: true },
    (socket, request) => {
      const payload = request.query.ticket
        ? verifyTavernTicket(deps.wsTicketSecret, request.query.ticket)
        : null;

      if (!payload) {
        socket.close(4001, "ticket invalido ou expirado");
        return;
      }

      deps.characterRepository
        .getCharacterById(payload.characterId, payload.userId)
        .then((character: TavernCharacterSnapshot | null) => {
          if (!character) {
            socket.close(4004, "personagem nao encontrado");
            return;
          }

          room.join(character, { send: (data: string) => socket.send(data) });

          socket.on("message", (raw: Buffer) => {
            try {
              const event = JSON.parse(raw.toString()) as ClientEvent;
              room.handleClientEvent(character.id, event);
            } catch (err) {
              fastify.log.warn({ err }, "[tavern] payload invalido recebido do cliente");
            }
          });

          socket.on("close", () => room.leave(character.id));
        })
        .catch((err: unknown) => {
          fastify.log.error({ err }, "[tavern] falha ao carregar personagem para o WS");
          socket.close(1011, "erro interno");
        });
    }
  );
}
