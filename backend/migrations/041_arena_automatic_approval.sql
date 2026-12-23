BEGIN;
ALTER TABLE arena_combatants
  ADD COLUMN approval_mode TEXT NOT NULL DEFAULT 'manual' CHECK (approval_mode IN ('manual','automatic')),
  ADD COLUMN selection JSONB,
  ALTER COLUMN approved_by DROP NOT NULL;
ALTER TABLE arena_combatants ADD CONSTRAINT arena_approval_attribution CHECK (
  (approval_mode='manual' AND approved_by IS NOT NULL) OR
  (approval_mode='automatic' AND approved_by IS NULL)
);
COMMIT;
