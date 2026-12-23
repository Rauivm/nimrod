BEGIN;
ALTER TABLE player_characters ADD COLUMN IF NOT EXISTS arena_source JSONB;

CREATE TABLE arena_seasons (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, started_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO arena_seasons(id,name) VALUES('mvp','Período inaugural');
CREATE TABLE arena_settings (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK(id),
  config JSONB NOT NULL,
  updated_by UUID REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO arena_settings(config) VALUES ('{"entryGold":0,"winGold":0,"winXp":0,"winReputation":1,"lossReputation":0,"dailyLimit":3,"allowCasual":false,"maxRounds":50,"items":[]}'::jsonb);
CREATE TABLE arena_combatants (
  character_id UUID PRIMARY KEY REFERENCES player_characters(id),
  source_hash TEXT NOT NULL, profile JSONB NOT NULL,
  approved_by UUID NOT NULL REFERENCES users(id), approved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reputation INT NOT NULL DEFAULT 0
);
CREATE TABLE arena_registrations (
  character_id UUID PRIMARY KEY REFERENCES player_characters(id),
  owner_id UUID NOT NULL REFERENCES users(id),
  strategy TEXT NOT NULL CHECK(strategy IN ('aggressive','balanced','defensive')),
  settings_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE arena_npcs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
  profile JSONB NOT NULL, strategy TEXT NOT NULL CHECK(strategy IN ('aggressive','balanced','defensive')),
  active BOOLEAN NOT NULL DEFAULT FALSE, categories INT[] NOT NULL DEFAULT '{1}',
  created_by UUID NOT NULL REFERENCES users(id), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE arena_matches (
  id UUID PRIMARY KEY, requester_id UUID NOT NULL REFERENCES users(id), request_key UUID NOT NULL,
  request_data JSONB NOT NULL, season_id TEXT NOT NULL REFERENCES arena_seasons(id),
  level SMALLINT NOT NULL CHECK(level IN (1,2)), ranked BOOLEAN NOT NULL,
  engine_version TEXT NOT NULL, rules_version TEXT NOT NULL, seed TEXT NOT NULL,
  snapshots JSONB NOT NULL, settings JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','cancelled')),
  result JSONB, error TEXT, attempts INT NOT NULL DEFAULT 0, lease UUID, leased_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), started_at TIMESTAMPTZ, finished_at TIMESTAMPTZ,
  duration_ms INT, UNIQUE(requester_id,request_key)
);
CREATE INDEX arena_queue ON arena_matches(status,created_at);
CREATE TABLE arena_participants (
  match_id UUID NOT NULL REFERENCES arena_matches(id), slot SMALLINT NOT NULL CHECK(slot IN(0,1)),
  character_id UUID REFERENCES player_characters(id), npc_id UUID REFERENCES arena_npcs(id),
  owner_id UUID REFERENCES users(id), ranked BOOLEAN NOT NULL,
  entry_gold INT NOT NULL CHECK(entry_gold>=0), active BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY(match_id,slot), CHECK((character_id IS NULL) <> (npc_id IS NULL)),
  CHECK(character_id IS NOT NULL OR (ranked=FALSE AND entry_gold=0))
);
CREATE UNIQUE INDEX arena_one_active_match ON arena_participants(character_id) WHERE active AND character_id IS NOT NULL;
CREATE INDEX arena_character_history ON arena_participants(character_id,match_id);
CREATE TABLE arena_match_events (
  match_id UUID NOT NULL REFERENCES arena_matches(id), sequence INT NOT NULL,
  event JSONB NOT NULL, PRIMARY KEY(match_id,sequence)
);
CREATE TABLE arena_rankings (
  season_id TEXT NOT NULL REFERENCES arena_seasons(id), character_id UUID NOT NULL REFERENCES player_characters(id),
  level SMALLINT NOT NULL CHECK(level BETWEEN 1 AND 20),
  wins INT NOT NULL DEFAULT 0, losses INT NOT NULL DEFAULT 0, draws INT NOT NULL DEFAULT 0,
  points INT NOT NULL DEFAULT 0, reached_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(season_id,character_id,level)
);
CREATE TABLE arena_reward_ledger (
  id BIGSERIAL PRIMARY KEY, match_id UUID NOT NULL REFERENCES arena_matches(id),
  character_id UUID NOT NULL REFERENCES player_characters(id),
  kind TEXT NOT NULL, amount INT NOT NULL, details JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL CHECK(status IN('delivered','pending')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(match_id,character_id,kind)
);
CREATE FUNCTION arena_guard_match() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.id,NEW.requester_id,NEW.request_key,NEW.request_data,NEW.season_id,NEW.level,NEW.ranked,NEW.seed,NEW.snapshots,NEW.settings,NEW.engine_version,NEW.rules_version,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.requester_id,OLD.request_key,OLD.request_data,OLD.season_id,OLD.level,OLD.ranked,OLD.seed,OLD.snapshots,OLD.settings,OLD.engine_version,OLD.rules_version,OLD.created_at) THEN
    RAISE EXCEPTION 'Arena match inputs are immutable';
  END IF;
  IF OLD.status IN ('completed','cancelled') OR NOT (
    (OLD.status=NEW.status AND OLD.status IN ('queued','running')) OR
    (OLD.status='queued' AND NEW.status IN ('running','cancelled')) OR
    (OLD.status='running' AND NEW.status IN ('queued','completed','cancelled'))
  ) THEN RAISE EXCEPTION 'Invalid arena transition'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER arena_match_transition BEFORE UPDATE ON arena_matches FOR EACH ROW EXECUTE FUNCTION arena_guard_match();
CREATE FUNCTION arena_immutable_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Arena events are immutable'; END $$;
CREATE TRIGGER arena_events_immutable BEFORE UPDATE OR DELETE ON arena_match_events FOR EACH ROW EXECUTE FUNCTION arena_immutable_event();
COMMIT;
