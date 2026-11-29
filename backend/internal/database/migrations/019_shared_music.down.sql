DROP FUNCTION provision_shared_music_directory(uuid);
DROP INDEX directories_one_shared_music_root_per_parent;
ALTER TABLE directories
    DROP CONSTRAINT directories_shared_music_root_attributes,
    DROP COLUMN is_shared_music_root;
