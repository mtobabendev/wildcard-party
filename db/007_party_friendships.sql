-- Additive, explicit migration. Apply only to an approved Party database.
-- Private schema: no Supabase Data API exposure or new public table grants.
BEGIN;
CREATE SCHEMA IF NOT EXISTS party_social;
REVOKE ALL ON SCHEMA party_social FROM PUBLIC;
CREATE TABLE IF NOT EXISTS party_social.friendships (
  account_low uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
  account_high uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_low, account_high),
  CHECK (account_low < account_high),
  CHECK (requested_by IN (account_low, account_high))
);
CREATE INDEX IF NOT EXISTS friendships_high_idx ON party_social.friendships (account_high, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS friendships_low_idx ON party_social.friendships (account_low, status, updated_at DESC);
ALTER TABLE party_social.friendships ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.friendships FROM PUBLIC;
COMMIT;
