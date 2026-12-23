# Source of Mana: Phase 2

For the current social lobby using real Nimrod characters, see [LOBBY.md](LOBBY.md).
The commands below describe the original standalone demo, not the integrated access mode.

Isolated local experiment. No Nimrod API, database, authentication, rewards,
Foundry module or character sheets are modified by this environment.

## Versions and layout

- Source of Mana: `095803fe9bf496cafcfeebf6a62ae591593491bf` (detached checkout).
- Godot: 4.7.1, official Linux binary and web export templates, SHA-512 verified.
- `game/`: separate, ignored upstream checkout, including license notices.
- `patches/`: reproducible local configuration patch; no custom engine.
- `docker/`: build and web hosting configuration.
- `verification/`: headless client exercising the real network protocol.

## Start

Run from the Nimrod repository root in PowerShell:

```powershell
./experiments/source-of-mana/prepare.ps1
docker compose -f docker-compose.mana.yml up -d --build mana-server mana-web
docker compose -f docker-compose.mana.yml ps
```

Open http://localhost:5184/ in a recent browser with WebGL 2 and WebAssembly
threads support. The first build downloads the approximately 1.2 GB official
template archive. The web export includes native SQLite support and needs
cross-origin isolation; Nginx supplies COOP/COEP headers on the dedicated origin.

Register a **local test account**, create a character and enter the map. Do not
reuse real account passwords. Use the existing game controls and settings.
Movement uses WASD by default. Dismiss the web welcome notice with OK; the
initial NPC dialogue locks movement until it is finished or closed with Escape.
This account is not a Nimrod or Foundry account. No side quest integration is
enabled in Phase 2. The experiment uses the original game content.

## Isolation and persistence

The Compose project is `nimrod-mana`, on its own Docker network. Only loopback
ports are published: 5184/TCP (web), 6118/TCP (WebSocket), 6119/UDP (ENet).
The web client uses `/game-ws`, proxied to `mana-server:6118`. Native clients use
ENet. Optional WebRTC/STUN is disabled in this local experiment, not in Nimrod.

The named volume `nimrod-mana_mana-data` contains the game's separate SQLite
database at `/data/SourceOfMana/testing.db`, configuration and logs. It has no
access to Nimrod PostgreSQL, Redis, uploads, credentials or Foundry data.
The server runs as a non-root user. No new production services are registered.

## Verify

```powershell
docker compose -f docker-compose.mana.yml --profile verify run --rm mana-smoke
docker compose -f docker-compose.mana.yml logs --tail 100 mana-server
```

The smoke client connects to the dedicated server over ENet, registers a unique
test account, creates a character, loads a map and sends real movement RPCs.
It closes the upstream tutorial dialogue through the existing close-context RPC
before checking movement; it does not bypass server authority or alter quest rules.
It requires both displacement and a newer server frame, fails with exit code 1
on timeout, and prints `MANA_SMOKE_PASS` on success. It never uses an embedded
offline server. It leaves test accounts only in the isolated game's database.

An existing test account/character can be used to check persistence after a
restart. Its nickname must equal the account name (maximum 28 characters):

```powershell
$env:MANA_SMOKE_ACCOUNT = 'your_local_test_account'
$env:MANA_SMOKE_PASSWORD = 'your_local_test_password'
docker compose -f docker-compose.mana.yml restart mana-server
docker compose -f docker-compose.mana.yml --profile verify run --rm mana-smoke
Remove-Item Env:MANA_SMOKE_ACCOUNT, Env:MANA_SMOKE_PASSWORD
```

Manual browser validation: register, create character, enter map, move, reload,
log in again and verify the same character is available. Open another browser
session with a different account to check multiplayer visibility.

`verification/browser-check.cjs` is an optional Playwright inspection harness
for a locally installed Playwright/Edge environment. It accepts JSON actions on
stdin and saves screenshots and console logs under ignored `artifacts/`.
Its `check` action verifies cross-origin isolation, the local WebSocket, an
in-game state, nonblank canvas pixels and absence of console/page errors.
It is not a game dependency and is not installed inside the Docker images.

## Validation on 2026-10-09

- Server: healthy, Godot 4.7.1, separate SQLite volume.
- Headless client: new account, character creation, map entry and authoritative
  movement passed; a newer server frame was required, not just client animation.
  Three consecutive repeat runs passed after fixing the harness asset-readiness
  wait. The harness also has a 90-second overall timeout and rejects offline
  fallback servers.
- Persistence: the browser-created account and character survived container
  recreation and logged in again; movement passed with the saved character.
- Web client: Edge/Chromium, 1280x720, WebGL 2, threaded WASM, native-extension
  export, local WebSocket handshake, account creation, character selection and
  WASD movement verified. COOP/COEP isolation was true.
- Final web capture: 2,420 sampled colors, 102,532 changed pixel samples between
  movement captures, zero console errors. Evidence is under `artifacts/`.
- Compose configuration and pinned-checkout preparation validated.

This is Phase 2 evidence only, not completion of the forest quest or Nimrod
authentication/reward integration. Those require authorization for later phases.

## Stop without deleting data

```powershell
docker compose -f docker-compose.mana.yml stop
```

Do not use `down -v`: it deletes the experimental game's saved accounts.

## Boundaries and known limitations

This is a local development environment, not a hardened public deployment.
There is no TLS on loopback. The game's existing independent login is used.
Nimrod SSO, authorized character linking, validated quest results, reward
idempotency and D&D progression are later phases and are not implemented here.

The upstream editor and resource loader emit invalid-UID warnings (falling back
to resource paths) and resource-leak diagnostics at shutdown. They must be
tracked separately from script/network errors; do not silently suppress them.
Phase 2 does not certify combat, quest correctness, anti-cheat or production
capacity. The authority/RPC risks identified in Phase 1 still apply.
The upstream client also warns that its web version is a showcase and can be
slower or less stable than the native client. Local browser availability is not
a guarantee of acceptable performance on every mobile device.

Code is MIT; assets have their own notices, including CC BY-SA and font/add-on
licenses. Preserve the upstream notices and credits. This local experiment
does not grant blanket permission to redistribute every asset.
# Character integration

See [INTEGRATION.md](INTEGRATION.md) for GM-released activities, authorized Nimrod characters, dedicated server authentication and isolated integration verification. Phase 2 standalone access remains the default until integrated mode is configured.
