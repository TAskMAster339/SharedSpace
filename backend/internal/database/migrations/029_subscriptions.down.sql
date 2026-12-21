ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_action_check,
    ADD CONSTRAINT admin_audit_action_check CHECK (action IN ('account_update','file_delete')) NOT VALID;
DROP VIEW effective_users;
DROP TABLE subscription_events, subscriptions, subscription_plans;
