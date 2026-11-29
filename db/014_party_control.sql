-- Apply as Party schema owner only after approval.
BEGIN;
CREATE TABLE party_social.reports (
 id uuid PRIMARY KEY,
 reporter uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('post','restricted','ward','photo')),
 target uuid NOT NULL,
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 1 AND 300),
 excerpt text NOT NULL CHECK(char_length(excerpt)<=500),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(reporter,kind,target)
);
CREATE INDEX reports_queue_idx ON party_social.reports(status,created_at DESC);
CREATE TABLE party_social.posting_restrictions (
 account_id uuid PRIMARY KEY REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 restricted boolean NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE party_social.owner_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('resolve','dismiss','reopen','restrict','reinstate','claim_hq')),
 target uuid NOT NULL,
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 1 AND 300),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE party_social.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.posting_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.owner_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.reports,party_social.posting_restrictions,party_social.owner_audit FROM PUBLIC;
CREATE FUNCTION party_social.guard_publishing() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM party_social.posting_restrictions r WHERE r.account_id=NEW.account_id AND r.restricted) THEN
  RAISE EXCEPTION 'Party publishing is restricted' USING ERRCODE='P0001';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.guard_publishing() FROM PUBLIC;
CREATE TRIGGER party_publish_post BEFORE INSERT ON public.wildcard_posts FOR EACH ROW EXECUTE FUNCTION party_social.guard_publishing();
CREATE TRIGGER party_publish_comment BEFORE INSERT ON public.wildcard_comments FOR EACH ROW EXECUTE FUNCTION party_social.guard_publishing();
CREATE TRIGGER party_publish_restricted BEFORE INSERT ON party_social.restricted_posts FOR EACH ROW EXECUTE FUNCTION party_social.guard_publishing();
CREATE TRIGGER party_publish_ward BEFORE INSERT ON party_social.ward_posts FOR EACH ROW EXECUTE FUNCTION party_social.guard_publishing();
CREATE TRIGGER party_publish_photo BEFORE INSERT ON party_social.photos FOR EACH ROW EXECUTE FUNCTION party_social.guard_publishing();
COMMIT;
