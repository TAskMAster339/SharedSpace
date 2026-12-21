CREATE TABLE interface_themes (
    id text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_-]{0,47}$'),
    visible boolean NOT NULL DEFAULT true,
    premium_only boolean NOT NULL DEFAULT false,
    CHECK (id <> 'classic' OR (visible AND NOT premium_only)),
    CHECK (id <> 'premium' OR premium_only)
);

INSERT INTO interface_themes (id, premium_only) VALUES
    ('classic', false), ('premium', true), ('winter', false);

ALTER TABLE users ADD COLUMN theme_id text REFERENCES interface_themes(id);

CREATE VIEW account_profiles AS
SELECT u.*, coalesce(t.id, 'classic') AS theme,
    (SELECT jsonb_object_agg(id, NOT premium_only OR u.role = 'premium')
     FROM interface_themes WHERE visible) AS theme_access
FROM effective_users u
JOIN users stored ON stored.id = u.id
LEFT JOIN interface_themes t ON t.id = coalesce(stored.theme_id, CASE WHEN u.role = 'premium' THEN 'premium' ELSE 'classic' END)
    AND t.visible AND (NOT t.premium_only OR u.role = 'premium');

CREATE FUNCTION notify_theme_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'users' THEN
        PERFORM pg_notify('inbox', NEW.id::text || ':theme:');
    ELSE
        PERFORM pg_notify('inbox', ':theme:');
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER user_theme_change AFTER UPDATE OF theme_id ON users
    FOR EACH ROW WHEN (OLD.theme_id IS DISTINCT FROM NEW.theme_id)
    EXECUTE FUNCTION notify_theme_change();
CREATE TRIGGER theme_catalog_change AFTER INSERT OR UPDATE OR DELETE ON interface_themes
    FOR EACH STATEMENT EXECUTE FUNCTION notify_theme_change();
