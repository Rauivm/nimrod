BEGIN;
CREATE TABLE arena_regulation_registrations (
  character_id UUID PRIMARY KEY REFERENCES player_characters(id),
  owner_id UUID NOT NULL REFERENCES users(id),
  strategy TEXT NOT NULL CHECK(strategy IN ('aggressive','balanced','defensive')),
  consent_hash TEXT NOT NULL CHECK(consent_hash ~ '^[a-f0-9]{64}$'),
  active BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMIT;
