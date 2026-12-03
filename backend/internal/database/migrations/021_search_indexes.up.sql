-- Additive indexes only. pg_trgm is a trusted PostgreSQL extension. Building GIN
-- indexes inside the migration transaction takes write locks: schedule rollout
-- for a quiet period on large installations, and keep old clients running.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
DO $$ DECLARE extension_schema text; BEGIN
 SELECT n.nspname INTO extension_schema FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='pg_trgm';
 PERFORM set_config('search_path',current_setting('search_path') || ',' || quote_ident(extension_schema),true);
END $$;
CREATE INDEX idx_files_search_name ON files USING gin(filename gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX idx_directories_search_name ON directories USING gin(name gin_trgm_ops) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_search_username ON users USING gin(username gin_trgm_ops);
CREATE INDEX idx_users_search_email ON users USING gin(email gin_trgm_ops);
CREATE INDEX idx_users_search_full_name ON users USING gin((COALESCE(first_name,'') || ' ' || COALESCE(second_name,'')) gin_trgm_ops);
