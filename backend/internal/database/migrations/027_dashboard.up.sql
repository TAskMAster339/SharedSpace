CREATE TABLE dashboard_layouts (
    account uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    layout jsonb NOT NULL
);
CREATE TABLE dashboard_pins (
    account uuid REFERENCES users ON DELETE CASCADE,
    directory uuid REFERENCES directories ON DELETE CASCADE,
    pinned_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account, directory)
);
CREATE INDEX dashboard_pins_directory_idx ON dashboard_pins(directory);
