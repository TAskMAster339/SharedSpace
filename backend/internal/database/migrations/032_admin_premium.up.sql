CREATE OR REPLACE VIEW effective_users AS
SELECT id, username, first_name, second_name, email, password_hash, activated, created_at, updated_at,
    storage_used, shared_dirs_count, share_links_count,
    CASE WHEN subscribed AND role <> 'admin' THEN 'premium'::account_role ELSE role END AS role,
    CASE WHEN subscribed THEN greatest(storage_quota,(SELECT storage_gb::bigint * 1073741824 FROM subscription_plans WHERE plan='premium')) ELSE storage_quota END AS storage_quota,
    CASE WHEN subscribed THEN greatest(shared_dirs_quota,(SELECT shared_dirs_quota FROM subscription_plans WHERE plan='premium')) ELSE shared_dirs_quota END AS shared_dirs_quota,
    CASE WHEN subscribed THEN greatest(share_links_quota,(SELECT share_links_quota FROM subscription_plans WHERE plan='premium')) ELSE share_links_quota END AS share_links_quota
FROM (SELECT u.*, (u.role IN ('premium','admin') OR (u.role='common' AND EXISTS (
    SELECT FROM subscriptions s WHERE s.user_id=u.id AND s.expires_at>statement_timestamp()
))) AS subscribed FROM users u) AS accounts;

CREATE OR REPLACE VIEW account_profiles AS
SELECT u.*, coalesce(t.id, 'classic') AS theme,
    (SELECT jsonb_object_agg(id, NOT premium_only OR u.role IN ('premium','admin'))
     FROM interface_themes WHERE visible) AS theme_access
FROM effective_users u
JOIN users stored ON stored.id = u.id
LEFT JOIN interface_themes t ON t.id = coalesce(stored.theme_id, CASE WHEN u.role IN ('premium','admin') THEN 'premium' ELSE 'classic' END)
    AND t.visible AND (NOT t.premium_only OR u.role IN ('premium','admin'));
