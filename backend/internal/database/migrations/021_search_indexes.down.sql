DROP INDEX IF EXISTS idx_users_search_full_name;
DROP INDEX IF EXISTS idx_users_search_email;
DROP INDEX IF EXISTS idx_users_search_username;
DROP INDEX IF EXISTS idx_directories_search_name;
DROP INDEX IF EXISTS idx_files_search_name;
-- Do not remove pg_trgm: another feature or pre-existing installation may use it.
