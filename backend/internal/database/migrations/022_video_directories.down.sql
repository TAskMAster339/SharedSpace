DROP TRIGGER files_enforce_media_content ON files;
DROP FUNCTION enforce_media_directory_content();
DROP TRIGGER directories_provision_video ON directories;
DROP FUNCTION provision_video_directory_after_root_insert();
DROP FUNCTION provision_video_directory(uuid, uuid);
ALTER TABLE directories DROP COLUMN is_video_root;
UPDATE directories SET purpose = 'general' WHERE purpose = 'video';
ALTER TABLE directories DROP CONSTRAINT directories_purpose_check;
ALTER TABLE directories ADD CONSTRAINT directories_purpose_check CHECK (purpose IN ('general', 'audio', 'image'));
