ALTER TABLE directories DROP CONSTRAINT directories_purpose_check;
ALTER TABLE directories ADD CONSTRAINT directories_purpose_check CHECK (purpose IN ('general', 'audio', 'image'));

ALTER TABLE directories
    ADD COLUMN is_photo_root boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT directories_photo_root_attributes CHECK (
        NOT is_photo_root OR (
            purpose = 'image' AND type = 'regular' AND name = 'Картинки'
            AND parent_id IS NOT NULL AND deleted_at IS NULL
        )
    );

CREATE UNIQUE INDEX directories_one_photo_root_per_owner
    ON directories(owner_id) WHERE is_photo_root;

CREATE FUNCTION provision_photo_directory(root_id uuid, root_owner_id uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    existing_id uuid;
    replacement text;
    suffix integer := 2;
BEGIN
    IF EXISTS (SELECT 1 FROM directories WHERE owner_id = root_owner_id AND is_photo_root) THEN
        RETURN;
    END IF;

    SELECT id INTO existing_id FROM directories
    WHERE owner_id = root_owner_id AND parent_id = root_id
      AND name = 'Картинки' AND deleted_at IS NULL;

    IF existing_id IS NOT NULL THEN
        LOOP
            replacement := 'Картинки (' || suffix || ')';
            EXIT WHEN NOT EXISTS (
                SELECT 1 FROM directories
                WHERE owner_id = root_owner_id AND parent_id = root_id
                  AND name = replacement AND deleted_at IS NULL
            );
            suffix := suffix + 1;
        END LOOP;
        UPDATE directories SET name = replacement, updated_at = now() WHERE id = existing_id;
    END IF;

    INSERT INTO directories (name, owner_id, parent_id, purpose, is_photo_root)
    VALUES ('Картинки', root_owner_id, root_id, 'image', true);
END;
$$;

SELECT provision_photo_directory(id, owner_id)
FROM directories WHERE type = 'root' AND deleted_at IS NULL;

CREATE FUNCTION provision_photo_directory_after_root_insert()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM provision_photo_directory(NEW.id, NEW.owner_id);
    RETURN NEW;
END;
$$;

CREATE TRIGGER directories_provision_photo
AFTER INSERT ON directories
FOR EACH ROW WHEN (NEW.type = 'root' AND NEW.deleted_at IS NULL)
EXECUTE FUNCTION provision_photo_directory_after_root_insert();

ALTER TABLE directories
    ADD COLUMN is_shared_photo_root boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT directories_shared_photo_root_attributes CHECK (
        NOT is_shared_photo_root OR (
            NOT is_photo_root AND purpose = 'image' AND type = 'regular' AND parent_id IS NOT NULL
        )
    );

CREATE UNIQUE INDEX directories_one_shared_photo_root_per_parent
    ON directories(parent_id) WHERE is_shared_photo_root AND deleted_at IS NULL;

CREATE FUNCTION provision_shared_photo_directory(shared_id uuid)
RETURNS TABLE (id uuid, name varchar) LANGUAGE plpgsql AS $$
DECLARE
    parent_directory_id uuid;
    parent_owner_id uuid;
    folder_name varchar := 'Картинки';
    suffix integer := 2;
BEGIN
    SELECT d.id, sd.owner_id INTO parent_directory_id, parent_owner_id
    FROM shared_directories sd
    JOIN directories d ON d.id = sd.directory_id
    WHERE sd.id = shared_id AND d.deleted_at IS NULL AND d.purpose = 'general'
    FOR UPDATE OF d;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    RETURN QUERY SELECT d.id, d.name FROM directories d
        WHERE d.parent_id = parent_directory_id AND d.is_shared_photo_root AND d.deleted_at IS NULL;
    IF FOUND THEN
        RETURN;
    END IF;

    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM directories d
            WHERE d.parent_id = parent_directory_id AND d.name = folder_name AND d.deleted_at IS NULL
        ) THEN
            RETURN QUERY INSERT INTO directories AS d (name, owner_id, parent_id, purpose, is_shared_photo_root)
                VALUES (folder_name, parent_owner_id, parent_directory_id, 'image', true)
                ON CONFLICT DO NOTHING
                RETURNING d.id, d.name;
            IF FOUND THEN
                RETURN;
            END IF;
        END IF;
        folder_name := format('Картинки (%s)', suffix);
        suffix := suffix + 1;
    END LOOP;
END;
$$;

CREATE FUNCTION enforce_photo_directory_content()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.mime_type NOT IN ('image/jpeg', 'image/png', 'image/gif', 'image/webp')
       AND EXISTS (SELECT 1 FROM directories WHERE id = NEW.directory_id AND purpose = 'image') THEN
        RAISE EXCEPTION 'unsupported file type in photo directory'
            USING ERRCODE = '23514', CONSTRAINT = 'files_photo_content';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER files_enforce_photo_directory_content
BEFORE INSERT OR UPDATE OF directory_id, mime_type ON files
FOR EACH ROW EXECUTE FUNCTION enforce_photo_directory_content();
