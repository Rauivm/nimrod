BEGIN;
-- Keep the legacy Nimrod wallet and historical match snapshots intact.
ALTER TABLE player_characters ADD COLUMN foundry_currency JSONB;
ALTER TABLE player_characters ADD COLUMN foundry_world_id TEXT;
ALTER TABLE player_characters ADD COLUMN currency_synced_at TIMESTAMPTZ;
UPDATE arena_settings SET config=config || '{"currencyMode":"foundry-gp"}'::jsonb;

CREATE TABLE arena_currency_workers (
  world_id TEXT PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id),
  client_id UUID NOT NULL, seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE arena_currency_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), sequence BIGSERIAL UNIQUE,
  match_id UUID NOT NULL REFERENCES arena_matches(id),
  character_id UUID NOT NULL REFERENCES player_characters(id),
  actor_id TEXT NOT NULL, world_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('entry','refund','win-gold')),
  delta_gp INT NOT NULL CHECK(delta_gp<>0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','claimed','applied','rejected')),
  before_gp BIGINT, after_gp BIGINT,
  lease UUID, client_id UUID, worker_id UUID REFERENCES users(id), leased_until TIMESTAMPTZ,
  reconcile_only BOOLEAN NOT NULL DEFAULT FALSE,
  error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), applied_at TIMESTAMPTZ,
  UNIQUE(match_id,character_id,kind),
  CHECK((before_gp IS NULL AND after_gp IS NULL) OR after_gp=before_gp+delta_gp)
);
CREATE INDEX arena_currency_queue ON arena_currency_operations(world_id,sequence) WHERE status IN ('pending','claimed');
ALTER TABLE arena_reward_ledger DROP CONSTRAINT arena_reward_ledger_status_check;
ALTER TABLE arena_reward_ledger ADD CONSTRAINT arena_reward_ledger_status_check CHECK(status IN ('delivered','pending','failed'));
COMMIT;
