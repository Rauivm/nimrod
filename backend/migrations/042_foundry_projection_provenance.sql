BEGIN;
ALTER TABLE player_characters
  ADD COLUMN foundry_observed_at BIGINT,
  ADD COLUMN foundry_document_modified_at BIGINT,
  ADD COLUMN arena_projection_modified_at BIGINT,
  ADD COLUMN arena_projection_status TEXT NOT NULL DEFAULT 'ready'
    CHECK (arena_projection_status IN ('ready','awaiting-sync'));
UPDATE player_characters SET arena_projection_status='awaiting-sync'
  WHERE origin='foundry' AND foundry_actor_id IS NOT NULL
    AND COALESCE(arena_source->>'combatSchema','')<>'2';
COMMIT;
