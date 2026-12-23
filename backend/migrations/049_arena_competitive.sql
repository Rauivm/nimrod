BEGIN;
CREATE TABLE arena_competitive_settings (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK(id), config JSONB NOT NULL,
  revision INT NOT NULL DEFAULT 1, updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO arena_competitive_settings(config) VALUES('{"enabled":false,"placements":10,"maxLevelGap":3,"absoluteMmrGap":250,"minWinProbability":0.25,"npcEnabled":false,"npcAfterSeconds":180,"maxWaitSeconds":900,"dailyLimit":10,"repeatCooldownHours":24,"maxPairGames":2,"tau":0.5,"seasonReset":0.75,"maxCandidates":60,"residualLimit":400}');
CREATE TABLE arena_competitive_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  status TEXT NOT NULL CHECK(status IN('active','closed')), started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ, settings JSONB NOT NULL, created_by UUID NOT NULL REFERENCES users(id)
);
CREATE UNIQUE INDEX arena_one_competitive_season ON arena_competitive_seasons(status) WHERE status='active';
CREATE TABLE arena_power_models (
  id TEXT PRIMARY KEY, engine_version TEXT NOT NULL, rules_version TEXT NOT NULL,
  definition JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER arena_power_models_immutable BEFORE UPDATE OR DELETE ON arena_power_models FOR EACH ROW EXECUTE FUNCTION arena_immutable_event();
CREATE TABLE arena_character_power (
  profile_hash TEXT NOT NULL, model_id TEXT NOT NULL REFERENCES arena_power_models(id),
  power DOUBLE PRECISION NOT NULL, base_power DOUBLE PRECISION NOT NULL,
  samples INT NOT NULL CHECK(samples>0), uncertainty DOUBLE PRECISION NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(profile_hash,model_id)
);
CREATE TABLE arena_competitive_ratings (
  character_id UUID NOT NULL REFERENCES player_characters(id), season_id UUID NOT NULL REFERENCES arena_competitive_seasons(id),
  rules_version TEXT NOT NULL, engine_version TEXT NOT NULL, profile_hash TEXT NOT NULL, profile JSONB NOT NULL, model_id TEXT NOT NULL REFERENCES arena_power_models(id),
  power DOUBLE PRECISION NOT NULL, residual DOUBLE PRECISION NOT NULL DEFAULT 0,
  deviation DOUBLE PRECISION NOT NULL DEFAULT 350 CHECK(deviation BETWEEN 30 AND 350),
  volatility DOUBLE PRECISION NOT NULL DEFAULT 0.06 CHECK(volatility>0),
  league_points INT NOT NULL DEFAULT 0 CHECK(league_points>=0), peak_points INT NOT NULL DEFAULT 0, peak_tier INT NOT NULL DEFAULT 0 CHECK(peak_tier BETWEEN 0 AND 8),
  wins INT NOT NULL DEFAULT 0, losses INT NOT NULL DEFAULT 0, draws INT NOT NULL DEFAULT 0,
  streak INT NOT NULL DEFAULT 0, best_streak INT NOT NULL DEFAULT 0,
  last_played_at TIMESTAMPTZ, version INT NOT NULL DEFAULT 1,
  PRIMARY KEY(character_id,season_id,rules_version,engine_version)
);
CREATE TABLE arena_competitive_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), character_id UUID NOT NULL REFERENCES player_characters(id),
  owner_id UUID NOT NULL REFERENCES users(id), season_id UUID NOT NULL REFERENCES arena_competitive_seasons(id),
  request_key UUID NOT NULL, rules_mode TEXT NOT NULL CHECK(rules_mode IN('official','regulation')),
  strategy TEXT NOT NULL CHECK(strategy IN('aggressive','balanced','defensive')),
  status TEXT NOT NULL CHECK(status IN('waiting','matched','cancelled','expired','invalidated')),
  profile JSONB NOT NULL, profile_hash TEXT NOT NULL, source_hash TEXT NOT NULL, engine_version TEXT NOT NULL,
  rules_version TEXT NOT NULL, model_id TEXT NOT NULL REFERENCES arena_power_models(id),
  config_revision INT NOT NULL, accept_npc BOOLEAN NOT NULL DEFAULT FALSE,
  last_checked_at TIMESTAMPTZ NOT NULL DEFAULT 'epoch',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  match_id UUID REFERENCES arena_matches(id), reason TEXT,
  UNIQUE(owner_id,request_key)
);
CREATE UNIQUE INDEX arena_one_competitive_queue ON arena_competitive_queue(character_id) WHERE status='waiting';
CREATE INDEX arena_competitive_queue_pending ON arena_competitive_queue(status,created_at);
CREATE TABLE arena_competitive_matches (
  match_id UUID PRIMARY KEY REFERENCES arena_matches(id), season_id UUID NOT NULL REFERENCES arena_competitive_seasons(id),
  algorithm TEXT NOT NULL, config JSONB NOT NULL, private_snapshot JSONB NOT NULL, integrity_hash TEXT NOT NULL,
  expected DOUBLE PRECISION NOT NULL CHECK(expected BETWEEN 0 AND 1),
  eligible BOOLEAN NOT NULL, reason TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER arena_competitive_matches_immutable BEFORE UPDATE OR DELETE ON arena_competitive_matches FOR EACH ROW EXECUTE FUNCTION arena_immutable_event();
CREATE TABLE arena_competitive_results (
  match_id UUID NOT NULL REFERENCES arena_matches(id), character_id UUID NOT NULL REFERENCES player_characters(id),
  season_id UUID NOT NULL REFERENCES arena_competitive_seasons(id), outcome TEXT NOT NULL CHECK(outcome IN('win','loss','draw')),
  expected DOUBLE PRECISION NOT NULL, before_state JSONB NOT NULL, after_state JSONB NOT NULL,
  lp_delta INT NOT NULL, eligible BOOLEAN NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(match_id,character_id)
);
CREATE TRIGGER arena_competitive_results_immutable BEFORE UPDATE OR DELETE ON arena_competitive_results FOR EACH ROW EXECUTE FUNCTION arena_immutable_event();
CREATE TABLE arena_competitive_audit (
  id BIGSERIAL PRIMARY KEY, kind TEXT NOT NULL, actor_id UUID REFERENCES users(id),
  character_id UUID REFERENCES player_characters(id), reason TEXT NOT NULL,
  data JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER arena_competitive_audit_immutable BEFORE UPDATE OR DELETE ON arena_competitive_audit FOR EACH ROW EXECUTE FUNCTION arena_immutable_event();
CREATE TABLE arena_competitive_source_queue (
  character_id UUID PRIMARY KEY REFERENCES player_characters(id) ON DELETE CASCADE,
  revision BIGINT NOT NULL DEFAULT 1, touched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE FUNCTION arena_competitive_source_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' OR (NEW.arena_source,NEW.level,NEW.name,NEW.user_id,NEW.active,NEW.dead,NEW.retired,NEW.foundry_actor_id,NEW.foundry_world_id,NEW.arena_projection_status)
    IS DISTINCT FROM (OLD.arena_source,OLD.level,OLD.name,OLD.user_id,OLD.active,OLD.dead,OLD.retired,OLD.foundry_actor_id,OLD.foundry_world_id,OLD.arena_projection_status) THEN
    INSERT INTO arena_competitive_source_queue(character_id) VALUES(NEW.id)
    ON CONFLICT(character_id) DO UPDATE SET revision=arena_competitive_source_queue.revision+1,touched_at=now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER arena_competitive_source_changed AFTER INSERT OR UPDATE OF arena_source,level,name,user_id,active,dead,retired,foundry_actor_id,foundry_world_id,arena_projection_status
  ON player_characters FOR EACH ROW EXECUTE FUNCTION arena_competitive_source_changed();
COMMIT;
