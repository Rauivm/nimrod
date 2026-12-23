# Integrated Nimrod social lobby

## Diagnosis and actual architecture

The previous `ManaAccess.launch()` only admitted enrolled characters during a Mana side quest.
The default experimental Compose also kept native game registration enabled (`MANA_INTEGRATED=false`).
The existing UUID-to-SQLite representation worked, but there was no independent lobby entry.
The global human authentication hook additionally intercepted server bridge requests; a fixed development
account masked that failure. Only POST `/mana/redeem` and `/mana/authorize` now authenticate with the
dedicated game-server credential rather than a human session. All other authentication is unchanged.

`/lobby` reads the existing authenticated `/me/characters` endpoint. One eligible character is selected
automatically; multiple characters require selection; none produces an empty-state message.
POST `/mana/launch` receives only `character_id`, derives the user from Nimrod authentication, checks
current ownership/status in PostgreSQL, and issues a two-minute single-use opaque ticket.
The existing game transport sends it to the server, which redeems it over authenticated HTTP.
The browser clears the fragment immediately. No email, password or bridge secret reaches the client.

Migration 033 extends the existing ticket table with a lobby scope, character FK, historical identity
snapshot and twelve-hour session deadline. Side-quest tickets and endpoints remain compatible.
Redemption locks the ticket and character, consumes once and records identity in existing activity logs
in one transaction. Revalidation every 30 seconds checks ownership/status/name; cached authorization
never lasts over 60 seconds. Backend outages fail closed. The game never connects to PostgreSQL.

SQLite account/character keys remain `nimrod_<UUID>`, not names. They are operational representations,
not independent credentials: integrated mode rejects native registration/password/token login and
arbitrary character selection. Rename preserves the SQLite character ID. A newer authorized connection
replaces the prior connection for the account/character and persists its local state before disconnect.
Existing Source of Mana traits, equipment and sprite rendering remain available for future appearance
customization; no D&D statistic/token conversion or character editor is introduced.

## Implemented social features

- One persistent shared `Nimrod Tavern` map/instance, reused Tiled importer, navigation, movement and sprites.
- Wooden interior, entrance, counter, three table areas/chairs, host NPC and card table on the right.
- Names above the player sprites, driven by server-resolved character names and stable actor RIDs.
- Existing proximity chat transport. Server limit: 400 characters, one line, five messages per ten seconds.
  Rich-text markup is escaped. Lobby chat stays local instead of reaching unrelated global/Discord channels.
- Native NPC dialogue with apple juice, herbal tea and water; server confirmation and speech effect.
  No inventory, payment, stat changes or economic rewards.
- Two-player highest-card game: invitation/accept/refuse, one card per participant, server shuffle/deal,
  simultaneous final revelation, ace high, ties draw. Reuses Hyland's upstream deck generator.
  Invitations expire after 45 seconds, matches after 120 seconds, results after 15 seconds.
  Nonparticipants/duplicate moves cannot play; hidden cards are not sent; disconnect removes the match.
- No side quests, Foundry writes, D&D combat, additional multiplayer service, Redis or external provider.

Pool is deliberately not implemented. No dedicated pool artwork was found during asset inspection.
An authoritative simulator would require a separate tested fixed-step ball simulation and bounded shots,
then invitations/turns on the same game transport. It is not represented as a working feature here.

## Local execution

The root `.env` needs a dedicated random `MANA_BRIDGE_SECRET` (at least 32 characters),
`MANA_PUBLIC_URL=http://localhost:5184/` and `NIMROD_NETWORK=nimrod_default`.
Do not reuse Foundry/Cloudflare credentials. Local configuration is ignored by Git.
The local overlay mounts the existing tavern experiment collision JSON to the path already required
by the unrelated Nimrod WebSocket tavern service; it fixes startup without duplicating that resource.

```powershell
./experiments/source-of-mana/prepare.ps1
docker compose -f docker-compose.yml -f docker-compose.mana.local.yml up -d --build db backend frontend foundry-redis foundry-bridge
docker compose -f docker-compose.mana.yml build mana-server mana-web
docker compose -f docker-compose.mana.yml -f docker-compose.mana.integration.yml up -d --wait mana-server mana-web
```

Open http://localhost:8088/lobby and select an owned eligible character. Entry opens the game at
http://localhost:5184/ automatically. Opening the game URL alone does not provide integrated access.
No Cloudflare tunnel is started by these commands. Production needs HTTPS, private API reachability,
normal Cloudflare authentication and loopback/private origin access as before.

The actual local PostgreSQL had five users and four linked characters before activation. A local
pre-migration pg_dump was saved under ignored `artifacts/nimrod-before-lobby.sql`. The additive
migrations did not rewrite character sheets. Treat that backup as private; do not publish it.

## Two players

