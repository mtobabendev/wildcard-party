-- Additive area expansion only; no rows or grants are changed.
BEGIN;
ALTER TABLE IF EXISTS wildcard_afterhours_grants
  DROP CONSTRAINT IF EXISTS wildcard_afterhours_grants_area_check,
  ADD CONSTRAINT wildcard_afterhours_grants_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica'));
ALTER TABLE IF EXISTS wildcard_afterhours_media
  DROP CONSTRAINT IF EXISTS wildcard_afterhours_media_area_check,
  ADD CONSTRAINT wildcard_afterhours_media_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica'));
ALTER TABLE IF EXISTS wildcard_creator_content
  DROP CONSTRAINT IF EXISTS wildcard_creator_content_area_check,
  ADD CONSTRAINT wildcard_creator_content_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica'));
ALTER TABLE IF EXISTS wildcard_stripagram_content
  DROP CONSTRAINT IF EXISTS wildcard_stripagram_content_area_check,
  ADD CONSTRAINT wildcard_stripagram_content_area_check CHECK (area IN ('penny','kandy','ashley','lucy','erica'));
COMMIT;
