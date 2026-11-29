-- Apply as existing Party schema owner after approval.
BEGIN;
CREATE TABLE party_social.restricted_posts (
 id uuid PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
 audience text NOT NULL CHECK (audience IN ('friends','private')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX restricted_posts_author_idx ON party_social.restricted_posts(account_id,created_at DESC,id DESC);
ALTER TABLE party_social.restricted_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.restricted_posts FROM PUBLIC;
CREATE FUNCTION party_social.reject_blocked_message()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.wildcard_conversations c WHERE c.id=NEW.conversation_id AND NOT party_social.unblocked(c.account_a_id,c.account_b_id)) THEN
  RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='P0001';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.reject_blocked_message() FROM PUBLIC;
CREATE TRIGGER party_blocked_message_guard BEFORE INSERT ON public.wildcard_messages
FOR EACH ROW EXECUTE FUNCTION party_social.reject_blocked_message();
CREATE FUNCTION party_social.reject_blocked_conversation()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT party_social.unblocked(NEW.account_a_id,NEW.account_b_id) THEN
  RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='P0001';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.reject_blocked_conversation() FROM PUBLIC;
CREATE TRIGGER party_blocked_conversation_guard BEFORE INSERT ON public.wildcard_conversations
FOR EACH ROW EXECUTE FUNCTION party_social.reject_blocked_conversation();
COMMIT;
