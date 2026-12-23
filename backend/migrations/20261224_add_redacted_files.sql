-- PRIVORA redacted-file ownership metadata
-- Review and apply separately to each database after taking a backup.
-- This migration does not backfill legacy files; legacy file IDs will return 404.

CREATE TABLE IF NOT EXISTS redacted_files (
    id SERIAL PRIMARY KEY,
    file_id VARCHAR(32) NOT NULL UNIQUE,
    scan_id INTEGER NOT NULL REFERENCES scans(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    company_id INTEGER NULL REFERENCES companies(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS ix_redacted_files_file_id
    ON redacted_files (file_id);
CREATE INDEX IF NOT EXISTS ix_redacted_files_scan_id
    ON redacted_files (scan_id);
CREATE INDEX IF NOT EXISTS ix_redacted_files_user_id
    ON redacted_files (user_id);
CREATE INDEX IF NOT EXISTS ix_redacted_files_company_id
    ON redacted_files (company_id);
CREATE INDEX IF NOT EXISTS ix_redacted_files_created_at
    ON redacted_files (created_at);
