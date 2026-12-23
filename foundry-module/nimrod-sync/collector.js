/**
 * collector.js
 *
 * Responsabilidades:
 *  - Serializar actors do dnd5e v4 corretamente
 *  - Debounce de eventos incrementais (createActor / updateActor)
 *  - Flush para o bridge local em http://127.0.0.1:3999/sync
 *
 * EXPORTA serializeActor para uso em nimrod-sync.js (syncAllActors)
 */

// Usa a origem da própria página para evitar Mixed Content (HTTP em HTTPS)
// e ERR_CONNECTION_REFUSED. O reverse proxy roteia /bridge/* → 127.0.0.1:3999.
//const BRIDGE_URL  = `${window.location.origin}/bridge`;
const DEBOUNCE_MS = 2_000;
const BATCH_BYTES = 512 * 1024;
const encoder = new TextEncoder();

function getBridgeUrl() {
  return game.settings.get(
    'nimrod-sync',
    'bridgeUrl'
  );
}

const BUFFER       = new Map();
let   flushTimeout = null;
let   inFlight = null;
let   retryDelay = DEBOUNCE_MS;

function finiteInteger(value, fallback, minimum = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number >= minimum ? Math.floor(number) : fallback;
}

function batches(actors) {
  const result = [];
  let batch = [], size = 13; // {"actors":[]}
  for (const actor of actors) {
    const bytes = encoder.encode(JSON.stringify(actor)).byteLength + 1;
    if (batch.length && size + bytes > BATCH_BYTES) {
      result.push(batch);
      batch = []; size = 13;
    }
    batch.push(actor); size += bytes;
  }
  if (batch.length) result.push(batch);
  return result;
}

// ── Serialização ──────────────────────────────────────────────────────────────

export function serializeActor(actor) {
  const plain = value => JSON.parse(JSON.stringify(value, (_key, entry) => entry instanceof Set ? Array.from(entry) : entry));
  const sys     = actor.system  ?? {};
  const details = sys.details   ?? {};
  const xp      = details.xp   ?? {};

  // Nível: soma de todas as classes (multiclass) ou fallback para details.level
  const classItems = actor.items?.filter(i => i.type === 'class') ?? [];

  const level = classItems.length > 0
    ? classItems.reduce((sum, cls) => sum + (Number(cls.system?.levels) || 0), 0)
    : Number(details.level ?? 1);

  // Classe: todas as classes separadas por vírgula (multiclass)
  const classe = classItems.length > 0
    ? classItems.map(c => c.name).join(', ')
    : (Object.values(actor.classes ?? {})[0]?.name ?? null);

  // Raça: item embedded do tipo 'race' → fallback subtype → fallback legacy field
  const raceItem = actor.items?.find(i => i.type === 'race');
  const race     = raceItem?.name
    ?? details.type?.subtype
    ?? (typeof details.race === 'string' ? details.race : null)
    ?? null;

  // Flags de estado (definidas via actor.update no Foundry ou via GM)
  const flags = actor.flags?.['nimrod-sync'] ?? {};

  const abilities = sys.abilities ?? {};
  // Observation time is transport metadata, not an Actor revision. Retain the
  // official document watermark separately, including embedded document edits.
  const documents=[actor,...Array.from(actor.items??[]),...Array.from(actor.effects??[])];
  const revisions=documents.map(d=>d._stats?.modifiedTime??d._source?._stats?.modifiedTime).filter(n=>Number.isSafeInteger(n)&&n>=0);
  const documentModifiedAt=revisions.length?Math.max(...revisions):null;
  const attrs = {
    str: Number(abilities.str?.value ?? abilities.str?.total ?? 10),
    dex: Number(abilities.dex?.value ?? abilities.dex?.total ?? 10),
    con: Number(abilities.con?.value ?? abilities.con?.total ?? 10),
    int: Number(abilities.int?.value ?? abilities.int?.total ?? 10),
    wis: Number(abilities.wis?.value ?? abilities.wis?.total ?? 10),
    cha: Number(abilities.cha?.value ?? abilities.cha?.total ?? 10),
  };

  return {
    id:         actor.id,
    name:       actor.name,
    img:        actor.img        ?? null,
    tokenImg:   actor.prototypeToken?.texture?.src ?? actor.img ?? null,
    level:      finiteInteger(level, 1),
    xp:         finiteInteger(xp.value, 0),
    // Foundry can expose Infinity/NaN at the level cap; JSON encodes these as
    // null, which used to reject every champion in the same request.
    xpNext:     finiteInteger(xp.max, 300, 1),
    classe,
    race,
    biography:  details.biography?.value ?? null,
    isDead:     Boolean(flags.isDead    ?? false),
    isRetired:  Boolean(flags.isRetired ?? false),
    abilities:  attrs,
    // Money is a separate projection: spending PO must not invalidate combat approval.
    worldId: game.world?.id,
    documentModifiedAt,
    currency: plain(sys.currency ?? null),
    // Additive, versioned combat projection. Never used to mutate the actor.
    arenaSource: {
      combatSchema: 2,
      combatFlags: plain(actor.flags?.dnd5e ?? {}),
      systemId: game.system.id,
      systemVersion: game.system.version,
      foundryVersion: game.version,
      system: {
        abilities: plain(sys.abilities ?? {}),
        skills: plain(sys.skills ?? {}),
        attributes: {
          hp: { max: sys.attributes?.hp?.max },
          ac: plain(sys.attributes?.ac ?? {}),
          init: plain(sys.attributes?.init ?? {}),
          exhaustion: sys.attributes?.exhaustion ?? 0,
          prof: sys.attributes?.prof,
          movement: plain(sys.attributes?.movement ?? {}),
        },
        traits: plain(sys.traits ?? {}),
        bonuses: plain(sys.bonuses ?? {}),
        spells: plain(sys.spells ?? {}),
        resources: plain(sys.resources ?? {}),
        details: {race: plain(sys.details?.race ?? null),originalClass:sys.details?.originalClass??null},
      },
      items: (actor.items?.contents ?? Array.from(actor.items ?? [])).map(i => {
        const data = i.toObject();
        return plain({ _id: data._id, name: data.name, type: data.type, system: data.system, effects: data.effects });
      }),
      effects: Array.from(actor.effects ?? []).map(e => e.toObject()),
      statuses: Array.from(actor.statuses ?? []),
    },
    modifiedAt: Date.now(),   // sempre um número válido — nunca null/undefined
  };
}

