BEGIN;
CREATE TABLE arena_tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL,
  level SMALLINT NOT NULL CHECK(level BETWEEN 1 AND 20),
  rules_version TEXT NOT NULL CHECK(rules_version IN ('SRD-5.1-2014','SRD-5.2.1-2024')),
  format TEXT NOT NULL CHECK(format IN ('single','double')),
  size SMALLINT NOT NULL CHECK(size IN (2,4,8,16)),
  status TEXT NOT NULL DEFAULT 'registration' CHECK(status IN ('registration','running','completed','cancelled')),
  settings JSONB NOT NULL, bracket JSONB NOT NULL, seeds UUID[], champion_id UUID,
  created_by UUID NOT NULL REFERENCES users(id), blocked_reason TEXT, last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE arena_tournament_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tournament_id UUID NOT NULL REFERENCES arena_tournaments(id),
  character_id UUID REFERENCES player_characters(id), npc_id UUID REFERENCES arena_npcs(id), owner_id UUID REFERENCES users(id),
  profile JSONB NOT NULL, source_hash TEXT NOT NULL, strategy TEXT NOT NULL CHECK(strategy IN ('aggressive','balanced','defensive')),
  consent_hash TEXT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE, registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK((character_id IS NULL)<>(npc_id IS NULL)), CHECK(character_id IS NULL OR owner_id IS NOT NULL),
  UNIQUE(tournament_id,character_id), UNIQUE(tournament_id,npc_id), UNIQUE(id,tournament_id)
);
ALTER TABLE arena_tournaments ADD CONSTRAINT arena_tournament_champion_fk FOREIGN KEY(champion_id,id) REFERENCES arena_tournament_entries(id,tournament_id);
CREATE TABLE arena_tournament_attempts (
  tournament_id UUID NOT NULL REFERENCES arena_tournaments(id), game_index INT NOT NULL CHECK(game_index>=0), attempt INT NOT NULL CHECK(attempt>0),
  entry0_id UUID NOT NULL REFERENCES arena_tournament_entries(id), entry1_id UUID NOT NULL REFERENCES arena_tournament_entries(id),
  match_id UUID NOT NULL UNIQUE REFERENCES arena_matches(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(entry0_id<>entry1_id), PRIMARY KEY(tournament_id,game_index,attempt)
);
CREATE INDEX arena_tournaments_pending ON arena_tournaments(status,created_at);
CREATE FUNCTION arena_guard_tournament() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('completed','cancelled') THEN RAISE EXCEPTION 'Tournament is terminal'; END IF;
  IF OLD.status<>'registration' AND (NEW.id,NEW.name,NEW.level,NEW.rules_version,NEW.format,NEW.size,NEW.settings,NEW.bracket,NEW.seeds,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.name,OLD.level,OLD.rules_version,OLD.format,OLD.size,OLD.settings,OLD.bracket,OLD.seeds,OLD.created_by,OLD.created_at)
    THEN RAISE EXCEPTION 'Tournament bracket and terms are immutable after start'; END IF;
  IF NOT (OLD.status=NEW.status OR OLD.status='registration' AND NEW.status IN ('running','cancelled') OR OLD.status='running' AND NEW.status IN ('completed','cancelled'))
    THEN RAISE EXCEPTION 'Invalid tournament transition'; END IF;
  IF (NEW.status='completed')<>(NEW.champion_id IS NOT NULL) THEN RAISE EXCEPTION 'Tournament champion must correspond to completion'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER arena_tournament_guard BEFORE UPDATE ON arena_tournaments FOR EACH ROW EXECUTE FUNCTION arena_guard_tournament();
CREATE TRIGGER arena_tournament_attempts_immutable BEFORE UPDATE OR DELETE ON arena_tournament_attempts FOR EACH ROW EXECUTE FUNCTION arena_immutable_event();
COMMIT;
