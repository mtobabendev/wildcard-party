-- Apply as existing Party schema owner after Owner approval.
BEGIN;
CREATE TABLE party_social.events (
 id uuid PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 ward_id uuid REFERENCES party_social.wards(id) ON DELETE CASCADE,
 audience text NOT NULL CHECK(audience IN ('public','friends','private','ward')),
 title text NOT NULL CHECK(char_length(title) BETWEEN 3 AND 100),
 description text NOT NULL DEFAULT '' CHECK(char_length(description)<=1000),
 location text NOT NULL DEFAULT '' CHECK(char_length(location)<=150),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 cancelled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
 CHECK((audience='ward')=(ward_id IS NOT NULL)),
 CHECK(ends_at>starts_at AND ends_at<=starts_at+interval '7 days')
);
CREATE INDEX events_start_idx ON party_social.events(starts_at,id);
CREATE INDEX events_creator_idx ON party_social.events(account_id,created_at);
CREATE TABLE party_social.event_rsvps (
 event_id uuid NOT NULL REFERENCES party_social.events(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 status text NOT NULL CHECK(status IN ('going','interested','declined')),
 PRIMARY KEY(event_id,account_id)
);
CREATE TABLE party_social.event_invites (
 event_id uuid NOT NULL REFERENCES party_social.events(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(event_id,account_id)
);
CREATE INDEX event_invites_member_idx ON party_social.event_invites(account_id,event_id);
ALTER TABLE party_social.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.event_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.event_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.events,party_social.event_rsvps,party_social.event_invites FROM PUBLIC;
CREATE FUNCTION party_social.event_visible(creator uuid,scope text,wid uuid,viewer uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT viewer IS NOT NULL AND party_social.unblocked(viewer,creator) AND CASE
 WHEN scope='ward' THEN party_social.ward_readable(wid,viewer) AND EXISTS(SELECT 1 FROM party_social.ward_members m WHERE m.ward_id=wid AND m.account_id=viewer AND m.role<>'pending')
 WHEN creator=viewer THEN true
 WHEN scope='public' THEN true
 WHEN scope='friends' THEN EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(creator,viewer) AND f.account_high=GREATEST(creator,viewer) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)
 ELSE false END
$$;
REVOKE ALL ON FUNCTION party_social.event_visible(uuid,text,uuid,uuid) FROM PUBLIC;
CREATE TRIGGER party_publish_event BEFORE INSERT ON party_social.events FOR EACH ROW EXECUTE FUNCTION party_social.guard_publishing();
COMMIT;
