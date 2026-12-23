# Taverna — referencia de backend

**Isto NAO e um servico rodando.** E uma implementacao de referencia do
gateway autoritativo da Taverna, escrita no stack que o Nimrod ja usa
(Fastify + `@fastify/websocket`), pensada para ser **mesclada no backend
real** — não para rodar isolada. Typecheca limpo (`npm install && npm run
typecheck`) contra as dependencias reais, mas nunca foi executada contra
banco de dados, autenticacao ou Redis de verdade, porque este ambiente nao
tem acesso a eles.

## O que e novo de verdade (e por que)

Duas rotas, e so:

- `POST /api/tavern/ws-ticket` — troca a sessao HTTP ja autenticada por um
  ticket assinado de 15s, so pra abrir o WebSocket sem duplicar login.
- `GET /api/tavern/ws?ticket=...` — o gateway em si: valida o ticket, entra
  na sala, roda a simulacao autoritativa.

Tudo o resto (quem e o usuario, quais personagens ele tem, dados de
nivel/token/retrato) e **interface, nao implementacao** — ver secao
"O que voce precisa plugar" abaixo. Nada aqui cria uma tabela, um sistema
de login ou uma segunda fonte de verdade para personagens.

## Arquitetura

```
protocol.ts            # espelha src/engine/types.ts do frontend (o contrato)
collision.ts            # copia exata de src/engine/collision.ts (validacao autoritativa)
projection.ts            # espelha o FLOOR_QUAD de TavernScene.ts (mundo <-> pixel)
tavern-collision.json     # copia do asset do frontend (mesmo mapa, mesma verdade)
characterRepository.ts     # INTERFACE — implemente com o acesso a dados que o Nimrod ja tem
authAdapter.ts               # INTERFACE — implemente com a autenticacao que o Nimrod ja tem
wsTicket.ts                    # HMAC ticket de vida curta (unico mecanismo de auth novo)
room.ts                          # simulacao autoritativa: tick de 20Hz, colisao, velocidade maxima
tavernGateway.ts                   # plugin Fastify: registra as 2 rotas acima
index.ts                             # exports publicos
```

**Por que arquivos duplicados do frontend?** `protocol.ts`, `collision.ts`
e a logica de projecao em `projection.ts` precisam ser *exatamente* iguais
ao que o cliente usa pra prever movimento — senao a reconciliacao fica
brigando com o servidor toda hora. Hoje sao copias porque front (Vite/
browser) e back (Node/Fastify) sao projetos separados. Se isto virar
producao, promova os tres pra um pacote compartilhado (`packages/
tavern-shared` ou similar) importado dos dois lados — e a proxima coisa
que eu faria antes de ir pra producao com isso.

## O que voce precisa plugar

### 1. `CharacterRepository` (characterRepository.ts)

```ts
class RealCharacterRepository implements CharacterRepository {
  async getCharactersForUser(userId: string) {
    // reaproveite a query/servico de personagem que o Nimrod ja tem
    const rows = await db.character.findMany({ where: { userId } });
    return rows.map(toTavernCharacterSnapshot); // seu mapeador
  }
  async getCharacterById(characterId: string, userId: string) {
    const row = await db.character.findFirst({ where: { id: characterId, userId } });
    return row ? toTavernCharacterSnapshot(row) : null;
  }
}
```

`tokenImageUrl`/`portraitImageUrl`/`foundryActorId` devem vir dos campos
que a sincronizacao Foundry (bridge BullMQ/Redis) ja preenche no
personagem — nao gere/hospede nada novo aqui.

### 2. `TavernAuthAdapter` (authAdapter.ts)

```ts
class RealAuthAdapter implements TavernAuthAdapter {
  async resolveUserFromRequest(request: FastifyRequest) {
    // troque pelo que o resto das rotas do Nimrod ja usa: sessao,
    // request.user de um preHandler existente, cookie, etc.
    const userId = request.session?.userId ?? request.user?.id;
    return userId ? { userId } : null;
  }
}
```

### 3. Registro no app real

```ts
import { registerTavernGateway } from "./tavern/index.js";

await registerTavernGateway(fastify, {
  characterRepository: new RealCharacterRepository(),
  authAdapter: new RealAuthAdapter(),
  wsTicketSecret: process.env.TAVERN_WS_SECRET!, // env var, nunca hardcoded
});
```

### 4. Frontend

Aponte `.env.local` do experimento pra essas rotas reais:

```
VITE_NIMROD_API_BASE=https://sua-api.nimrod.app
VITE_TAVERN_WS_URL=wss://sua-api.nimrod.app/api/tavern/ws
```

E confira `src/engine/nimrodApi.ts` — o endpoint de listagem de personagens
(`/api/characters/mine`) e um palpite. Aponte pro que ja existe de verdade
no Nimrod.

## O que NAO fiz (de proposito)

- **Nao testei contra Postgres/Redis/sessao reais** — nao tenho acesso a
  eles neste ambiente. O que da pra garantir daqui e que o codigo
  typecheca contra as dependencias reais instaladas e que a logica de
  simulacao (colisao + velocidade) e a mesma usada e validada no cliente.
- **Nao implementei escala horizontal.** Isto e uma sala em memoria de um
  processo so. Para varias instancias atras de um load balancer, o
  `broadcast()` em `room.ts` precisa virar publish/subscribe no Redis que
  o bridge do Foundry ja usa, e o estado dos jogadores teria que ficar
  compartilhado (ou sticky sessions por sala como paliativo mais simples).
- **Nao criei um sistema de missoes.** O evento `CHAT_MESSAGE` e os de
  jogador (`PLAYER_*`, `POSITION_SYNC`) sao os "eventos minimos" pedidos;
  o painel de missoes do frontend fica vazio ate existir um evento/
  endpoint real pra isso.
- **Uma sala global.** Se o Nimrod tiver mais de uma taverna (por
  campanha, por servidor de Foundry etc.), troque o `TavernRoom` unico em
  `tavernGateway.ts` por um `Map<tavernId, TavernRoom>` — a logica de sala
  em si nao muda.
