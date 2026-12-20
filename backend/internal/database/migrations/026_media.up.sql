CREATE TABLE video_progress (
    account uuid REFERENCES users ON DELETE CASCADE,
    file_id uuid REFERENCES files ON DELETE CASCADE,
    source_key text NOT NULL,
    position double precision NOT NULL CHECK (position >= 0),
    revision bigint NOT NULL,
    PRIMARY KEY (account, file_id)
);
CREATE TABLE media_rooms (
    directory uuid PRIMARY KEY REFERENCES directories ON DELETE CASCADE,
    id uuid UNIQUE NOT NULL,
    host uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    state jsonb NOT NULL,
    expires timestamptz NOT NULL
);
CREATE TABLE media_devices (
    account uuid REFERENCES users ON DELETE CASCADE,
    device uuid NOT NULL,
    state jsonb NOT NULL,
    pending jsonb,
    expires timestamptz NOT NULL,
    PRIMARY KEY (account,device)
);
CREATE INDEX media_device_expiry ON media_devices(expires);
CREATE INDEX media_room_expiry ON media_rooms(expires);
CREATE TABLE media_commands (
    account uuid REFERENCES users ON DELETE CASCADE,
    id uuid NOT NULL,
    created timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account, id)
);
CREATE INDEX media_commands_created ON media_commands(created);
