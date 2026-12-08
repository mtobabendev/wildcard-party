# R2 private media recovery (read-only)
The Party API remains the sole issuer of short-lived media tickets after its existing session and area-grant checks. A separate Workers Free worker streams restored objects directly from the private R2 bucket, including byte-range playback. No public bucket, S3 access keys, database migration or always-on Pi is required.

Deployment gate: set the same randomly generated 256-bit hex signing secret in the Worker and the Party server's `PARTY_R2_MEDIA_SECRET`. Set `PARTY_R2_MEDIA_URL` to the exact worker HTTPS origin. Never commit, print, or send the secret to browsers. Both variables must be absent to retain the original provider. Existing signed URLs use 120s image / 900s video/audio expiry; bearer URLs remain valid until expiry.

This is read recovery, not a complete storage-provider migration. The existing upload path remains on its prior provider. During the read cutover, v2 writes fail closed instead of creating media only in the displaced Supabase bucket. Owner uploads need a separate R2 write implementation. Missing restored objects return 404, not a public fallback. Other storage consumers and legacy prefixes are unchanged.

Deploy the worker only after review; verify unauthorized requests, signed full and range playback, and missing-object behavior. Then configure the Party environment and release the exact reviewed commit via Owner Gate. Rollback: remove both Party R2 variables and redeploy the previous approved production configuration; retain R2 objects.
