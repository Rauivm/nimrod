import type { NimrodSession } from "./types";

/**
 * Cliente HTTP para o backend real do Nimrod. NAO reimplementa autenticacao:
 * usa `credentials: "include"` para reaproveitar o cookie de sessao que o
 * resto do app ja usa. Se a autenticacao do Nimrod for por Bearer token em
 * vez de cookie, ajuste so `authHeaders()` abaixo — o resto do arquivo nao
 * precisa mudar.
 *
 * IMPORTANTE — caminhos assumidos: os endpoints abaixo (sessao/personagens e
 * selecao de personagem) assumem que o Nimrod ja tem algo equivalente.
 * Confirme e ajuste NIMROD_ENDPOINTS para o que existe de verdade no seu
 * backend antes de rodar isso contra producao.
 *
 * A conexao WebSocket da Taverna NAO passa mais por aqui: ela reaproveita o
 * `/ws` que ja existe (autenticado pelo proprio backend via header da
 * conexao — cf-access-authenticated-user-email em producao, x-dev-user/
 * DEV_USER_EMAIL em dev). Ver useTavern.ts.
 */

const API_BASE = (import.meta.env.VITE_NIMROD_API_BASE as string | undefined) ?? "";

const NIMROD_ENDPOINTS = {
  /** GET -> { userId, characters: NimrodCharacter[] }. Ajuste para o endpoint real de "meus personagens". */
  mySession: `${API_BASE}/api/me/characters`,
  /** POST { characterId } -> 204. Se o Nimrod ja tem selecao de personagem global, prefira chamar essa rota em vez desta. */
  selectCharacter: (characterId: string) => `${API_BASE}/api/characters/${characterId}/select`,
} as const;

export class NimrodApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "NimrodApiError";
  }
}

function authHeaders(): HeadersInit {
  // Cookie de sessao vai automaticamente via credentials:"include". Se o
  // backend usar Bearer token, monte o header aqui (ex: a partir de um
  // AuthContext/localStorage ja existente no resto do Nimrod) — e o unico
  // lugar que precisa mudar.
  return { "Content-Type": "application/json" };
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: authHeaders(),
    ...init,
  });
  if (res.status === 401 || res.status === 403) {
    throw new NimrodApiError("Sessao invalida ou expirada.", res.status);
  }
  if (!res.ok) {
    throw new NimrodApiError(`Falha ao chamar ${url} (HTTP ${res.status})`, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Carrega o usuario autenticado + seus personagens reais (nenhum dado inventado). */

interface BackendCharacter {
  id: string;
  foundryActorId: string | null;
  name: string;
  level: number;
  tokenImg: string | null;
  portraitImg: string | null;
}
export async function fetchMySession(): Promise<NimrodSession> {
  const characters = await request<BackendCharacter[]>(
    NIMROD_ENDPOINTS.mySession
  );

  return {
    userId: "",
    characters: characters.map((c) => ({
      id: c.id,
      userId: "",
      name: c.name,
      level: c.level,
      foundryActorId: c.foundryActorId,
      tokenImageUrl: `/api/foundry/assets?path=${encodeURIComponent(c.tokenImg ?? "")}`,
      portraitImageUrl: `/api/foundry/assets?path=${encodeURIComponent(c.portraitImg ?? c.tokenImg ?? "")}`,
    })),
  };
}
/**
 * Marca um personagem como ativo, usando o mesmo mecanismo que o resto do
 * Nimrod ja usa para selecao — se esse mecanismo for um contexto/rota
 * diferente do assumido aqui, troque so esta funcao.
 */
export function selectCharacter(characterId: string): Promise<void> {
  return request<void>(NIMROD_ENDPOINTS.selectCharacter(characterId), {
    method: "POST",
    body: JSON.stringify({ characterId }),
  });
}