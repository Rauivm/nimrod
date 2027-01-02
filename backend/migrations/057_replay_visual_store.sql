-- Visual replay bytes are expendable; audit facts are not. No existing records are modified.
BEGIN;
CREATE TABLE replay_visual_sessions (
 session_id uuid PRIMARY KEY REFERENCES session_logs(id),
 world_id text NOT NULL,
 total_bytes bigint NOT NULL DEFAULT 0 CHECK(total_bytes>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE replay_visual_frames (
 event_id uuid PRIMARY KEY REFERENCES session_events(id),
 session_id uuid NOT NULL REFERENCES replay_visual_sessions(session_id) ON DELETE CASCADE,
 compressed bytea NOT NULL CHECK(octet_length(compressed)<=32768)
);
CREATE INDEX replay_visual_frames_session ON replay_visual_frames(session_id);
CREATE INDEX replay_visual_sessions_world ON replay_visual_sessions(world_id);
COMMIT;
