BEGIN;
CREATE TABLE arena_badges (
  character_id UUID NOT NULL REFERENCES player_characters(id), code TEXT NOT NULL,
  season_id TEXT NOT NULL DEFAULT '', earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  match_id UUID REFERENCES arena_matches(id), awarded_by UUID REFERENCES users(id),
  reason TEXT NOT NULL, revoked_at TIMESTAMPTZ,
  PRIMARY KEY(character_id,code,season_id)
);
CREATE TABLE arena_badge_events (
  id BIGSERIAL PRIMARY KEY, character_id UUID NOT NULL REFERENCES player_characters(id),
  code TEXT NOT NULL, season_id TEXT NOT NULL DEFAULT '', action TEXT NOT NULL CHECK(action IN('grant','revoke')),
  actor_id UUID REFERENCES users(id), match_id UUID REFERENCES arena_matches(id),
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 3 AND 500), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER arena_badge_events_immutable BEFORE UPDATE OR DELETE ON arena_badge_events FOR EACH ROW EXECUTE FUNCTION arena_immutable_event();
COMMIT;
