import type { FastifyRequest } from "fastify";

// Nao duplica autenticacao: isso e so uma interface fina em cima do que o
// Nimrod ja usa (decorator/preHandler existente, ex: `fastify.authenticate`,
// verificacao de cookie de sessao, ou o header que o Cloudflare Access
// injeta — o que ja for usado no resto das rotas do Nimrod).

export interface AuthenticatedUser {
  userId: string;
}

export interface TavernAuthAdapter {
  /** Resolve o usuario autenticado a partir de uma requisicao HTTP normal (para POST /api/tavern/ws-ticket). */
  resolveUserFromRequest(request: FastifyRequest): Promise<AuthenticatedUser | null>;
}

/**
 * Stub — troque pela integracao real com a autenticacao do Nimrod. Exemplos
 * do que normalmente entra aqui:
 *   - `return { userId: request.session.userId }` se ja existe sessao Fastify;
 *   - `return { userId: request.user.id }` se ja existe um preHandler que
 *     popula request.user (decorator tipico do @fastify/jwt ou similar);
 *   - validar o header que o Cloudflare Access injeta, se a autenticacao
 *     de borda for a fonte de verdade.
 */
export class NotImplementedAuthAdapter implements TavernAuthAdapter {
  async resolveUserFromRequest(_request: FastifyRequest): Promise<AuthenticatedUser | null> {
    throw new Error(
      "TavernAuthAdapter nao implementado. Ligue isso na autenticacao/sessao " +
        "que o resto do Nimrod ja usa — nao crie um mecanismo de login novo."
    );
  }
}
