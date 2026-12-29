ALTER TABLE forma_templates ADD COLUMN IF NOT EXISTS source_file_id text;
CREATE UNIQUE INDEX IF NOT EXISTS forma_templates_source_unique ON forma_templates(owner_id, source_file_id) WHERE source_file_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS forma_word_copies (
 owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 source_id text NOT NULL,
 google_id text NOT NULL,
 PRIMARY KEY(owner_id, source_id)
);
