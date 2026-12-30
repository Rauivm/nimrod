-- Append-only binding history. A release ends an epoch, it never moves its events.
CREATE TABLE session_contexts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_id uuid NOT NULL REFERENCES session_logs(id),
 mission_id uuid NOT NULL REFERENCES missions(id),
 world_id text NOT NULL CHECK (length(trim(world_id))>0),
 narrator_id uuid NOT NULL REFERENCES users(id),
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 released_at timestamptz
);
CREATE UNIQUE INDEX session_context_world ON session_contexts(world_id) WHERE released_at IS NULL;
CREATE UNIQUE INDEX session_context_session ON session_contexts(session_id) WHERE released_at IS NULL;
ALTER TABLE session_events ADD COLUMN context_id uuid REFERENCES session_contexts(id);
ALTER TABLE resource_deltas ADD COLUMN context_id uuid REFERENCES session_contexts(id);
CREATE INDEX session_events_cursor ON session_events(session_id,occurred_at,id);
CREATE INDEX session_resources_cursor ON resource_deltas(session_id,occurred_at,id);
CREATE INDEX session_context_history ON session_contexts(session_id,started_at);
ALTER TABLE session_logs ADD COLUMN context_required boolean NOT NULL DEFAULT false;
ALTER TABLE session_events ADD COLUMN submitted_by uuid REFERENCES users(id);
ALTER TABLE session_events ADD COLUMN schema_version smallint;
ALTER TABLE session_logs ADD COLUMN creation_request_id uuid;
CREATE UNIQUE INDEX session_creation_once ON session_logs(opened_by,creation_request_id);
