BEGIN;
-- Preserve every existing v3.0 choice. This is a versioned extension of the
-- constraint, not a rewrite of approvals, sources, matches, or economy.
ALTER TABLE arena_character_choices DROP CONSTRAINT arena_character_choices_selection_check;
ALTER TABLE arena_character_choices ADD CONSTRAINT arena_character_choices_selection_check CHECK (
  jsonb_typeof(selection)='object'
  AND selection ? 'rules' AND selection ? 'engineVersion'
  AND COALESCE(selection->>'rules'='SRD-5.2.1-2024'
    AND selection->>'engineVersion' IN ('arena-3.0.0','arena-3.1.0'),FALSE)
);
COMMIT;
