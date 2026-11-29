-- Apply as existing Party schema owner after Owner approval.
BEGIN;
CREATE TABLE party_social.profile_details (
 account_id uuid PRIMARY KEY REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 theme text NOT NULL DEFAULT 'spade' CHECK(theme IN ('spade','flame','moon','circuit')),
 tagline text NOT NULL DEFAULT '' CHECK(char_length(tagline)<=120),
 pronouns text NOT NULL DEFAULT '' CHECK(char_length(pronouns)<=40),
 location text NOT NULL DEFAULT '' CHECK(char_length(location)<=80),
 occupation text NOT NULL DEFAULT '' CHECK(char_length(occupation)<=100),
 interests text NOT NULL DEFAULT '' CHECK(char_length(interests)<=300),
 website text NOT NULL DEFAULT '' CHECK(char_length(website)<=300 AND (website='' OR website LIKE 'https://%')),
 featured_photo uuid REFERENCES party_social.photos(id) ON DELETE SET NULL
);
ALTER TABLE party_social.profile_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.profile_details FROM PUBLIC;
COMMIT;
