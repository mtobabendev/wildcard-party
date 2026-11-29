-- Apply as existing Party schema owner after approval.
BEGIN;
ALTER TABLE public.wildcard_comments ADD COLUMN parent_id uuid REFERENCES public.wildcard_comments(id) ON DELETE SET NULL;
CREATE INDEX wildcard_comments_parent_idx ON public.wildcard_comments(parent_id) WHERE parent_id IS NOT NULL;
CREATE FUNCTION party_social.guard_reply() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.parent_id IS NOT NULL AND (NEW.account_id IS NULL OR NOT EXISTS(
 SELECT 1 FROM public.wildcard_comments c JOIN public.wildcard_posts p ON p.id=c.post_id
 WHERE c.id=NEW.parent_id AND c.post_id=NEW.post_id AND c.parent_id IS NULL AND c.id<>NEW.id
 AND party_social.unblocked(NEW.account_id,c.account_id) AND party_social.unblocked(NEW.account_id,p.account_id)
 )) THEN RAISE EXCEPTION 'Reply unavailable' USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.guard_reply() FROM PUBLIC;
CREATE TRIGGER party_reply_guard BEFORE INSERT ON public.wildcard_comments FOR EACH ROW EXECUTE FUNCTION party_social.guard_reply();
CREATE OR REPLACE FUNCTION party_social.notify_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE rec uuid; root_author uuid;
BEGIN
 SELECT account_id INTO rec FROM public.wildcard_posts WHERE id=NEW.post_id;
 PERFORM party_social.record_notification(rec,NEW.account_id,'comment',NEW.id,NEW.post_id);
 IF NEW.parent_id IS NOT NULL THEN
  SELECT account_id INTO root_author FROM public.wildcard_comments WHERE id=NEW.parent_id;
  IF root_author IS DISTINCT FROM rec AND party_social.unblocked(root_author,rec) THEN
   PERFORM party_social.record_notification(root_author,NEW.account_id,'comment',NEW.id,NEW.post_id);
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.notify_comment() FROM PUBLIC;
CREATE TABLE party_social.profile_pins (
 account_id uuid PRIMARY KEY REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES public.wildcard_posts(id) ON DELETE CASCADE
);
ALTER TABLE party_social.profile_pins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.profile_pins FROM PUBLIC;
COMMIT;
