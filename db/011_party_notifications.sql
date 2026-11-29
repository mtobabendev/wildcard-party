-- Run as existing Party schema owner after CI and Owner approval.
BEGIN;
CREATE TABLE party_social.notifications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 recipient uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 actor uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('request','accepted','reaction','comment')),
 subject uuid NOT NULL,
 post_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 UNIQUE(recipient,actor,kind,subject),
 CHECK(recipient<>actor),
 CHECK((kind IN ('reaction','comment'))=(post_id IS NOT NULL))
);
CREATE INDEX notifications_recipient_idx ON party_social.notifications(recipient,created_at DESC,id DESC);
ALTER TABLE party_social.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.notifications FROM PUBLIC;
ALTER TABLE party_social.profile_visibility ADD COLUMN notify_friends boolean NOT NULL DEFAULT true;
ALTER TABLE party_social.profile_visibility ADD COLUMN notify_reactions boolean NOT NULL DEFAULT true;
ALTER TABLE party_social.profile_visibility ADD COLUMN notify_comments boolean NOT NULL DEFAULT true;
CREATE FUNCTION party_social.record_notification(rec uuid,who uuid,event_kind text,item uuid,post uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF rec IS NULL OR who IS NULL OR rec=who OR NOT party_social.unblocked(rec,who) THEN RETURN; END IF;
 IF NOT COALESCE((SELECT CASE WHEN event_kind IN ('request','accepted') THEN v.notify_friends WHEN event_kind='reaction' THEN v.notify_reactions ELSE v.notify_comments END FROM party_social.profile_visibility v WHERE v.account_id=rec),true) THEN RETURN; END IF;
 INSERT INTO party_social.notifications(recipient,actor,kind,subject,post_id)
 VALUES(rec,who,event_kind,item,post)
 ON CONFLICT(recipient,actor,kind,subject) DO UPDATE SET created_at=now(),read_at=NULL;
 -- Retain at most 100 recent events per member in normal sequential operation.
 DELETE FROM party_social.notifications n WHERE n.recipient=rec AND n.id IN
 (SELECT old.id FROM party_social.notifications old WHERE old.recipient=rec ORDER BY old.created_at DESC,old.id DESC OFFSET 100);
END;
$$;
REVOKE ALL ON FUNCTION party_social.record_notification(uuid,uuid,text,uuid,uuid) FROM PUBLIC;
CREATE FUNCTION party_social.notify_friend()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE other_id uuid;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.status=OLD.status AND NEW.requested_by=OLD.requested_by THEN RETURN NEW; END IF;
 END IF;
 other_id:=CASE WHEN NEW.requested_by=NEW.account_low THEN NEW.account_high ELSE NEW.account_low END;
 IF NEW.status='pending' THEN PERFORM party_social.record_notification(other_id,NEW.requested_by,'request',NEW.requested_by,NULL);
 ELSIF NEW.status='accepted' THEN PERFORM party_social.record_notification(NEW.requested_by,other_id,'accepted',other_id,NULL);
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.notify_friend() FROM PUBLIC;
CREATE TRIGGER party_notify_friend AFTER INSERT OR UPDATE ON party_social.friendships FOR EACH ROW EXECUTE FUNCTION party_social.notify_friend();
CREATE FUNCTION party_social.notify_reaction()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE rec uuid;
BEGIN
 IF NEW.reaction IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.reaction IS NOT DISTINCT FROM OLD.reaction THEN RETURN NEW; END IF;
 END IF;
 SELECT account_id INTO rec FROM public.wildcard_posts WHERE id=NEW.post_id;
 PERFORM party_social.record_notification(rec,NEW.account_id,'reaction',NEW.post_id,NEW.post_id);
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.notify_reaction() FROM PUBLIC;
CREATE TRIGGER party_notify_reaction AFTER INSERT OR UPDATE ON party_social.post_engagement FOR EACH ROW EXECUTE FUNCTION party_social.notify_reaction();
CREATE FUNCTION party_social.notify_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE rec uuid;
BEGIN
 SELECT account_id INTO rec FROM public.wildcard_posts WHERE id=NEW.post_id;
 PERFORM party_social.record_notification(rec,NEW.account_id,'comment',NEW.id,NEW.post_id);
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.notify_comment() FROM PUBLIC;
CREATE TRIGGER party_notify_comment AFTER INSERT ON public.wildcard_comments FOR EACH ROW EXECUTE FUNCTION party_social.notify_comment();
COMMIT;
