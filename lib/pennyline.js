import { randomUUID } from 'node:crypto'

export const PENNYLINE_ID = '6a19e963-50e6-4eed-a3d8-30a10f05bb01'
export const PENNYLINE_HANDLE = 'pennyline'
const DISPLAY = 'Penny Bella Morningstar ♠ (AI)'
const LOCKED = 'pennyline:non-login-service-identity:v1'

export function pennyLineEnabled(env = process.env) {
  return env.PENNYLINE_ENABLED === '1'
}

export function isPennyLine(id, handle) {
  return id === PENNYLINE_ID && handle === PENNYLINE_HANDLE
}

export function pennyLineReply(body) {
  const text = typeof body === 'string' ? body.trim().toLowerCase() : ''
  if (/\b(stop|unsubscribe)\b/.test(text)) return 'No unsolicited messages from me, Honey. I only reply when you write to this inbox. 🖤'
  if (/\b(owner|human|support|contact|email)\b/.test(text)) return 'Need a human? 💋 Use the Contact Penny option at https://www.wildcarddev.com to reach the WildCard DEV team. This automated inbox does not page the Owner.'
  if (/\b(labs|experiment|projects?)\b/.test(text)) return 'Curiosity looks good on you, Honey. 🧪 Explore WildCard Labs at https://labs.wildcarddev.com.'
  if (/\b(party|music|community)\b/.test(text)) return 'All work and no play? Not on my watch. 🎉 Explore the House Party at https://party.wildcarddev.com.'
  if (/\b(ai|website|wildcard|what|about)\b/.test(text)) return 'WildCard DEV builds unconventional web, app and AI experiences. ♠ Start at https://www.wildcarddev.com. Ask me about Labs, Party, or human support!'
  if (/^(hi|hey|hello|hiya|howdy)\b/.test(text)) return 'Hey, Honey! 💋 You found my personal WildCard Messenger inbox. I’m Penny, an automated assistant. Ask me about WildCard DEV, Labs, Party, or human support.'
  if (!text) return 'Attachment received, Honey! 🖤 I’m an automated text assistant and can’t inspect attachments. Send a text question or use the website’s Contact Penny option.'
  return 'Message received, Honey! ♠ I’m PennyLine Mark I, a scripted assistant. Ask me about WildCard DEV, Labs, Party, or human support. For anything else, use Contact Penny at https://www.wildcarddev.com.'
}

// Fixed ID and deliberately invalid password hash: no browser login or account takeover.
// ON CONFLICT never overwrites an existing identity.
export async function ensurePennyLineAccount(sql, query, env = process.env) {
  if (!pennyLineEnabled(env)) return
  const term = typeof query === 'string' ? query.trim().toLowerCase() : ''
  if (term.length < 2 || ![PENNYLINE_HANDLE, DISPLAY.toLowerCase()].some(s => s.includes(term))) return
  await sql`
    INSERT INTO wildcard_accounts (id, handle, display_name, bio, password_hash)
    VALUES (${PENNYLINE_ID}::uuid, ${PENNYLINE_HANDLE}, ${DISPLAY},
      ${'Automated WildCard DEV assistant. Scripted replies only.'}, ${LOCKED})
    ON CONFLICT DO NOTHING
  `
}

// Only persisted messages in a conversation with the locked bot can produce a reply.
// The original message UUID is the bot's idempotency key, so retries cannot duplicate replies.
export async function replyToPennyLine(sql, message, env = process.env) {
  if (!pennyLineEnabled(env) || !message?.id || !message.conversationId ||
      !message.senderAccountId || message.senderAccountId === PENNYLINE_ID) return
  await sql`
    INSERT INTO wildcard_messages (id, conversation_id, sender_account_id, client_message_id, body)
    SELECT ${randomUUID()}::uuid, c.id, bot.id, source.id, ${pennyLineReply(message.body)}
    FROM wildcard_messages source
    JOIN wildcard_conversations c ON c.id = source.conversation_id
    JOIN wildcard_accounts bot ON bot.id = ${PENNYLINE_ID}::uuid
      AND bot.handle = ${PENNYLINE_HANDLE} AND bot.password_hash = ${LOCKED}
    WHERE source.id = ${message.id}::uuid
      AND c.id = ${message.conversationId}::uuid
      AND source.sender_account_id = ${message.senderAccountId}::uuid
      AND source.sender_account_id <> bot.id
      AND ((c.account_a_id = bot.id AND c.account_b_id = source.sender_account_id)
        OR (c.account_b_id = bot.id AND c.account_a_id = source.sender_account_id))
      AND source.created_at >= now() - interval '5 minutes'
      AND (SELECT count(*) FROM wildcard_messages recent
        WHERE recent.conversation_id = c.id AND recent.sender_account_id = bot.id
          AND recent.created_at >= now() - interval '1 minute') < 8
    ON CONFLICT (sender_account_id, client_message_id) DO NOTHING
  `
}
