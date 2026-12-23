BEGIN;

ALTER TABLE arena_npcs
  ADD COLUMN IF NOT EXISTS is_legendary BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS legendary_wins INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS legendary_losses INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS legendary_updated_at TIMESTAMPTZ;

ALTER TABLE arena_matches
  ADD COLUMN IF NOT EXISTS summary JSONB;

CREATE TABLE IF NOT EXISTS arena_season_character_scores (
  season_id TEXT NOT NULL REFERENCES arena_seasons(id),
  character_id UUID NOT NULL REFERENCES player_characters(id),
  owner_id UUID NOT NULL REFERENCES users(id),
  wins INT NOT NULL DEFAULT 0,
  losses INT NOT NULL DEFAULT 0,
  draws INT NOT NULL DEFAULT 0,
  points INT NOT NULL DEFAULT 0,
  tournament_bonus_points INT NOT NULL DEFAULT 0,
  legendary_kills INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (season_id, character_id)
);

CREATE INDEX IF NOT EXISTS arena_season_scores_owner
  ON arena_season_character_scores(season_id, owner_id);

ALTER TABLE arena_tournaments
  ADD COLUMN IF NOT EXISTS level_mode TEXT NOT NULL DEFAULT 'exact' CHECK (level_mode IN ('exact', 'tier')),
  ADD COLUMN IF NOT EXISTS tier TEXT CHECK (tier IS NULL OR tier IN ('low', 'mid', 'high')),
  ADD COLUMN IF NOT EXISTS auto_fill_npcs BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rewards JSONB NOT NULL DEFAULT '{"bonusRankingPoints":0,"goldPo":0,"championBadgeName":""}'::jsonb;

COMMIT;
