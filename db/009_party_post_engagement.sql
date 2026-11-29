-- Apply as the existing Party schema owner after approval.
BEGIN;
CREATE TABLE IF NOT EXISTS party_social.post_engagement (
 post_id uuid NOT NULL REFERENCES public.wildcard_posts(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 reaction text CHECK (reaction IN ('like','love','fire','haha','wicked','wow')),
 saved boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(post_id,account_id)
);
CREATE INDEX IF NOT EXISTS engagement_saved_idx ON party_social.post_engagement(account_id,updated_at DESC) WHERE saved;
ALTER TABLE party_social.post_engagement ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.post_engagement FROM PUBLIC;
CREATE OR REPLACE FUNCTION party_social.unblocked(viewer uuid,author uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT NOT EXISTS(SELECT 1 FROM party_social.friendships f
 WHERE f.account_low=LEAST(viewer,author) AND f.account_high=GREATEST(viewer,author)
 AND viewer IS NOT NULL AND author IS NOT NULL AND (f.blocked_low OR f.blocked_high))
$$;
REVOKE ALL ON FUNCTION party_social.unblocked(uuid,uuid) FROM PUBLIC;
COMMIT;