// ── Collector (sync incremental) ──────────────────────────────────────────────

export class SyncCollector {
  static collect(actor) {
    BUFFER.set(actor.id, serializeActor(actor));
    this.scheduleFlush();
  }

  static scheduleFlush() {
    if (flushTimeout) clearTimeout(flushTimeout);
    flushTimeout = setTimeout(() => this.flush(), DEBOUNCE_MS);
  }

  // Cancela o timeout pendente — usado antes de um flush forçado
  // para evitar que o timer dispare logo depois e faça um flush vazio.
  static cancelPendingFlush() {
    if (flushTimeout) {
      clearTimeout(flushTimeout);
      flushTimeout = null;
    }
  }

  static flush() {
    this.cancelPendingFlush();
    if (inFlight) return inFlight;
    inFlight = this.sendBatches().finally(() => {
      inFlight = null;
      if (BUFFER.size) {
        retryDelay = Math.min(retryDelay * 2, 60_000);
        flushTimeout = setTimeout(() => this.flush(), retryDelay);
      } else retryDelay = DEBOUNCE_MS;
    });
    return inFlight;
  }

  static async sendBatches() {
    let synced = 0;
    for (const actors of batches(Array.from(BUFFER.values()))) {
      try {
        const url = getBridgeUrl()?.trim().replace(/\/$/, '');
        if (!url) throw new Error('Bridge URL não configurada');
        const res = await fetch(`${url}/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(30_000),
          body: JSON.stringify({ actors }),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          throw new Error(`Bridge /sync ${res.status}: ${body.slice(0, 200)}`);
        }
        for (const actor of actors) {
          // An actor may have changed while fetch was pending. Preserve its
          // newer snapshot instead of deleting it or restoring older data.
          if (BUFFER.get(actor.id) === actor) BUFFER.delete(actor.id);
        }
        synced += actors.length;
        console.log(`[nimrod-sync] Incremental flush: ${actors.length} actor(s)`);
      } catch (err) {
        console.error('[nimrod-sync] Sync pendente, nova tentativa automática:', err.message);
      }
    }
    return { ok: BUFFER.size === 0, synced, pending: BUFFER.size };
  }
}
