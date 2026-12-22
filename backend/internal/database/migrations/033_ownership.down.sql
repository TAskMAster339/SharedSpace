DO $$ BEGIN
    IF EXISTS (SELECT FROM ownership_transfers) THEN RAISE EXCEPTION 'Resolve pending transfers before rollback'; END IF;
END $$;
DROP TRIGGER retain_transfers ON users;
DROP TRIGGER guard_file_transfer ON files;
DROP TRIGGER guard_directory_transfer ON directories;
DROP TRIGGER finish_ownership ON ownership_transfers;
DROP FUNCTION detach_pending(),guard_transfer(),finish_transfer();
ALTER TABLE files DROP COLUMN transfer_id, ALTER COLUMN owner_id SET NOT NULL, ALTER COLUMN directory_id SET NOT NULL;
ALTER TABLE directories DROP COLUMN transfer_id, ALTER COLUMN owner_id SET NOT NULL;
DROP TABLE ownership_transfers;
