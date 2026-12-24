-- One opt-in publication of rematch reminders. Installing the schema sends nothing.
CREATE TABLE IF NOT EXISTS arena_rematch_notices (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  match_id uuid NOT NULL REFERENCES arena_matches(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
