CREATE TABLE IF NOT EXISTS arena_profile_showcases (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  badge_ids text[] NOT NULL DEFAULT '{}',
  CHECK (cardinality(badge_ids) <= 3)
);


ALTER TABLE arena_tournaments ADD COLUMN IF NOT EXISTS rewards jsonb NOT NULL DEFAULT '{"championBadgeName":""}'::jsonb;

CREATE TABLE IF NOT EXISTS arena_home_dismissals (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  match_id uuid NOT NULL REFERENCES arena_matches(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id,match_id)
);
