# Party Mark V-A

Persistent reactions (one per signed-in member/post), private bookmarks, direct public post links and signed-in block filtering on the current feed, comments, share lookup and engagement mutations. Public posts remain public to signed-out visitors. Legacy deployments may still expose public posts or accept interactions; do not represent this as sitewide blocking. Messenger and restricted post audiences are not part of this slice. Do not add nonpublic posts to the legacy wildcard_posts table until old public endpoints are isolated or restricted content has a separate protected storage path.

Saved list is limited to latest 50; no background polling. Apply db/009_party_post_engagement.sql as existing Party schema owner after approval. No new storage or billing.
