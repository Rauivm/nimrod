# Taverna do Grifo Dourado

Cliente real do hub social do Nimrod: a taverna é a tela onde os jogadores
se encontram e conversam antes de abrir o Foundry VTT. **Não há mais modo
de demonstração.** Sem um backend real configurado, o app não finge
funcionar — mostra os estados de carregamento/erro de verdade (ver
`src/components/StatusScreen.tsx`).

## Leia isto primeiro: o que é real e o que é referência

- **`src/`** (frontend): reescrito para falar com um backend real por
  HTTP+WebSocket, sem nenhum personagem/nome/posição inventado. Compila e
  builda limpo aqui (`tsc -b` + `vite build`), mas nunca rodou contra o
  Nimrod de verdade — este ambiente não tem acesso ao seu backend, banco
  ou sessão.
- **`server-reference/`** (backend): implementação de referência no stack
  do Nimrod (Fastify + `@fastify/websocket`), typecheca contra as
  dependências reais instaladas, mas **não é um serviço rodando** — é
  para mesclar no seu backend real. Os pontos onde ela precisa dos seus
  dados de verdade (personagens, autenticação) são interfaces explícitas,
  não implementações inventadas (ver `server-reference/README.md`).

## Rodando o frontend

```bash
npm install
cp .env.example .env.local   # aponte para o backend real (ver abaixo)
npm run dev                    # http://localhost:5183
```

Duas variáveis são obrigatórias — sem elas o app fica preso na tela de
erro, de propósito:

```bash
VITE_NIMROD_API_BASE=https://sua-api.nimrod.app
VITE_TAVERN_WS_URL=wss://sua-api.nimrod.app/api/tavern/ws
```

## Fluxo real (sem dados fictícios)

1. **Sessão.** Ao montar, o app chama `GET {NIMROD_API_BASE}/api/characters/mine`
   (ver `src/engine/nimrodApi.ts`) usando o cookie de sessão existente
   (`credentials: "include"` — não duplica autenticação). Esse caminho é
   um palpite razoável, não uma confirmação — ajuste para o endpoint real
   de "meus personagens" que o Nimrod já tem.
2. **Seleção de personagem.** 0 personagens → tela de erro. 1 → entra
   direto. Mais de 1 → `CharacterSelect` (implementação mínima; se o
   Nimrod já tem uma tela/contexto de seleção, prefira reusar aquele em
   vez deste componente local — ver comentário no arquivo).
3. **Ticket + WebSocket.** Com o personagem escolhido, o app troca a
   sessão HTTP por um ticket assinado de vida curta
   (`POST /api/tavern/ws-ticket`) e abre `VITE_TAVERN_WS_URL?ticket=...`.
   Isso existe para autenticar o WS **sem reimplementar login** — o
   ticket só carrega `userId`+`characterId` assinados.
4. **Jogo.** Token, retrato, nível e nome vêm do personagem real
   (`foundryActorId`, `tokenImageUrl`, `portraitImageUrl` — nenhum
   placeholder). Movimento por clique ou WASD/setas é só um *pedido*; a
   posição que você vê é uma predição local reconciliada contra o que o
   servidor confirma.

## Movimento: predição local + servidor autoritativo

- **Clique ou WASD/setas** (`useKeyboardMovement.ts`) chamam
  `TavernScene.setLocalTarget`/`setLocalDirection` (resposta instantânea,
  sem esperar round-trip) **e** mandam `MOVE_REQUEST`/`DIRECTION_REQUEST`
  pro servidor.
- **O cliente nunca decide a posição final.** A predição local roda a
  mesma lógica de colisão (`collision.ts`) só para não parecer travado
  enquanto o pacote viaja. Cada `PLAYER_MOVED`/`PLAYER_STOPPED`/
  `POSITION_SYNC` que chega do servidor corrige (`reconcileWithServer` em
  `TavernScene.ts`): divergência pequena → suaviza; divergência grande
  (o servidor bloqueou algo que o cliente não previu) → encaixa na hora.
- **Jogadores remotos não rodam colisão local nenhuma** — só interpolam
  a última posição que o servidor confirmou (`stepRemoteInterpolated`).
  Eles não são simulados pelo seu cliente; são renderizados a partir do
  que o servidor disse que aconteceu.
- **Velocidade máxima nunca vem do cliente.** `MOVE_REQUEST`/
  `DIRECTION_REQUEST` carregam só destino/direção — quem decide quantos
  passos isso vira é sempre o servidor (`server-reference/room.ts`,
  `MAX_SPEED_WORLD_PER_SEC`). Não há campo de velocidade pra validar
  porque não há campo de velocidade vindo de fora.

## Arquitetura

```
src/
  App.tsx, Tavern.tsx        # entrada + orquestracao de estados (sessao/selecao/erro/pronto)
  engine/
    types.ts                  # contrato real: NimrodCharacter, NimrodSession, ServerEvent, ClientEvent
    nimrodApi.ts                # REST: sessao, selecao de personagem, emissao do ws-ticket
    socket.ts                    # WebSocketTransport (unico transporte — sem mock)
    TavernScene.ts                 # PixiJS: camera + colisao + predicao local + interpolacao remota
    collision.ts                    # colisao pura (mesma copia usada no server-reference)
    useTavern.ts                      # hook: sessao -> selecao -> ws-ticket -> WS -> estado
    useKeyboardMovement.ts              # WASD/setas -> vetor de direcao
  components/
    CharacterSelect.tsx, StatusScreen.tsx   # estados reais (sem fallback pra demo)
    HeaderAndMenu.tsx, ActionBar.tsx, ChatPanel.tsx, PlayersPanel.tsx, MissionsPanel.tsx
  styles/tavern.css
assets/
  tavern.webp, tavern-collision.json    # mapa + colisao (ver server-reference/ pra copia server-side)
server-reference/                          # ver server-reference/README.md
```

**Câmera e colisão client-side não mudaram** desta rodada pra trás — só o
que alimenta a cena (personagens, movimento, chat) deixou de ser
inventado. `FLOOR_QUAD`, o sistema de cover-fit da câmera e o formato do
`tavern-collision.json` continuam os mesmos.

## O que falta pra produção

1. **Confirmar os caminhos assumidos em `nimrodApi.ts`.** `/api/characters/mine`
   e a rota de seleção de personagem são palpites — troque pelos
   endpoints reais do Nimrod.
2. **Implementar `CharacterRepository`/`TavernAuthAdapter`** no backend
   real (interfaces em `server-reference/`) usando o acesso a dados e a
   autenticação que já existem — não criar tabela nem sistema de login novos.
3. **Escala horizontal.** `server-reference/room.ts` é uma sala em
   memória de um processo só. Múltiplas instâncias precisam de
   publish/subscribe (o Redis que o bridge do Foundry já usa é o
   candidato natural).
4. **Missões.** Fora do escopo desta rodada — `MissionsPanel` fica vazio
   até existir um evento/endpoint real pra isso.
5. **Cozinha e alpendre fora da área andável** — mesma limitação de
   antes, não mexida nesta rodada (ver `assets/tavern-collision.json`).

## Testado nesta rodada

`tsc -b` + `vite build` no frontend, `npm run typecheck` no
`server-reference/` (contra as dependências reais instaladas, incluindo a
assinatura correta do handler do `@fastify/websocket` v10). **Não testado:**
qualquer coisa que dependa do backend, banco ou sessão reais do Nimrod —
não tenho acesso a eles neste ambiente.
