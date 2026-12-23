import { createHmac, timingSafeEqual } from "node:crypto";

// Ticket de vida curta e uso unico para autenticar o handshake do WS sem
// duplicar sessao/login: o cliente ja fez uma requisicao HTTP autenticada
// normalmente (cookie de sessao existente) para obter este ticket; o
// gateway WS so verifica a assinatura dele, sem saber nada sobre como o
// usuario fez login. Nao usa JWT de proposito (evita puxar uma dependencia
// so pra isso) — e so um HMAC sobre um payload JSON, no mesmo espirito.

export interface TavernTicketPayload {
  userId: string;
  characterId: string;
  exp: number; // epoch ms
}

const DEFAULT_TTL_MS = 15_000; // ticket vale 15s — tempo mais que suficiente pra abrir o WS logo em seguida

function base64url(input: Buffer): string {
  return input.toString("base64url");
}

export function issueTavernTicket(
  secret: string,
  userId: string,
  characterId: string,
  ttlMs: number = DEFAULT_TTL_MS
): { ticket: string; expiresAt: number } {
  const payload: TavernTicketPayload = { userId, characterId, exp: Date.now() + ttlMs };
  const payloadB64 = base64url(Buffer.from(JSON.stringify(payload)));
  const signature = base64url(createHmac("sha256", secret).update(payloadB64).digest());
  return { ticket: `${payloadB64}.${signature}`, expiresAt: payload.exp };
}

export function verifyTavernTicket(secret: string, ticket: string): TavernTicketPayload | null {
  const parts = ticket.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, signature] = parts;

  const expectedSignature = base64url(createHmac("sha256", secret).update(payloadB64).digest());
  const a = Buffer.from(signature);
  const b = Buffer.from(expectedSignature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString()) as TavernTicketPayload;
    if (typeof payload.exp !== "number" || Date.now() > payload.exp) return null;
    if (typeof payload.userId !== "string" || typeof payload.characterId !== "string") return null;
    return payload;
  } catch {
    return null;
  }
}
