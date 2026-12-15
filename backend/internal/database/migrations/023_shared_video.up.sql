ALTER TABLE directories
    ADD COLUMN is_shared_video_root boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT directories_shared_video_root_attributes CHECK (
        NOT is_shared_video_root OR (
            NOT is_video_root AND purpose = 'video' AND type = 'regular' AND parent_id IS NOT NULL
        )
    );

CREATE UNIQUE INDEX directories_one_shared_video_root_per_parent
    ON directories(parent_id) WHERE is_shared_video_root AND deleted_at IS NULL;

CREATE FUNCTION provision_shared_video_directory(shared_id uuid)
RETURNS TABLE (id uuid, name varchar) LANGUAGE plpgsql AS $$
DECLARE
    parent_directory_id uuid;
    parent_owner_id uuid;
    folder_name varchar := 'Видео';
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
        WHERE d.parent_id = parent_directory_id AND d.is_shared_video_root AND d.deleted_at IS NULL;
    IF FOUND THEN
        RETURN;
    END IF;

    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM directories d
            WHERE d.parent_id = parent_directory_id AND d.name = folder_name AND d.deleted_at IS NULL
        ) THEN
            RETURN QUERY INSERT INTO directories AS d (name, owner_id, parent_id, purpose, is_shared_video_root)
                VALUES (folder_name, parent_owner_id, parent_directory_id, 'video', true)
                ON CONFLICT DO NOTHING
                RETURNING d.id, d.name;
            IF FOUND THEN
                RETURN;
            END IF;
        END IF;
        folder_name := format('Видео (%s)', suffix);
        suffix := suffix + 1;
    END LOOP;
END;
$$;
