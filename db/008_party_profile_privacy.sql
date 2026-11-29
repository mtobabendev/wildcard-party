-- Run as the existing Party schema owner.
BEGIN;
CREATE TABLE IF NOT EXISTS party_social.profile_visibility (
 account_id uuid PRIMARY KEY REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 audience text NOT NULL DEFAULT 'private' CHECK (audience IN ('public','friends','private'))
);
ALTER TABLE party_social.profile_visibility ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE party_social.profile_visibility FROM PUBLIC;
ALTER TABLE party_social.friendships ADD COLUMN IF NOT EXISTS blocked_low boolean NOT NULL DEFAULT false;
ALTER TABLE party_social.friendships ADD COLUMN IF NOT EXISTS blocked_high boolean NOT NULL DEFAULT false;
ALTER TABLE party_social.friendships DROP CONSTRAINT IF EXISTS friendships_status_check;
ALTER TABLE party_social.friendships ADD CONSTRAINT friendships_status_check CHECK (status IN ('pending','accepted','blocked'));
ALTER TABLE party_social.friendships ADD CONSTRAINT friendships_block_state_check CHECK (status='blocked' OR (NOT blocked_low AND NOT blocked_high));
COMMIT;
