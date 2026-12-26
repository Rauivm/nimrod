BEGIN;

-- Historical accounts supplied outside the app are not game sessions,
-- attendance, reward grants, or evidence of a character's current level.
CREATE TABLE IF NOT EXISTS diary_archive (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE CHECK (btrim(reference) <> ''),
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  played_on DATE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1200),
  credit TEXT NOT NULL CHECK (btrim(credit) <> ''),
  recorded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ
);

-- A name alone only credits a companion. Linking a sheet later must not
-- reveal the story until its player and character have both been verified.
CREATE TABLE IF NOT EXISTS diary_archive_members (
  archive_id UUID NOT NULL REFERENCES diary_archive(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (btrim(name) <> ''),
  character_id UUID REFERENCES player_characters(id) ON DELETE SET NULL,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  in_custody BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (archive_id, name),
  UNIQUE (archive_id, character_id)
);

CREATE OR REPLACE VIEW diary_archive_access AS
  SELECT a.*, m.user_id, m.character_id, m.name AS member_name
  FROM diary_archive a
  JOIN diary_archive_members m ON m.archive_id=a.id
  JOIN player_characters pc ON pc.id=m.character_id AND pc.user_id=m.user_id
  WHERE a.published_at IS NOT NULL;

COMMIT;
