CREATE TABLE ownership_transfers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sender uuid REFERENCES users ON DELETE SET NULL,
    recipient uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    object_id uuid NOT NULL UNIQUE,
    kind text NOT NULL CHECK (kind IN ('file','directory')),
    label text NOT NULL,
    bytes bigint NOT NULL CHECK (bytes>=0),
    file_count integer NOT NULL,
    expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '24 hours',
    CHECK (sender<>recipient)
);
CREATE INDEX ownership_expiry ON ownership_transfers(expires_at);
CREATE INDEX ownership_sender ON ownership_transfers(sender);
CREATE INDEX ownership_recipient ON ownership_transfers(recipient);
ALTER TABLE directories ADD COLUMN transfer_id uuid REFERENCES ownership_transfers DEFERRABLE INITIALLY DEFERRED,
    ALTER COLUMN owner_id DROP NOT NULL,
    ADD CHECK (owner_id IS NOT NULL OR transfer_id IS NOT NULL);
ALTER TABLE files ADD COLUMN transfer_id uuid REFERENCES ownership_transfers DEFERRABLE INITIALLY DEFERRED,
    ALTER COLUMN owner_id DROP NOT NULL, ALTER COLUMN directory_id DROP NOT NULL,
    ADD CHECK ((owner_id IS NOT NULL AND directory_id IS NOT NULL) OR transfer_id IS NOT NULL);
CREATE INDEX directories_pending ON directories(transfer_id) WHERE transfer_id IS NOT NULL;
CREATE INDEX files_pending ON files(transfer_id) WHERE transfer_id IS NOT NULL;

CREATE FUNCTION guard_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent uuid;
BEGIN
    IF TG_OP<>'INSERT' AND OLD.transfer_id IS NOT NULL THEN
        IF TG_OP='DELETE' AND NOT EXISTS(SELECT FROM ownership_transfers WHERE id=OLD.transfer_id) THEN RETURN OLD; END IF;
        IF TG_OP='UPDATE' AND (NEW.transfer_id IS NULL OR (NEW.owner_id IS NULL AND OLD.owner_id IS NOT NULL)) THEN RETURN NEW; END IF;
        RAISE EXCEPTION 'ownership pending' USING ERRCODE='23514',CONSTRAINT='ownership_pending';
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    IF TG_TABLE_NAME='files' THEN parent:=NEW.directory_id; ELSE parent:=NEW.parent_id; END IF;
    IF NEW.transfer_id IS NULL AND EXISTS(SELECT FROM directories WHERE id=parent AND transfer_id IS NOT NULL) THEN
        RAISE EXCEPTION 'ownership pending' USING ERRCODE='23514',CONSTRAINT='ownership_pending';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER guard_file_transfer BEFORE INSERT OR UPDATE OR DELETE ON files FOR EACH ROW EXECUTE FUNCTION guard_transfer();
CREATE TRIGGER guard_directory_transfer BEFORE INSERT OR UPDATE OR DELETE ON directories FOR EACH ROW EXECUTE FUNCTION guard_transfer();

CREATE FUNCTION detach_pending() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE directories d SET owner_id=NULL,parent_id=CASE WHEN d.id=t.object_id THEN NULL ELSE parent_id END
        FROM ownership_transfers t WHERE t.sender=OLD.id AND d.transfer_id=t.id;
    UPDATE files f SET owner_id=NULL,directory_id=CASE WHEN f.id=t.object_id THEN NULL ELSE directory_id END
        FROM ownership_transfers t WHERE t.sender=OLD.id AND f.transfer_id=t.id;
    RETURN OLD;
END $$;
CREATE TRIGGER retain_transfers BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION detach_pending();

CREATE FUNCTION finish_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.sender IS NULL THEN
        INSERT INTO file_version_cleanup(object_key,eligible_at)
            SELECT object_key,now() FROM files WHERE transfer_id=OLD.id
            ON CONFLICT (object_key) DO UPDATE SET eligible_at=now();
        DELETE FROM directories WHERE transfer_id=OLD.id;
        DELETE FROM files WHERE transfer_id=OLD.id;
    ELSE
        UPDATE directories SET transfer_id=NULL WHERE transfer_id=OLD.id;
        UPDATE files SET transfer_id=NULL WHERE transfer_id=OLD.id;
    END IF;
    DELETE FROM notifications WHERE target=OLD.id AND kind IN ('transfer_in','transfer_out');
    PERFORM pg_notify('inbox',OLD.recipient::text||':sync:');
    IF OLD.sender IS NOT NULL THEN PERFORM pg_notify('inbox',OLD.sender::text||':sync:'); END IF;
    RETURN OLD;
END $$;
CREATE TRIGGER finish_ownership AFTER DELETE ON ownership_transfers FOR EACH ROW EXECUTE FUNCTION finish_transfer();