In production, use two independently authenticated Nimrod accounts in separate browser profiles/devices.
Each selects its own linked character on `/lobby` and enters. Move with existing WASD/touch/click controls.
The host is at the northern counter. The card table is the right-hand table; both players approach it,
then one selects the other in the card panel and invites. The second accepts/refuses; each turns one card.

For repeatable local verification, use the isolated fixtures rather than altering real user associations:

```powershell
node experiments/source-of-mana/verification/lobby-integration.mjs
cd backend
npm test
cd ../frontend
npm run build
```

The integration harness uses ephemeral PostgreSQL/SQLite containers, the real Nimrod development
authentication middleware, real routes/services and two actual Godot clients. Fixture emails exist only
in the isolated verification database. It exercises ownership, invalid/expired/replayed tickets, concurrent
redemption, both sprites/movement/chat, refusal/acceptance/shared result, disconnect during an active
match, NPC dialogue/drink, reconnect/rename to the same character ID and immutable historical audit.

`verification/lobby-real-web.mjs` separately verifies the running, real Nimrod session and its existing
linked character through the actual frontend/browser. It does not mock identity, character selection or
launch responses. It requires Playwright available through NODE_PATH and installed Edge.
Artifacts and logs are local under `artifacts/` and ignored by Git.

### Verified results

- Backend: all 10 suites and 196 tests passed; existing tests were not changed.
- Frontend and Godot server/web Docker builds completed without script compilation errors.
- Native integration: two real Godot clients passed movement/sprite identity, proximity chat,
  invitation refusal/acceptance, shared card result, active-match disconnect cleanup and NPC drink.
- Live rename and reconnect kept the same game character ID; ownership revocation, ticket replay,
  concurrent redemption, expiry and historical identity audit passed against isolated PostgreSQL.
- Real browser: the existing authenticated account Raui entered as its owned character `Teste 5`.
  The actual frontend, launch API and game were exercised without mocked responses or fixture identity.
  Desktop game and desktop/mobile React entry screenshots were inspected. This is not an iOS device test.

Logs: `lobby-backend-tests.log`, `lobby-build.log`, `lobby-integration.log`, `lobby-real-web.log`.
Screenshots: `lobby-real-desktop.png`, `lobby-real-mobile.png`, `lobby-real-game.png`.

## Browser and remaining limits

WebSocket export has been exercised; ENet remains available for native clients. Web export uses
WebGL2, WebAssembly threads and GDExtension, requiring COOP/COEP headers and a compatible browser.
The existing Nginx template preserves those headers. HTTPS/WSS are necessary in production.
The React entry is responsive; no claim is made of compatibility with every iPhone/Android browser.
Game appearance/stats remain Source of Mana defaults, not Foundry token art or D&D sheets.
NPC/card state is ephemeral and safely cleared on server restart; existing game representation persists.

The existing TickEngine logs a missing `jobs/reportEngine.js` import for older activities. This is unrelated
to lobby access and was not repaired here. Unavailable Foundry assets are hidden gracefully at entry;
the integration does not require Foundry online, and no Foundry module is modified.

## Files changed for this implementation

```text
backend/migrations/033_mana_lobby_access.sql
backend/src/services/manaAccess.js
backend/src/routes/mana.js
backend/src/index.js
backend/src/app.js
backend/tests/manaLobby.test.js
frontend/src/pages/LobbyPage.jsx
frontend/src/App.jsx
frontend/src/components/Layout.jsx
frontend/src/index.css
.env.example
.env (ignored, dedicated local secret; never publish)
docker-compose.mana.local.yml
docker-compose.mana.verify.yml
experiments/source-of-mana/build-lobby.mjs
experiments/source-of-mana/prepare.ps1
experiments/source-of-mana/docker/Dockerfile
experiments/source-of-mana/integration/NimrodBridge.gd
experiments/source-of-mana/integration/LobbySocial.gd
experiments/source-of-mana/integration/CardTable.gd
experiments/source-of-mana/integration/TavernKeeper.gd
experiments/source-of-mana/integration/BuildMinimap.gd
experiments/source-of-mana/patches/local-environment.patch
experiments/source-of-mana/verification/LobbyClient.gd
experiments/source-of-mana/verification/LobbyClient.tscn
experiments/source-of-mana/verification/CardTableTest.gd
experiments/source-of-mana/verification/CardTableTest.tscn
experiments/source-of-mana/verification/lobby-integration.mjs
experiments/source-of-mana/verification/lobby-real-web.mjs
experiments/source-of-mana/LOBBY.md
experiments/source-of-mana/README.md
```

The ignored upstream checkout mirrors the versioned patch (Network.gd, server/Server.gd,
client/Client.gd, gui/Gui.gd plus integration scripts). Tiled map/floorplan are generated by
build-lobby.mjs, and the minimap by the build-time Godot script. Original licenses/credits are retained;
the derived map reuses upstream CC BY-SA assets and remains CC BY-SA. Previous unrelated dirty
workspace files are preserved and not included in this change list.
