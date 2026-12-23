import { createReadStream, existsSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { createInterface } from 'readline';
import cron from 'node-cron';
import { query } from '../db/index.js';
import { broadcast } from '../ws/broadcast.js';
import { combatSource } from './arena/characterAdapter.js';
import { normalizeCurrency } from './arena/currencyService.js';

const DEFAULT_WORLD = process.env.FOUNDRY_WORLD || process.env.FOUNDRY_WORLD_ID || null;

function findFirstActorsDb(base) {
  const worldsDir = resolve(base, 'worlds');
  if (!existsSync(worldsDir)) return null;

  for (const world of readdirSync(worldsDir, { withFileTypes: true })) {
    if (!world.isDirectory()) continue;
    const candidate = resolve(worldsDir, world.name, 'packs', 'actors.db');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function actorDbPath() {
  const dataPath = process.env.FOUNDRY_DATA_PATH?.trim();
  if (!dataPath) return null;

  if (dataPath.endsWith('actors.db')) return resolve(dataPath);

  const world = DEFAULT_WORLD;
  const base = dataPath.endsWith('Data') ? dataPath : join(dataPath, 'Data');
  if (!world) return findFirstActorsDb(base);

  return resolve(base, 'worlds', world, 'packs', 'actors.db');
}

function asNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function pickLevel(system = {}) {
  return asNumber(
    system.details?.level
      ?? system.attributes?.prof
      ?? system.details?.cr,
    1,
  );
}

function toText(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(toText).filter(Boolean).join(', ') || null;
  return value.label ?? value.name ?? value.value ?? null;
}

function pickXp(system = {}) {
  const xp = system.details?.xp;
  if (typeof xp === 'object' && xp !== null) return asNumber(xp.value, 0);
  return asNumber(xp, 0);
}

function pickXpNext(system = {}) {
  const xp = system.details?.xp;
  if (typeof xp === 'object' && xp !== null) {
    return asNumber(xp.max ?? xp.next, 300);
  }
  return 300;
}

function pickBiography(system = {}) {
  const bio = system.details?.biography;
  if (typeof bio === 'string') return bio;
  if (bio?.value) return String(bio.value);
  if (bio?.public) return String(bio.public);
  return null;
}

function pickTokenImg(actor = {}) {
  return actor.tokenImg ?? actor.token_img ?? actor.token?.img ?? actor.prototypeToken?.texture?.src ?? actor.prototypeToken?.img ?? null;
}

function pickAbilities(actor, system) {
  const abilities = actor.abilities || system.abilities || {};
  return {
    str: asNumber(abilities.str?.value ?? abilities.str?.total ?? abilities.str ?? 10, 10),
    dex: asNumber(abilities.dex?.value ?? abilities.dex?.total ?? abilities.dex ?? 10, 10),
    con: asNumber(abilities.con?.value ?? abilities.con?.total ?? abilities.con ?? 10, 10),
    int: asNumber(abilities.int?.value ?? abilities.int?.total ?? abilities.int ?? 10, 10),
    wis: asNumber(abilities.wis?.value ?? abilities.wis?.total ?? abilities.wis ?? 10, 10),
    cha: asNumber(abilities.cha?.value ?? abilities.cha?.total ?? abilities.cha ?? 10, 10),
  };
}

export function normalizeFoundryActor(actor) {
  const system = actor.system || {};
  const flags = actor.flags?.nimrod || {};
  return {
    id: actor._id ?? actor.id,
    name: actor.name,
    type: actor.type,
    img: actor.img ?? actor.portraitImg ?? actor.portrait_img ?? null,
    tokenImg: pickTokenImg(actor),
    level: asNumber(actor.level, pickLevel(system)),
    xp: asNumber(actor.xp, pickXp(system)),
    xpNext: asNumber(actor.xpNext ?? actor.xp_next, pickXpNext(system)),
    biography: actor.biography ?? pickBiography(system),
    classe: toText(actor.classe ?? system.details?.class ?? system.details?.classes),
    race: toText(actor.race ?? system.details?.race),
    isDead: !!(actor.isDead ?? actor.dead ?? flags.isDead),
    isRetired: !!(actor.isRetired ?? actor.retired ?? flags.isRetired),
    abilities: pickAbilities(actor, system),
    arenaSource: combatSource(actor),
    currency: normalizeCurrency(actor.currency ?? system.currency),
    worldId: typeof actor.worldId==='string' && actor.worldId.length<=120 ? actor.worldId : null,
    documentModifiedAt: Number.isSafeInteger(actor.documentModifiedAt)&&actor.documentModifiedAt>=0?actor.documentModifiedAt:null,
    modifiedAt: actor.modifiedAt ?? actor._stats?.modifiedTime ?? actor.updatedAt ?? Date.now(),
  };
}

export async function readFoundryActorsDb() {
  const filePath = actorDbPath();
  if (!filePath || !existsSync(filePath)) {
    return { actors: [], source: filePath, available: false };
  }

  const actors = [];
  const rl = createInterface({
    input: createReadStream(filePath, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    const text = line.trim();
    if (!text) continue;
    try {
      const actor = JSON.parse(text);
      if ((actor.type || 'character') !== 'character') continue;
      const normalized = normalizeFoundryActor(actor);
      if (normalized.id && normalized.name) actors.push(normalized);
    } catch {
      // Ignore malformed JSONL rows; one bad actor should not break sync.
    }
  }

  return { actors, source: filePath, available: true };
}

export async function upsertFoundryActors(actors, { markMissingInactive = false } = {}) {
  if (!actors.length) return { upserted: 0, skipped: 0, inactive: 0 };

  let upserted = 0;
  let skipped = 0;
  const ids = [];
  const updatedUsers = new Set();

  for (const raw of actors) {
    const a = normalizeFoundryActor(raw);
    if (!a.id || !a.name) {
      skipped++;
      continue;
    }
    ids.push(a.id);
    const modifiedAt = a.modifiedAt ?? Date.now();

    const result = await query(
      `INSERT INTO player_characters (
        foundry_actor_id, name, level, xp, xp_next, classe, race, biography,
        portrait_img, token_img, dead, retired, active, last_synced_at,
        updated_at, created_at, origin, abilities, arena_source,foundry_currency,foundry_world_id,currency_synced_at,
        foundry_observed_at,foundry_document_modified_at,arena_projection_modified_at,arena_projection_status
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,NOW(),NOW(),NOW(),'foundry', $14, $15,$16,$17,CASE WHEN $16::jsonb IS NOT NULL THEN to_timestamp($13::bigint/1000.0) ELSE NULL END,
        $13::bigint,$18::bigint,CASE WHEN $15::jsonb->>'combatSchema'='2' THEN $18::bigint ELSE NULL END,
        CASE WHEN $15::jsonb->>'combatSchema'='2' THEN 'ready' ELSE 'awaiting-sync' END)
      ON CONFLICT (foundry_actor_id)
      DO UPDATE SET
        name = EXCLUDED.name,
        level = EXCLUDED.level,
        xp = EXCLUDED.xp,
        xp_next = EXCLUDED.xp_next,
        classe = EXCLUDED.classe,
        race = EXCLUDED.race,
        biography = EXCLUDED.biography,
        portrait_img = EXCLUDED.portrait_img,
        token_img = EXCLUDED.token_img,
        dead = EXCLUDED.dead,
        retired = EXCLUDED.retired,
        active = TRUE,
        last_synced_at = NOW(),
        updated_at = NOW(),
        origin = 'foundry',
        abilities = EXCLUDED.abilities,
        -- Keep the last complete projection for diagnosis. A newer legacy/null
        -- push may represent a real edit, so quarantine rather than approve the
        -- retained snapshot as if it were current.
        arena_source = CASE WHEN EXCLUDED.arena_source->>'combatSchema'='2'
            AND (player_characters.foundry_document_modified_at IS NULL OR EXCLUDED.foundry_document_modified_at IS NOT NULL) THEN EXCLUDED.arena_source
          WHEN player_characters.arena_source->>'combatSchema'='2' THEN player_characters.arena_source
          ELSE EXCLUDED.arena_source END,
        -- An identical old-client resend may preserve the known projection,
        -- but cannot clear a quarantine or discard new first-class evidence.
        arena_projection_status = CASE WHEN player_characters.foundry_document_modified_at IS NOT NULL AND EXCLUDED.foundry_document_modified_at IS NULL
          THEN CASE WHEN (EXCLUDED.arena_source #- '{system,details,originalClass}')=(player_characters.arena_source #- '{system,details,originalClass}')
            THEN player_characters.arena_projection_status ELSE 'awaiting-sync' END
          ELSE EXCLUDED.arena_projection_status END,
        arena_projection_modified_at = CASE WHEN EXCLUDED.arena_source->>'combatSchema'='2'
            AND (player_characters.foundry_document_modified_at IS NULL OR EXCLUDED.foundry_document_modified_at IS NOT NULL) THEN EXCLUDED.foundry_document_modified_at ELSE player_characters.arena_projection_modified_at END,
        foundry_observed_at = EXCLUDED.foundry_observed_at,
        foundry_document_modified_at = COALESCE(EXCLUDED.foundry_document_modified_at,player_characters.foundry_document_modified_at),
        foundry_world_id = COALESCE(EXCLUDED.foundry_world_id,player_characters.foundry_world_id),
        foundry_currency = CASE WHEN EXCLUDED.foundry_currency IS NOT NULL AND
          (player_characters.currency_synced_at IS NULL OR EXCLUDED.currency_synced_at>=player_characters.currency_synced_at)
          THEN EXCLUDED.foundry_currency ELSE player_characters.foundry_currency END,
        currency_synced_at = CASE WHEN EXCLUDED.foundry_currency IS NOT NULL AND
          (player_characters.currency_synced_at IS NULL OR EXCLUDED.currency_synced_at>=player_characters.currency_synced_at)
          THEN EXCLUDED.currency_synced_at ELSE player_characters.currency_synced_at END
      WHERE (player_characters.foundry_world_id IS NULL OR EXCLUDED.foundry_world_id=player_characters.foundry_world_id)
        AND CASE WHEN EXCLUDED.foundry_document_modified_at IS NOT NULL AND player_characters.foundry_document_modified_at IS NOT NULL
          THEN EXCLUDED.foundry_document_modified_at>player_characters.foundry_document_modified_at
            OR EXCLUDED.foundry_document_modified_at=player_characters.foundry_document_modified_at
              AND EXCLUDED.foundry_observed_at>=COALESCE(player_characters.foundry_observed_at,0)
          ELSE EXCLUDED.foundry_observed_at>=COALESCE(player_characters.foundry_observed_at,EXTRACT(EPOCH FROM player_characters.last_synced_at)*1000,0)
        END
      RETURNING id, user_id`,
      [
        a.id,
        a.name,
        a.level,
        a.xp,
        a.xpNext,
        a.classe,
        a.race,
        a.biography,
        a.img,
        a.tokenImg,
        a.isDead,
        a.isRetired,
        modifiedAt,
        JSON.stringify(a.abilities),
        a.arenaSource ? JSON.stringify(a.arenaSource) : null,
        a.currency ? JSON.stringify(a.currency) : null,
        a.worldId,
        a.documentModifiedAt,
      ],
    );

    if (result.rowCount > 0) {
      upserted++;
      if (result.rows[0]?.user_id) updatedUsers.add(result.rows[0].user_id);
    } else skipped++;
  }

  let inactive = 0;
  const worlds=new Set(actors.map(a=>a.worldId));
  const reconciliationWorld=worlds.size===1&&typeof actors[0]?.worldId==='string'&&actors[0].worldId?actors[0].worldId:null;
  // Only a complete, explicitly world-scoped inventory may retire missing
  // rows. A legacy file or a mixed-world/partial batch cannot retire players.
  if (markMissingInactive && ids.length && reconciliationWorld) {
    const inactiveRes = await query(
      `UPDATE player_characters
       SET active = FALSE, updated_at = NOW()
       WHERE origin = 'foundry'
         AND foundry_actor_id IS NOT NULL
         AND foundry_world_id = $2
         AND NOT (foundry_actor_id = ANY($1))
       RETURNING id, user_id`,
      [ids,reconciliationWorld],
    );
    inactive = inactiveRes.rowCount;
    for (const row of inactiveRes.rows) if (row.user_id) updatedUsers.add(row.user_id);
  }

  // Profiles already listen for this event, but pushes only persisted data.
  // Notify each affected owner once, after the writes, without broadcasting
  // their character sheet or refreshing every unrelated player's profile.
  for (const userId of updatedUsers) broadcast('CHARACTER_UPDATED', { userId });

  return { upserted, skipped, inactive };
}

export async function syncFoundryActors() {
  const { actors, source, available } = await readFoundryActorsDb();
  if (!available) return { ok: false, source, upserted: 0, skipped: 0, inactive: 0 };

  const result = await upsertFoundryActors(actors, { markMissingInactive: true });
  broadcast('FOUNDRY_ACTORS_SYNCED', result);
  return { ok: true, source, ...result };
}

export function startFoundryActorSyncJob() {
  if (process.env.FOUNDRY_SYNC_DISABLED === 'true') return;
  cron.schedule('*/5 * * * *', () => {
    syncFoundryActors().catch((err) => {
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[foundry-sync] sync failed:', err.message);
      }
    });
  });
}
