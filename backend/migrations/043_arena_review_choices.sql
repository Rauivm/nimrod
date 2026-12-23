BEGIN;
ALTER TABLE arena_combatants ADD COLUMN validation JSONB;
CREATE TABLE arena_character_choices (
  character_id UUID PRIMARY KEY REFERENCES player_characters(id) ON DELETE CASCADE,
  foundry_actor_id TEXT NOT NULL,
  foundry_world_id TEXT NOT NULL,
  selection JSONB NOT NULL CHECK (jsonb_typeof(selection)='object' AND selection ? 'rules' AND selection ? 'engineVersion'
    AND selection->>'rules'='SRD-5.2.1-2024' AND selection->>'engineVersion'='arena-3.0.0'),
  confirmed_by UUID REFERENCES users(id),
  confirmation_channel TEXT NOT NULL CHECK (confirmation_channel IN ('nimrod-gm','authorized-chat')),
  confirmation_reference TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (confirmation_channel='nimrod-gm' AND confirmed_by IS NOT NULL OR confirmation_channel='authorized-chat' AND confirmation_reference IS NOT NULL)
);
COMMIT;
