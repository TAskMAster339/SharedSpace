ALTER TABLE subscription_plans
    ADD COLUMN storage_gb integer NOT NULL DEFAULT 100 CHECK (storage_gb BETWEEN 5 AND 8388607),
    ADD COLUMN shared_dirs_quota integer NOT NULL DEFAULT 50 CHECK (shared_dirs_quota >= 5),
    ADD COLUMN share_links_quota integer NOT NULL DEFAULT 10000 CHECK (share_links_quota >= 100);

UPDATE subscription_plans SET monthly_price=-299 WHERE plan='premium' AND monthly_price=-200;

CREATE OR REPLACE VIEW effective_users AS
SELECT id, username, first_name, second_name, email, password_hash, activated, created_at, updated_at,
    storage_used, shared_dirs_count, share_links_count,
    CASE WHEN subscribed THEN 'premium'::account_role ELSE role END AS role,
    CASE WHEN subscribed THEN greatest(storage_quota,(SELECT storage_gb::bigint * 1073741824 FROM subscription_plans WHERE plan='premium')) ELSE storage_quota END AS storage_quota,
    CASE WHEN subscribed THEN greatest(shared_dirs_quota,(SELECT shared_dirs_quota FROM subscription_plans WHERE plan='premium')) ELSE shared_dirs_quota END AS shared_dirs_quota,
    CASE WHEN subscribed THEN greatest(share_links_quota,(SELECT share_links_quota FROM subscription_plans WHERE plan='premium')) ELSE share_links_quota END AS share_links_quota
FROM (SELECT u.*, (u.role='premium' OR (u.role='common' AND EXISTS (
    SELECT FROM subscriptions s WHERE s.user_id=u.id AND s.expires_at>statement_timestamp()
))) AS subscribed FROM users u) AS accounts;
