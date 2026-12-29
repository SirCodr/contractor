-- Aplicar después de la migración de Better Auth, en la base dedicada al proyecto.
CREATE TABLE IF NOT EXISTS forma_templates (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 google_file_id text NOT NULL,
 name text NOT NULL,
 revision_id text NOT NULL,
 markers jsonb NOT NULL DEFAULT '[]'::jsonb,
 bindings jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,google_file_id)
);
CREATE TABLE IF NOT EXISTS forma_variables (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 key text NOT NULL,
 label text NOT NULL,
 value text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,key)
);
CREATE TABLE IF NOT EXISTS forma_documents (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 template_id uuid REFERENCES forma_templates(id) ON DELETE SET NULL,
 template_name text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS forma_templates_owner_idx ON forma_templates(owner_id);
CREATE INDEX IF NOT EXISTS forma_variables_owner_idx ON forma_variables(owner_id);
CREATE INDEX IF NOT EXISTS forma_documents_owner_idx ON forma_documents(owner_id,created_at DESC);
