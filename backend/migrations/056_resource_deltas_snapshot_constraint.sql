-- Migration 028 searched for "!=" in pg_get_constraintdef(), but PostgreSQL
-- normalizes the operator to "<>". The original delta <> 0 constraint therefore
-- survived and rejected legitimate final HP snapshots (SQLSTATE 23514).
-- Preserve the nonzero rule for normal events, with an explicit snapshot only.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE resource_deltas
  DROP CONSTRAINT IF EXISTS resource_deltas_delta_check,
  DROP CONSTRAINT IF EXISTS chk_delta_nonzero_unless_snapshot,
  ADD CONSTRAINT chk_delta_nonzero_unless_snapshot
    CHECK (delta <> 0 OR COALESCE(delta_meta ->> 'snapshot', 'false') = 'true');
COMMIT;
