-- Apply as existing Party schema owner after CI and approval.
BEGIN;
CREATE TABLE party_social.photos (
 id uuid PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE RESTRICT,
 global_slot integer NOT NULL UNIQUE CHECK(global_slot BETWEEN 1 AND 100),
 member_slot integer NOT NULL CHECK(member_slot BETWEEN 1 AND 10),
 album text NOT NULL CHECK(char_length(album) BETWEEN 1 AND 60),
 caption text NOT NULL DEFAULT '' CHECK(char_length(caption)<=500),
 audience text NOT NULL CHECK(audience IN ('private','friends','public')),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','ready','deleting')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(account_id,member_slot)
);
CREATE INDEX photos_feed_idx ON party_social.photos(created_at DESC,id DESC) WHERE state='ready';
ALTER TABLE party_social.photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.photos FROM PUBLIC;
COMMIT;
