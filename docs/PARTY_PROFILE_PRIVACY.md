# Mark IV — connected profiles

Profile audience defaults to private. All signed-in members / accepted friends / only me apply to the profile bio, avatar, cover and profile timeline endpoints. The member directory exposes name and handle for discovery. Existing public feed posts remain public; this is NOT per-post privacy. Profile blocking removes friendship or pending request, suppresses discovery in both directions in the new Friends interface, and prevents profile access. It does not yet block Messenger or hide public feed posts. Do not advertise sitewide blocking. Unblocking does not restore friendships. Old deployments may still show directory identities. No new storage provider or polling.

Apply db/008_party_profile_privacy.sql as the existing Party schema owner; no public grants. Keep preview read-only if it uses the production database. Apply the migration only after approval and CI.
