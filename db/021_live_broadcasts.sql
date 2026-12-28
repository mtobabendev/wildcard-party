-- Same bounded ephemeral room table as ensureLiveSchema(); safe to apply more than once.
BEGIN;
CREATE TABLE IF NOT EXISTS wildcard_live_rooms (
 area text PRIMARY KEY CHECK (area IN ('penny','kandy','ashley','lucy','erica')),
 id uuid UNIQUE NOT NULL,
 host_id uuid NOT NULL REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 version integer NOT NULL DEFAULT 0,
 state jsonb NOT NULL
);
ALTER TABLE wildcard_live_rooms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE wildcard_live_rooms FROM PUBLIC;
COMMIT;
