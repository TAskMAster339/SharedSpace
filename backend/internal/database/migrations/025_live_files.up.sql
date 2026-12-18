CREATE FUNCTION signal_directory_change(folder uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    root_owner uuid;
    shared_id uuid;
BEGIN
    IF folder IS NULL THEN RETURN; END IF;
    WITH RECURSIVE ancestors AS (
        SELECT id, parent_id, owner_id, 0 AS depth FROM directories WHERE id = folder
        UNION ALL
        SELECT d.id, d.parent_id, d.owner_id, a.depth + 1
        FROM directories d JOIN ancestors a ON d.id = a.parent_id
    )
    SELECT a.owner_id, sd.id INTO root_owner, shared_id
    FROM ancestors a LEFT JOIN shared_directories sd ON sd.directory_id = a.id
    WHERE sd.id IS NOT NULL OR a.parent_id IS NULL
    ORDER BY a.depth LIMIT 1;

    IF root_owner IS NULL THEN RETURN; END IF;
    PERFORM pg_notify('directory_sync', recipient::text || ':files:' || coalesce(shared_id::text, 'personal'))
    FROM (
        SELECT root_owner AS recipient
        UNION
        SELECT user_id FROM shared_directory_members WHERE shared_directory_id = shared_id
    ) recipients;
END $$;

CREATE FUNCTION signal_file_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        PERFORM signal_directory_change(directory_id)
        FROM (SELECT DISTINCT directory_id FROM added WHERE deleted_at IS NULL) folders;
    ELSIF TG_OP = 'DELETE' THEN
        PERFORM signal_directory_change(directory_id)
        FROM (SELECT DISTINCT directory_id FROM removed WHERE deleted_at IS NULL) folders;
    ELSE
        PERFORM signal_directory_change(directory_id)
        FROM (
            SELECT directory_id FROM removed WHERE deleted_at IS NULL
            UNION
            SELECT directory_id FROM added WHERE deleted_at IS NULL
        ) folders;
    END IF;
    RETURN NULL;
END $$;

CREATE TRIGGER live_files_insert AFTER INSERT ON files REFERENCING NEW TABLE AS added
FOR EACH STATEMENT EXECUTE FUNCTION signal_file_change();
CREATE TRIGGER live_files_update AFTER UPDATE ON files REFERENCING OLD TABLE AS removed NEW TABLE AS added
FOR EACH STATEMENT EXECUTE FUNCTION signal_file_change();
CREATE TRIGGER live_files_delete AFTER DELETE ON files REFERENCING OLD TABLE AS removed
FOR EACH STATEMENT EXECUTE FUNCTION signal_file_change();

CREATE FUNCTION signal_folder_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP <> 'INSERT' THEN
        PERFORM signal_directory_change(OLD.parent_id);
    END IF;
    IF TG_OP <> 'DELETE' THEN
        PERFORM signal_directory_change(NEW.id);
        IF TG_OP = 'INSERT' OR OLD.parent_id IS DISTINCT FROM NEW.parent_id THEN
            PERFORM signal_directory_change(NEW.parent_id);
        END IF;
    END IF;
    RETURN NULL;
END $$;

CREATE TRIGGER live_folders AFTER INSERT OR DELETE OR UPDATE OF parent_id, name, deleted_at
ON directories FOR EACH ROW EXECUTE FUNCTION signal_folder_change();

CREATE FUNCTION signal_membership_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('directory_sync', coalesce(NEW.user_id, OLD.user_id)::text || ':access:');
    RETURN NULL;
END $$;

CREATE TRIGGER live_memberships AFTER INSERT OR DELETE OR UPDATE OF role
ON shared_directory_members FOR EACH ROW EXECUTE FUNCTION signal_membership_change();
