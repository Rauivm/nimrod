BEGIN;
ALTER TABLE arena_tournaments DROP CONSTRAINT arena_tournaments_rules_version_check;
ALTER TABLE arena_tournaments ADD CONSTRAINT arena_tournaments_rules_version_check
  CHECK (rules_version IN ('SRD-5.1-2014','SRD-5.2.1-2024','NIMROD-ARENA-1'));
ALTER TABLE arena_tournaments ADD CONSTRAINT arena_tournaments_regulation_terms_check CHECK (
  rules_version<>'NIMROD-ARENA-1' OR COALESCE(
    settings#>>'{arenaRegulation,version}'='1.0.0'
    AND settings#>>'{arenaRegulation,policyHash}' ~ '^[a-f0-9]{64}$'
    AND settings->>'entryGold'='0' AND settings->>'winGold'='0'
    AND settings->>'winXp'='0' AND settings->>'winReputation'='0' AND settings->>'lossReputation'='0'
    AND settings->'items'='[]'::jsonb,FALSE)
);
COMMIT;
