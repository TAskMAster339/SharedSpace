DROP TRIGGER live_memberships ON shared_directory_members;
DROP TRIGGER live_folders ON directories;
DROP TRIGGER live_files_insert ON files;
DROP TRIGGER live_files_update ON files;
DROP TRIGGER live_files_delete ON files;
DROP FUNCTION signal_membership_change(), signal_folder_change(), signal_file_change(), signal_directory_change(uuid);
