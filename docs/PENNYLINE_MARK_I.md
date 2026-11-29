# PennyLine Mark I — scripted direct-message prototype

- Feature flag: `PENNYLINE_ENABLED=1` server-side only. Default off. Use an isolated test database for preview; a preview sharing production database must not be activated without Owner approval.
- Sign in with a normal member account, search **pennyline**, open the AI-labeled account and send **hello**. Verify one reply, then try Labs, Party and human support. Re-send the same client message ID in integration testing; no duplicate reply should result.
- No SMS, paid model API, cron, external calls, new database tables or member permission changes.
- Reserved bot identity has a deliberately non-login password marker. A conflicting existing handle is not overwritten. Existing member accounts and DMs stay unchanged.
- Presence indicates automated availability, not a human logged in. Calls to this identity are unavailable. Scripted contact guidance is not a human notification.
- Replies are limited to direct messages addressed to the fixed bot ID. Database uniqueness prevents duplicate replies. Soft per-conversation burst limit: eight replies per minute (concurrent requests can exceed it); bot failures do not fail human sends. No guaranteed retry queue.
- Disable by removing the environment flag and redeploying; the bot remains in existing conversation history, shown offline. Do not delete existing accounts/messages. Full DB/preview and actual member-to-bot acceptance tests remain required.
