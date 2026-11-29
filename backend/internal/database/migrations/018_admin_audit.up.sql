CREATE TABLE admin_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id uuid NOT NULL,
    actor_username text NOT NULL,
    action text NOT NULL CHECK (action IN ('account_update', 'file_delete')),
    target_id uuid NOT NULL,
    details jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX admin_audit_target ON admin_audit (target_id, id DESC);
CREATE INDEX admin_audit_action ON admin_audit (action, id DESC);
