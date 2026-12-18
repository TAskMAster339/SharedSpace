CREATE TABLE notification_settings (
    user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    preferences jsonb NOT NULL
);
CREATE TABLE notifications (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recipient uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    kind text NOT NULL,
    actor uuid REFERENCES users ON DELETE SET NULL,
    target uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    seen boolean NOT NULL DEFAULT false,
    visible boolean NOT NULL,
    mail_due timestamptz,
    attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX notifications_history ON notifications(recipient,id DESC) WHERE visible;
CREATE INDEX notifications_mail ON notifications(mail_due) WHERE mail_due IS NOT NULL;
CREATE INDEX notifications_expiry ON notifications(created_at);
CREATE INDEX notifications_edits ON notifications(target,created_at) WHERE kind='edit';

CREATE FUNCTION notify_user(uid uuid, event_kind text, author uuid, object_id uuid)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE prefs jsonb; in_app boolean; send_mail boolean; event_id bigint;
BEGIN
    IF uid=author OR NOT EXISTS (SELECT FROM users WHERE id=uid) THEN RETURN; END IF;
    SELECT preferences INTO prefs FROM notification_settings WHERE user_id=uid;
    in_app := coalesce((prefs->'app'->>event_kind)::boolean,event_kind <> 'login');
    send_mail := coalesce((prefs->'email'->>event_kind)::boolean,event_kind IN ('invite','accepted','role','removed','delete','login'));
    IF event_kind='edit' AND EXISTS (SELECT FROM notifications WHERE target=object_id AND recipient=uid
        AND kind='edit' AND created_at>now()-interval '5 minutes') THEN RETURN; END IF;
    IF in_app OR send_mail THEN
        INSERT INTO notifications(recipient,kind,actor,target,visible,mail_due)
        VALUES(uid,event_kind,author,object_id,in_app,CASE WHEN send_mail THEN now() END) RETURNING id INTO event_id;
    END IF;
    IF in_app OR event_kind='invite' THEN
        PERFORM pg_notify('inbox',uid::text||':'||event_kind||':'||coalesce(event_id::text,''));
    END IF;
END $$;

CREATE FUNCTION invitation_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' THEN
        PERFORM notify_user(NEW.invited_user_id,'invite',NEW.invited_by,NEW.id);
    ELSIF NEW.status<>OLD.status THEN
        UPDATE notifications SET seen=true,mail_due=NULL WHERE recipient=NEW.invited_user_id AND kind='invite' AND target=NEW.id;
        PERFORM pg_notify('inbox',NEW.invited_user_id::text||':invitations:');
        IF NEW.status IN ('accepted','declined') THEN
            PERFORM notify_user(NEW.invited_by,NEW.status,NEW.invited_user_id,NEW.shared_directory_id);
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER invitation_notice AFTER INSERT OR UPDATE OF status ON directory_invitations
FOR EACH ROW EXECUTE FUNCTION invitation_event();

CREATE FUNCTION membership_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='DELETE' THEN
        IF EXISTS(SELECT FROM shared_directories WHERE id=OLD.shared_directory_id AND owner_id<>OLD.user_id) THEN
            PERFORM notify_user(OLD.user_id,'removed',NULL,OLD.shared_directory_id);
        END IF;
    ELSIF NEW.role<>OLD.role THEN
        PERFORM notify_user(NEW.user_id,'role',NULL,NEW.shared_directory_id);
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER membership_notice AFTER DELETE OR UPDATE OF role ON shared_directory_members
FOR EACH ROW EXECUTE FUNCTION membership_event();
