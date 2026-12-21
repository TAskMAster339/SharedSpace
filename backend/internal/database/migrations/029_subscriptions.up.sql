CREATE TABLE subscription_plans (
    plan text PRIMARY KEY CHECK (plan='premium'),
    monthly_price integer NOT NULL
);
INSERT INTO subscription_plans VALUES ('premium', -200);

CREATE TABLE subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid UNIQUE NOT NULL REFERENCES users ON DELETE CASCADE,
    plan text NOT NULL DEFAULT 'premium' REFERENCES subscription_plans,
    started_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    notice_stage smallint NOT NULL DEFAULT 0
);
CREATE INDEX subscriptions_due ON subscriptions(expires_at) WHERE notice_stage<3;

CREATE TABLE subscription_events (
    operation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id uuid NOT NULL REFERENCES subscriptions ON DELETE CASCADE,
    actor_id uuid REFERENCES users ON DELETE SET NULL,
    event_type text NOT NULL CHECK (event_type IN ('grant','extend','expire','revoke')),
    duration_days integer NOT NULL DEFAULT 0,
    previous_expires_at timestamptz,
    new_expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX subscription_history ON subscription_events(subscription_id,created_at DESC);

CREATE VIEW effective_users AS
SELECT id, username, first_name, second_name, email, password_hash, activated, created_at, updated_at,
    storage_used, shared_dirs_count, share_links_count,
    CASE WHEN subscribed THEN 'premium'::account_role ELSE role END AS role,
    CASE WHEN subscribed THEN greatest(storage_quota,107374182400) ELSE storage_quota END AS storage_quota,
    CASE WHEN subscribed THEN greatest(shared_dirs_quota,50) ELSE shared_dirs_quota END AS shared_dirs_quota,
    CASE WHEN subscribed THEN greatest(share_links_quota,1000) ELSE share_links_quota END AS share_links_quota
FROM (SELECT u.*, u.role='common' AND EXISTS (
    SELECT FROM subscriptions s WHERE s.user_id=u.id AND s.expires_at>statement_timestamp()
) AS subscribed FROM users u) AS accounts;

ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_action_check,
    ADD CONSTRAINT admin_audit_action_check CHECK (action IN ('account_update','file_delete','subscription','price'));
