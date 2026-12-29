CREATE TABLE IF NOT EXISTS forma_cleanup_jobs (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 google_file_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS forma_cleanup_jobs_owner_idx ON forma_cleanup_jobs(owner_id);
