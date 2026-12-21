DROP TRIGGER user_theme_change ON users;
DROP TRIGGER theme_catalog_change ON interface_themes;
DROP FUNCTION notify_theme_change();
DROP VIEW account_profiles;
ALTER TABLE users DROP COLUMN theme_id;
DROP TABLE interface_themes;
