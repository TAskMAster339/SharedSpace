ALTER TABLE directories DROP CONSTRAINT directories_purpose_check;
ALTER TABLE directories ADD CONSTRAINT directories_purpose_check CHECK (purpose IN ('general', 'audio', 'image', 'video'));

ALTER TABLE directories
    ADD COLUMN is_video_root boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT directories_video_root_attributes CHECK (
        NOT is_video_root OR (
            purpose = 'video' AND type = 'regular' AND name = 'Видео'
            AND parent_id IS NOT NULL AND deleted_at IS NULL
        )
    );

CREATE UNIQUE INDEX directories_one_video_root_per_owner
    ON directories(owner_id) WHERE is_video_root;

CREATE FUNCTION provision_video_directory(root_id uuid, root_owner_id uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    existing_id uuid;
    replacement text;
    suffix integer := 2;
BEGIN
    IF EXISTS (SELECT 1 FROM directories WHERE owner_id = root_owner_id AND is_video_root) THEN
        RETURN;
    END IF;

    SELECT id INTO existing_id FROM directories
    WHERE owner_id = root_owner_id AND parent_id = root_id
      AND name = 'Видео' AND deleted_at IS NULL;

    IF existing_id IS NOT NULL THEN
        LOOP
            replacement := 'Видео (' || suffix || ')';
            EXIT WHEN NOT EXISTS (
                SELECT 1 FROM directories
                WHERE owner_id = root_owner_id AND parent_id = root_id
                  AND name = replacement AND deleted_at IS NULL
            );
            suffix := suffix + 1;
        END LOOP;
        UPDATE directories SET name = replacement, updated_at = now() WHERE id = existing_id;
    END IF;

    INSERT INTO directories (name, owner_id, parent_id, purpose, is_video_root)
    VALUES ('Видео', root_owner_id, root_id, 'video', true);
END;
$$;

SELECT provision_video_directory(id, owner_id)
FROM directories WHERE type = 'root' AND deleted_at IS NULL;

CREATE FUNCTION provision_video_directory_after_root_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM provision_video_directory(NEW.id, NEW.owner_id);
    RETURN NEW;
END;
$$;

CREATE TRIGGER directories_provision_video
AFTER INSERT ON directories
FOR EACH ROW WHEN (NEW.type = 'root' AND NEW.deleted_at IS NULL)
EXECUTE FUNCTION provision_video_directory_after_root_insert();

CREATE FUNCTION enforce_media_directory_content()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM directories WHERE id = NEW.directory_id
        AND purpose IN ('audio', 'video') AND split_part(NEW.mime_type, '/', 1) <> purpose) THEN
        RAISE EXCEPTION 'unsupported media type' USING ERRCODE = '23514', CONSTRAINT = 'files_media_content';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER files_enforce_media_content
BEFORE INSERT OR UPDATE OF directory_id, mime_type ON files
FOR EACH ROW EXECUTE FUNCTION enforce_media_directory_content();
