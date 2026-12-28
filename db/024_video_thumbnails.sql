-- Store a small, non-public still with its original video, not as a separate vault item.
ALTER TABLE public.wildcard_afterhours_media
 ADD COLUMN IF NOT EXISTS thumbnail_webp bytea;
