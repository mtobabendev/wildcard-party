-- Add Jenn's creator namespace; retain all existing rows, grants, RLS and permissions.
BEGIN;
ALTER TABLE IF EXISTS party_social.creator_subscriptions
  DROP CONSTRAINT IF EXISTS creator_subscriptions_area_check,
  ADD CONSTRAINT creator_subscriptions_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'));
ALTER TABLE IF EXISTS public.wildcard_afterhours_grants
  DROP CONSTRAINT IF EXISTS wildcard_afterhours_grants_area_check,
  ADD CONSTRAINT wildcard_afterhours_grants_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'));
ALTER TABLE IF EXISTS public.wildcard_afterhours_media
  DROP CONSTRAINT IF EXISTS wildcard_afterhours_media_area_check,
  ADD CONSTRAINT wildcard_afterhours_media_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'));
ALTER TABLE IF EXISTS public.wildcard_creator_content
  DROP CONSTRAINT IF EXISTS wildcard_creator_content_area_check,
  ADD CONSTRAINT wildcard_creator_content_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'));
ALTER TABLE IF EXISTS public.wildcard_live_rooms
  DROP CONSTRAINT IF EXISTS wildcard_live_rooms_area_check,
  ADD CONSTRAINT wildcard_live_rooms_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'));
ALTER TABLE IF EXISTS public.wildcard_stripagram_content
  DROP CONSTRAINT IF EXISTS wildcard_stripagram_content_area_check,
  ADD CONSTRAINT wildcard_stripagram_content_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'));
ALTER TABLE IF EXISTS public.wildcard_vip_members
  DROP CONSTRAINT IF EXISTS wildcard_vip_members_area_check,
  ADD CONSTRAINT wildcard_vip_members_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'));
ALTER TABLE IF EXISTS public.wildcard_vip_posts
  DROP CONSTRAINT IF EXISTS wildcard_vip_posts_area_check,
  ADD CONSTRAINT wildcard_vip_posts_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn'));
COMMIT;
