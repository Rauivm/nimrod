BEGIN;
-- API eligibility remains fail-closed on the versioned capability validator.
-- Legacy profiles and legacy replays retain their original 1/2 restriction.
ALTER TABLE arena_matches DROP CONSTRAINT arena_matches_level_check;
ALTER TABLE arena_matches ADD CONSTRAINT arena_matches_level_check CHECK(level BETWEEN 1 AND 20);
COMMIT;
