BEGIN;

-- Mission registrations can change between sessions. Freeze only the approved
-- seats at START, including a missing choice. Never backfill from today's sheet.
CREATE TABLE IF NOT EXISTS session_character_roster (
  session_id UUID NOT NULL REFERENCES session_logs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id UUID REFERENCES player_characters(id) ON DELETE SET NULL,
  level_at_start INTEGER CHECK (level_at_start > 0),
  PRIMARY KEY (session_id, user_id)
);

-- One row per confirmed seat. Older sessions require their own explicit
-- character link. Revoking attendance or moving a sheet revokes access.
CREATE OR REPLACE VIEW diary_participation AS
  SELECT a.session_id, a.mission_id, a.user_id, a.character_id, pc.name, r.level_at_start
  FROM session_attendance a
  JOIN session_logs s ON s.id=a.session_id AND s.mission_id=a.mission_id
  JOIN missions m ON m.id=s.mission_id AND m.kind='MISSION'
  JOIN player_characters pc ON pc.id=a.character_id AND pc.user_id=a.user_id
  LEFT JOIN session_character_roster r ON r.session_id=a.session_id AND r.user_id=a.user_id
  WHERE a.confirmed_at IS NOT NULL AND a.user_id=ANY(s.player_ids)
    AND s.deleted_at IS NULL AND s.status IN ('closed','archived') AND s.closed_at IS NOT NULL
    AND (r.session_id IS NULL OR r.character_id=a.character_id);

CREATE TABLE IF NOT EXISTS session_chronicles (
  session_id UUID PRIMARY KEY REFERENCES session_logs(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 1200),
  author_id UUID NOT NULL REFERENCES users(id),
  published_at TIMESTAMPTZ,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
);

CREATE INDEX IF NOT EXISTS diary_finish_by_mission ON mission_history (mission_id, created_at DESC)
  WHERE action='FINISH';

COMMIT;
