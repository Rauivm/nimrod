BEGIN;
CREATE TABLE arena_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES users(id),
  character_id UUID REFERENCES player_characters(id),
  label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 160),
  source_kind TEXT NOT NULL CHECK(source_kind IN ('upload','foundry','library','derived')),
  source_paths JSONB NOT NULL DEFAULT '[]',
  source_media_id UUID REFERENCES arena_media(id),
  status TEXT NOT NULL CHECK(status IN ('pending','ready','fallback')),
  storage_name TEXT,
  sha256 TEXT,
  width INT,
  height INT,
  byte_size INT,
  failure TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(status<>'ready' OR (storage_name ~ '^[a-f0-9]{64}\.webp$' AND sha256 ~ '^[a-f0-9]{64}$'
    AND width BETWEEN 1 AND 2048 AND height BETWEEN 1 AND 2048 AND byte_size>0))
);
CREATE INDEX arena_media_character ON arena_media(character_id,created_at DESC);
ALTER TABLE arena_npcs ADD COLUMN image_id UUID REFERENCES arena_media(id);
ALTER TABLE arena_npcs ADD COLUMN modes TEXT[] NOT NULL DEFAULT '{free}' CHECK(modes<@ARRAY['free','tournament']::text[]);
CREATE FUNCTION arena_media_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status<>'pending' OR NEW.status NOT IN ('ready','fallback') OR
    (NEW.id,NEW.created_by,NEW.character_id,NEW.label,NEW.source_kind,NEW.source_paths,NEW.source_media_id,NEW.created_at)
    IS DISTINCT FROM
    (OLD.id,OLD.created_by,OLD.character_id,OLD.label,OLD.source_kind,OLD.source_paths,OLD.source_media_id,OLD.created_at)
  THEN RAISE EXCEPTION 'Arena media snapshots are immutable'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER arena_media_immutable BEFORE UPDATE ON arena_media FOR EACH ROW EXECUTE FUNCTION arena_media_immutable();
COMMIT;
