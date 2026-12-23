# Nimrod characters in Source of Mana

## Implemented scope

- GMs release an existing side quest with `rules.execution_mode = "mana"` and an availability window.
- Any authenticated role can enroll an owned, active, living, non-retired character.
- The enrolled player launches the game using a single-use opaque ticket, valid for two minutes.
- Only the game server redeems the ticket, using its own dedicated shared secret.
- The browser sends the ticket through the existing game transport and removes it from the address bar.
- UUID-derived account/character keys persist in the existing Source of Mana SQLite database. Renaming a Nimrod character does not reset its game progression. The in-world name is the authorized Nimrod name.
- Existing movement, map, NPC, inventory and combat systems remain upstream implementations.
- The server rechecks authorization every 30 seconds. Cancellation, expiry, unlinking, death or retirement revoke access. A cached authorization lasts at most 60 seconds and never beyond the activity deadline; communication failures fail closed.
- Launch authorization is audited in the existing `activity_logs` table, including the character/player identity at that time.
- New PostgreSQL storage is limited to `mana_launch_tickets` (migration 032). No existing rows are migrated or rewritten.

## Deliberate boundaries

This is identity and GM-controlled access integration, not the complete forest quest.
NPC dialogue -> bounded exploration -> five attributed kills -> return -> completion still needs a server-side quest adapter and its tests. There is no client completion/reward endpoint.
Mana activities do not roll dice, advance legacy contribution, auto-complete on a timer, or grant D&D rewards. Expiry closes them as FAILED, not as a successful quest. Manual legacy completion is rejected.
Foundry modules, character sheets, D&D XP/gold/items and scheduled sessions are not modified. Availability is independent of narrative sessions; the current implementation does not impose a calendar lock.
Character appearance and combat statistics are Source of Mana defaults, not an automatic conversion of D&D statistics or Foundry token art.
Direct standalone login remains available in the Phase 2 demo. Enable integrated mode for a server whose access must be controlled by Nimrod; in that mode native account creation/password/token login and arbitrary character creation/selection are denied.

## Local setup with the existing Nimrod stack

Add to the existing root `.env` (never commit real secrets):

```dotenv
MANA_PUBLIC_URL=http://localhost:5184/
MANA_BRIDGE_SECRET=<dedicated random secret of at least 32 characters>
NIMROD_NETWORK=nimrod_default
```

Generate a dedicated secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
Do not reuse Foundry, Cloudflare or account tokens. Both backend and game server need the same value.

```powershell
./experiments/source-of-mana/prepare.ps1
docker compose build backend frontend
docker compose up -d db backend frontend
docker compose -f docker-compose.mana.yml build mana-server mana-web
docker compose -f docker-compose.mana.yml -f docker-compose.mana.integration.yml up -d mana-server mana-web
```

The backend runs its normal additive migrations, including 031/032. The integration overlay attaches only the game server to Nimrod's existing private network. It does not expose PostgreSQL or give the game database credentials. Adjust `NIMROD_NETWORK` if the existing stack uses a different project name.
The game at http://localhost:5184/ is launched from an enrolled side quest. Creating the quest makes it available during its configured period. Users can play asynchronously; no Foundry session is required.

For a host-based backend instead of Docker, use the base Mana compose with `MANA_INTEGRATED=true`, `MANA_NIMROD_API=http://host.docker.internal:<backend-port>` and the same secret. This internal address is never returned as the public game URL.
Production requires an HTTPS `MANA_PUBLIC_URL`, private server-to-server API reachability and correctly scoped ingress for `/mana/redeem` and `/mana/authorize`. Those endpoints are not human Cloudflare-authenticated routes; they always validate the dedicated server secret. Do not expose the origin/human trust-header authentication publicly.

## Endpoints

```text
POST /sidequests/:id/launch   { character_id } -> { url, characterName }
POST /mana/redeem            { token }        -> authorized identity + grant_id
POST /mana/authorize         { grant_id }     -> current authorization
```

The last two require `Authorization: Bearer <MANA_BRIDGE_SECRET>` and must not be called from the frontend. Redemption takes a row lock and consumes the ticket in the same transaction as the identity audit. Concurrent replays cannot both succeed. Identity contains no email or authentication tokens.

## Verification without changing the real Nimrod database

```powershell
node experiments/source-of-mana/verification/nimrod-integration.mjs
```

Requires the game images built above and installed backend dependencies. The harness creates ephemeral PostgreSQL/game verification containers and uses only fake identities. It verifies enrollment/ownership, real authenticated map entry and movement, reconnect to the same game character, concurrent single-use redemption, cancellation and prevention of automatic D&D rewards. Verification services are stopped in `finally`; normal Phase 2 containers/volumes are untouched.
Set `MANA_BROWSER_CHECK=true` and make Playwright available through `NODE_PATH` to also verify automatic web login and capture `artifacts/nimrod-character-web.png`. The test web server uses localhost:5185 and the temporary API localhost:5186. Test PostgreSQL is bound only to localhost:55436.
The browser check also needs `npm run build` in `frontend` and its installed dependencies. It opens a temporary Vite preview on localhost:5187, exercises the real player/GM components with fixture identity responses and the real side-quest endpoints, captures desktop/mobile layouts, and closes the preview afterward.

Verified locally: native map entry and movement twice with the same persistent game character, native-registration rejection, forged RPC peer arguments resolved to the real sender, concurrent redemption (one 200, one 401), web launch from the actual Nimrod button, cancellation/revocation, and unchanged D&D resource fields. Backend suite: 184 passing tests. The prototype is not enabled against the real Nimrod database by these tests.

```powershell
cd backend
npm test
cd ../frontend
npm run build
```

Browser export limitations and upstream licensing remain as documented in the experiment README. Successful entry/movement does not certify every upstream combat/NPC quest. The original Nimrod stack must already start successfully; this integration does not repair unrelated startup issues.
