-- Apply as existing Party schema owner after approval.
BEGIN;
CREATE TABLE party_social.ward_bans (
 ward_id uuid NOT NULL REFERENCES party_social.wards(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 imposed_by uuid NOT NULL,
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 1 AND 300),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(ward_id,account_id)
);
CREATE TABLE party_social.ward_reactions (
 post_id uuid NOT NULL REFERENCES party_social.ward_posts(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 reaction text NOT NULL CHECK(reaction IN ('like','love','fire','haha','wicked','wow')),
 PRIMARY KEY(post_id,account_id)
);
CREATE TABLE party_social.ward_comments (
 id uuid PRIMARY KEY,
 post_id uuid NOT NULL REFERENCES party_social.ward_posts(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ward_comments_post_idx ON party_social.ward_comments(post_id,created_at,id);
CREATE TABLE party_social.ward_pins (
 ward_id uuid PRIMARY KEY REFERENCES party_social.wards(id) ON DELETE CASCADE,
 post_id uuid NOT NULL REFERENCES party_social.ward_posts(id) ON DELETE CASCADE
);
CREATE TABLE party_social.ward_reports (
 id uuid PRIMARY KEY,
 post_id uuid NOT NULL REFERENCES party_social.ward_posts(id) ON DELETE CASCADE,
 reporter uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 1 AND 300),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
 reviewed_by uuid,
 reviewed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(post_id,reporter)
);
CREATE INDEX ward_reports_post_idx ON party_social.ward_reports(post_id,status,created_at DESC);
ALTER TABLE party_social.ward_bans ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.ward_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.ward_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.ward_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.ward_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.ward_bans,party_social.ward_reactions,party_social.ward_comments,party_social.ward_pins,party_social.ward_reports FROM PUBLIC;
CREATE FUNCTION party_social.ward_readable(wid uuid,actor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT actor IS NOT NULL AND EXISTS(SELECT 1 FROM party_social.wards w WHERE w.id=wid AND NOT EXISTS(SELECT 1 FROM party_social.ward_bans b WHERE b.ward_id=w.id AND b.account_id=actor) AND (w.visibility='public' OR EXISTS(SELECT 1 FROM party_social.ward_members m WHERE m.ward_id=w.id AND m.account_id=actor AND m.role<>'pending')))
$$;
CREATE FUNCTION party_social.ward_writable(wid uuid,actor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT party_social.ward_readable(wid,actor) AND EXISTS(SELECT 1 FROM party_social.wards w JOIN party_social.ward_members m ON m.ward_id=w.id WHERE w.id=wid AND w.owner_id IS NOT NULL AND m.account_id=actor AND m.role<>'pending')
$$;
CREATE FUNCTION party_social.ward_staff(wid uuid,actor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT party_social.ward_writable(wid,actor) AND EXISTS(SELECT 1 FROM party_social.ward_members m WHERE m.ward_id=wid AND m.account_id=actor AND m.role IN ('owner','admin','moderator'))
$$;
REVOKE ALL ON FUNCTION party_social.ward_readable(uuid,uuid),party_social.ward_writable(uuid,uuid),party_social.ward_staff(uuid,uuid) FROM PUBLIC;
CREATE FUNCTION party_social.guard_ward_ban() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM party_social.ward_bans b WHERE b.ward_id=NEW.ward_id AND b.account_id=NEW.account_id) THEN RAISE EXCEPTION 'Ward membership restricted' USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION party_social.guard_ward_ban() FROM PUBLIC;
CREATE TRIGGER party_ward_ban_join BEFORE INSERT OR UPDATE ON party_social.ward_members FOR EACH ROW EXECUTE FUNCTION party_social.guard_ward_ban();
CREATE TRIGGER party_ward_ban_post BEFORE INSERT ON party_social.ward_posts FOR EACH ROW EXECUTE FUNCTION party_social.guard_ward_ban();
COMMIT;
