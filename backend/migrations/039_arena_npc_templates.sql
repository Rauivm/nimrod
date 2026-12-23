BEGIN;
-- A generated template is installed once. Re-running a batch never overwrites
-- GM edits, activation choices, strategies, images or historical participants.
ALTER TABLE arena_npcs ADD COLUMN template_key TEXT;
CREATE UNIQUE INDEX arena_npc_template_key ON arena_npcs(template_key) WHERE template_key IS NOT NULL;
COMMIT;
