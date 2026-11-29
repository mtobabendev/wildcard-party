-- Apply as existing Party schema owner after approval.
BEGIN;
CREATE TABLE party_social.wards (
 id uuid PRIMARY KEY,
 owner_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE SET NULL,
 name text NOT NULL CHECK(char_length(name) BETWEEN 3 AND 80),
 description text NOT NULL DEFAULT '' CHECK(char_length(description)<=500),
 visibility text NOT NULL CHECK(visibility IN ('public','private')),
 theme text NOT NULL DEFAULT 'spade' CHECK(theme IN ('spade','flame','moon','circuit')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX wards_name_unique ON party_social.wards(lower(name));
CREATE TABLE party_social.ward_members (
 ward_id uuid NOT NULL REFERENCES party_social.wards(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('pending','member','moderator','admin','owner')),
 joined_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(ward_id,account_id)
);
CREATE INDEX ward_members_account_idx ON party_social.ward_members(account_id,ward_id);
CREATE TABLE party_social.ward_posts (
 id uuid PRIMARY KEY,
 ward_id uuid NOT NULL REFERENCES party_social.wards(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ward_posts_feed_idx ON party_social.ward_posts(ward_id,created_at DESC,id DESC);
ALTER TABLE party_social.wards ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.ward_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE party_social.ward_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.wards,party_social.ward_members,party_social.ward_posts FROM PUBLIC;
-- Reserved founding Ward. Owner assignment is an explicit later operation.
INSERT INTO party_social.wards(id,name,description,visibility,theme)
VALUES('66600000-0000-4000-8000-000000000001','WildCard DEV Headquarters','The founding community of WildCard Party. Controlled chaos, uncontrolled compassion.','public','spade');
COMMIT;
