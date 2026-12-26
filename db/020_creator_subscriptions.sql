-- Apply as the existing Party schema owner after Owner Gate.
BEGIN;
CREATE TABLE IF NOT EXISTS party_social.creator_subscriptions (
 id uuid PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 area text NOT NULL CHECK (area IN ('penny','kandy','ashley','lucy','erica')),
 bot_account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id),
 conversation_id uuid NOT NULL REFERENCES public.wildcard_conversations(id) ON DELETE CASCADE,
 active boolean NOT NULL DEFAULT true,
 followups boolean NOT NULL DEFAULT false,
 subscribed_at timestamptz NOT NULL DEFAULT now(),
 followup_count integer NOT NULL DEFAULT 0 CHECK(followup_count BETWEEN 0 AND 3),
 next_followup_at timestamptz,
 UNIQUE(account_id,area),
 CHECK(account_id<>bot_account_id)
);
CREATE INDEX IF NOT EXISTS creator_subscription_due_idx ON party_social.creator_subscriptions(next_followup_at) WHERE active AND followups AND next_followup_at IS NOT NULL;
ALTER TABLE party_social.creator_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.creator_subscriptions FROM PUBLIC;
COMMIT;
