CREATE OR REPLACE VIEW effective_users AS
SELECT id, username, first_name, second_name, email, password_hash, activated, created_at, updated_at,
    storage_used, shared_dirs_count, share_links_count,
    CASE WHEN subscribed THEN 'premium'::account_role ELSE role END AS role,
    CASE WHEN subscribed THEN greatest(storage_quota,107374182400) ELSE storage_quota END AS storage_quota,
    CASE WHEN subscribed THEN greatest(shared_dirs_quota,50) ELSE shared_dirs_quota END AS shared_dirs_quota,
    CASE WHEN subscribed THEN greatest(share_links_quota,1000) ELSE share_links_quota END AS share_links_quota
FROM (SELECT u.*, u.role='common' AND EXISTS (
    SELECT FROM subscriptions s WHERE s.user_id=u.id AND s.expires_at>statement_timestamp()
) AS subscribed FROM users u) AS accounts;

ALTER TABLE subscription_plans
    DROP COLUMN storage_gb,
    DROP COLUMN shared_dirs_quota,
    DROP COLUMN share_links_quota;
