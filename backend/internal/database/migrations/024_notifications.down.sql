DROP TRIGGER membership_notice ON shared_directory_members;
DROP TRIGGER invitation_notice ON directory_invitations;
DROP FUNCTION membership_event(), invitation_event(), notify_user(uuid,text,uuid,uuid);
DROP TABLE notifications, notification_settings;
