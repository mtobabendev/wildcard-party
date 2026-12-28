import { randomUUID } from 'node:crypto'
import { MAX_MESSAGE_ATTACHMENTS } from './comms-attachment-bundle.js'
import { normalizeConversationPreferences, publicConversationPreferences } from './conversation-preferences.js'
import { normalizeRtcSignal } from './rtc-signaling.js'
import { databaseSql, partyDatabaseUrl } from './database-sql.js'
import { ensureIdentitySchema } from './auth-db.js'
import { ensurePennyLineAccount, isPennyLine, pennyLineEnabled, replyToPennyLine, PENNYLINE_ID } from './pennyline.js'

import {isCreatorBot,CREATOR_BOT_IDS,deliverDueCreatorMessages,replyToCreatorInbox} from './creator-subscriptions.js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
let schemaPromise

function database() {
  if (!partyDatabaseUrl()) {
    const error = new Error('DATABASE_URL is not configured.')
    error.code = 'DATABASE_NOT_CONFIGURED'
    throw error
  }
  return databaseSql(partyDatabaseUrl())
}

export function normalizeUuid(value) {
  if (typeof value !== 'string') return ''
  const uuid = value.trim().toLowerCase()
  return UUID_PATTERN.test(uuid) ? uuid : ''
}

function normalizePair(first, second) {
  const a = normalizeUuid(first)
  const b = normalizeUuid(second)
  if (!a || !b || a === b) return null
  return a < b ? [a, b] : [b, a]
}

function publicAccount(row, prefix = '') {
  if (!row) return null
  const id = row[`${prefix}id`]
  if (!id) return null
  return {
    id,
    handle: row[`${prefix}handle`],
    displayName: row[`${prefix}display_name`],
    ...(isCreatorBot(id, row[`${prefix}handle`]) ? {isAutomated:true,isCreatorAssistant:true} : {}),
    ...(isPennyLine(id, row[`${prefix}handle`]) ? { isAutomated: true } : {}),
  }
}

function publicAttachment(row, prefix = '') {
  const id = row?.[`${prefix}attachment_id`]
  if (!id) return null

  const contentType = row[`${prefix}attachment_content_type`]

  return {
    id,
    name: row[`${prefix}attachment_original_name`],
    contentType,
    size: Number(row[`${prefix}attachment_byte_size`]) || 0,
    isImage: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(contentType),
    isAudio: typeof contentType === 'string' && contentType.startsWith('audio/'),
    isVideo: typeof contentType === 'string' && contentType.startsWith('video/'),
  }
}

function publicAttachments(rows) {
  return Array.isArray(rows) ? rows.map(row => publicAttachment(row)).filter(Boolean) : []
}

function publicMessage(row) {
  if (!row?.id) return null
  const attachments = publicAttachments(row.attachments)
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderAccountId: row.sender_account_id,
    body: row.body,
    createdAt: row.created_at,
    attachment: attachments[0] || null, // Compatibility with existing clients.
    attachments,
  }
}

function publicReadState(row, prefix = '') {
  if (!row?.[`${prefix}message_id`]) return null
  return {
    messageId: row[`${prefix}message_id`],
    createdAt: row[`${prefix}created_at`],
    readAt: row[`${prefix}read_at`],
  }
}

function publicPresence(row, prefix = '') {
  if (isCreatorBot(row?.[`${prefix}id`], row?.[`${prefix}handle`])) return {isOnline:false,lastActiveAt:null,isAutomated:true,isCreatorAssistant:true}
  if (isPennyLine(row?.[`${prefix}id`], row?.[`${prefix}handle`])) {
    return { isOnline: pennyLineEnabled(), lastActiveAt: null, isAutomated: true }
  }
  return {
    isOnline: Boolean(row?.[`${prefix}is_online`]),
    lastActiveAt: row?.[`${prefix}last_active_at`] || null,
  }
}

export async function ensureCommsSchema() {
  await ensureIdentitySchema()

  if (!schemaPromise) {
    schemaPromise = (async () => {
      const sql = database()

      await sql`
        CREATE TABLE IF NOT EXISTS wildcard_conversations (
          id uuid PRIMARY KEY,
          account_a_id uuid NOT NULL
            REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
          account_b_id uuid NOT NULL
            REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
          created_at timestamptz NOT NULL DEFAULT now(),
          CHECK (account_a_id <> account_b_id),
          CHECK (account_a_id < account_b_id),
          UNIQUE (account_a_id, account_b_id)
        )
      `

      await sql`
        CREATE TABLE IF NOT EXISTS wildcard_messages (
          id uuid PRIMARY KEY,
          conversation_id uuid NOT NULL
            REFERENCES wildcard_conversations(id) ON DELETE CASCADE,
          sender_account_id uuid NOT NULL
            REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
          client_message_id uuid NOT NULL,
          body text NOT NULL
            CHECK (char_length(body) BETWEEN 1 AND 4000),
          created_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (sender_account_id, client_message_id)
        )
      `

      await sql`
        DO $comms$
        DECLARE
          old_constraint text;
        BEGIN
          FOR old_constraint IN
            SELECT conname
            FROM pg_constraint
            WHERE conrelid = 'wildcard_messages'::regclass
              AND contype = 'c'
              AND conname <> 'wildcard_messages_body_length_check'
              AND pg_get_constraintdef(oid) ILIKE '%char_length(body)%'
          LOOP
            EXECUTE format(
              'ALTER TABLE wildcard_messages DROP CONSTRAINT %I',
              old_constraint
            );
          END LOOP;

          IF NOT EXISTS (
            SELECT 1
            FROM pg_constraint
            WHERE conrelid = 'wildcard_messages'::regclass
              AND conname = 'wildcard_messages_body_length_check'
          ) THEN
            ALTER TABLE wildcard_messages
              ADD CONSTRAINT wildcard_messages_body_length_check
              CHECK (char_length(body) BETWEEN 0 AND 4000);
          END IF;
        END
        $comms$
      `

      await sql`
        CREATE TABLE IF NOT EXISTS wildcard_message_attachments (
          id uuid PRIMARY KEY,
          message_id uuid NOT NULL
            REFERENCES wildcard_messages(id) ON DELETE CASCADE,
          position smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 7),
          uploader_account_id uuid NOT NULL
            REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
          storage_key text NOT NULL UNIQUE,
          original_name varchar(180) NOT NULL,
          content_type varchar(160) NOT NULL,
          byte_size bigint NOT NULL
            CHECK (byte_size BETWEEN 1 AND 10485760),
          created_at timestamptz NOT NULL DEFAULT now(),
          UNIQUE (message_id, position)
        )
      `

      // Existing single attachments remain at position zero. Serialize the
      // upgrade in one transaction so concurrent cold starts cannot half-migrate.
      await sql`
        DO $comms_bundle$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_attribute
            WHERE attrelid = 'wildcard_message_attachments'::regclass
              AND attname = 'position' AND NOT attisdropped
          ) OR EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'wildcard_message_attachments'::regclass
              AND conname = 'wildcard_message_attachments_message_id_key'
          ) THEN
            LOCK TABLE wildcard_message_attachments IN ACCESS EXCLUSIVE MODE;
            ALTER TABLE wildcard_message_attachments
              ADD COLUMN IF NOT EXISTS position smallint NOT NULL DEFAULT 0
              CHECK (position BETWEEN 0 AND 7);
            CREATE UNIQUE INDEX IF NOT EXISTS wildcard_message_attachments_message_id_position_key
              ON wildcard_message_attachments(message_id, position);
            ALTER TABLE wildcard_message_attachments
              DROP CONSTRAINT IF EXISTS wildcard_message_attachments_message_id_key;
          END IF;
        END
        $comms_bundle$
      `

      await sql`
        CREATE TABLE IF NOT EXISTS wildcard_conversation_reads (
          conversation_id uuid NOT NULL
            REFERENCES wildcard_conversations(id) ON DELETE CASCADE,
          account_id uuid NOT NULL
            REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
          last_read_message_id uuid NOT NULL
            REFERENCES wildcard_messages(id) ON DELETE CASCADE,
          last_read_created_at timestamptz NOT NULL,
          read_at timestamptz NOT NULL DEFAULT now(),
          PRIMARY KEY (conversation_id, account_id)
        )
      `

      await sql`
        CREATE TABLE IF NOT EXISTS wildcard_conversation_preferences (
          conversation_id uuid NOT NULL REFERENCES wildcard_conversations(id) ON DELETE CASCADE,
          account_id uuid NOT NULL REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
          nickname varchar(80) NOT NULL DEFAULT '',
          favorite boolean NOT NULL DEFAULT false,
          archived boolean NOT NULL DEFAULT false,
          muted boolean NOT NULL DEFAULT false,
          restricted boolean NOT NULL DEFAULT false,
          PRIMARY KEY (conversation_id, account_id)
        )
      `

      await sql`
        CREATE TABLE IF NOT EXISTS wildcard_account_presence (
          account_id uuid PRIMARY KEY
            REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
          last_active_at timestamptz NOT NULL DEFAULT now()
        )
      `

      await sql`
        CREATE TABLE IF NOT EXISTS wildcard_calls (
          id uuid PRIMARY KEY,
          conversation_id uuid NOT NULL
            REFERENCES wildcard_conversations(id) ON DELETE CASCADE,
          caller_account_id uuid NOT NULL
            REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
          mode varchar(5) NOT NULL
            CHECK (mode IN ('audio', 'video')),
          status varchar(8) NOT NULL
            CHECK (status IN ('ringing', 'accepted', 'declined', 'ended')),
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )
      `

      await sql`
        ALTER TABLE wildcard_calls
        ADD COLUMN IF NOT EXISTS rtc_caller jsonb,
        ADD COLUMN IF NOT EXISTS rtc_callee jsonb,
        ADD COLUMN IF NOT EXISTS rtc_signal_expires_at timestamptz
      `

      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS wildcard_calls_one_live_per_conversation_idx
        ON wildcard_calls (conversation_id)
        WHERE status IN ('ringing', 'accepted')
      `

      await sql`
        CREATE INDEX IF NOT EXISTS wildcard_conversation_reads_account_idx
        ON wildcard_conversation_reads (account_id, conversation_id)
      `

      await sql`
        CREATE INDEX IF NOT EXISTS wildcard_messages_conversation_created_idx
        ON wildcard_messages (conversation_id, created_at, id)
      `

      await sql`
        CREATE INDEX IF NOT EXISTS wildcard_conversations_account_a_idx
        ON wildcard_conversations (account_a_id)
      `

      await sql`
        CREATE INDEX IF NOT EXISTS wildcard_conversations_account_b_idx
        ON wildcard_conversations (account_b_id)
      `
    })().catch((error) => {
      schemaPromise = null
      throw error
    })
  }

  return schemaPromise
}

export async function touchPresence(accountId) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  if (!currentId) return null

  const [row] = await sql`
    INSERT INTO wildcard_account_presence (
      account_id,
      last_active_at
    )
    VALUES (
      ${currentId}::uuid,
      now()
    )
    ON CONFLICT (account_id) DO UPDATE
    SET last_active_at = now()
    RETURNING last_active_at
  `

  return row?.last_active_at
    ? { lastActiveAt: row.last_active_at }
    : null
}

export async function searchAccounts(accountId, query) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  const term = typeof query === 'string' ? query.trim() : ''

  if (!currentId || term.length < 2 || term.length > 60) return []

  await ensurePennyLineAccount(sql, term)
  const rows = await sql`
    SELECT id, handle, display_name
    FROM wildcard_accounts
    WHERE id <> ${currentId}::uuid
      AND party_social.unblocked(${currentId}::uuid,id)
      AND (
        strpos(lower(handle), lower(${term})) > 0
        OR strpos(lower(display_name), lower(${term})) > 0
      )
    ORDER BY
      CASE
        WHEN lower(handle) = lower(${term}) THEN 0
        WHEN strpos(lower(handle), lower(${term})) = 1 THEN 1
        ELSE 2
      END,
      handle ASC
    LIMIT 20
  `

  return rows.map((row) => publicAccount(row))
}

export async function conversationParticipantExists(accountId, conversationId) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  const currentConversationId = normalizeUuid(conversationId)

  if (!currentId || !currentConversationId) return false

  const [row] = await sql`
    SELECT id
    FROM wildcard_conversations
    WHERE id = ${currentConversationId}::uuid
      AND party_social.unblocked(account_a_id,account_b_id)
      AND (
        account_a_id = ${currentId}::uuid
        OR account_b_id = ${currentId}::uuid
      )
    LIMIT 1
  `

  return Boolean(row?.id)
}

export async function getAttachmentForParticipant(accountId, attachmentId) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  const currentAttachmentId = normalizeUuid(attachmentId)

  if (!currentId || !currentAttachmentId) return null

  const [row] = await sql`
    SELECT
      attachment.id,
      attachment.storage_key,
      attachment.original_name,
      attachment.content_type,
      attachment.byte_size
    FROM wildcard_message_attachments attachment
    JOIN wildcard_messages message
      ON message.id = attachment.message_id
    JOIN wildcard_conversations conversation
      ON conversation.id = message.conversation_id
    WHERE attachment.id = ${currentAttachmentId}::uuid
      AND (
        conversation.account_a_id = ${currentId}::uuid
        OR conversation.account_b_id = ${currentId}::uuid
      )
    LIMIT 1
  `

  if (!row?.id) return null

  return {
    id: row.id,
    storageKey: row.storage_key,
    name: row.original_name,
    contentType: row.content_type,
    size: Number(row.byte_size) || 0,
  }
}

export async function listConversations(accountId) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  if (!currentId) return []
  try { await deliverDueCreatorMessages(sql,currentId) } catch(error) { console.error('Creator updates unavailable',error?.code||error?.name) }

  const rows = await sql`
    WITH user_conversations AS (
      SELECT
        c.id,
        c.account_a_id,
        c.account_b_id,
        c.created_at,
        CASE
          WHEN c.account_a_id = ${currentId}::uuid THEN c.account_b_id
          ELSE c.account_a_id
        END AS other_account_id
      FROM wildcard_conversations c
      WHERE (c.account_a_id = ${currentId}::uuid OR c.account_b_id = ${currentId}::uuid)
        AND party_social.unblocked(c.account_a_id,c.account_b_id)
    ),
    unread AS (
      SELECT
        m.conversation_id,
        count(*)::int AS unread_count
      FROM user_conversations c
      JOIN wildcard_messages m
        ON m.conversation_id = c.id
      LEFT JOIN wildcard_conversation_reads current_read
        ON current_read.conversation_id = c.id
       AND current_read.account_id = ${currentId}::uuid
      WHERE m.sender_account_id <> ${currentId}::uuid
        AND (
          current_read.last_read_message_id IS NULL
          OR (m.created_at, m.id) >
             (current_read.last_read_created_at, current_read.last_read_message_id)
        )
      GROUP BY m.conversation_id
    )
    SELECT
      c.id,
      c.created_at,
      other.id AS other_id,
      other.handle AS other_handle,
      other.display_name AS other_display_name,
      latest.id AS latest_id,
      latest.sender_account_id AS latest_sender_account_id,
      latest.body AS latest_body,
      latest.created_at AS latest_created_at,
      latest.attachments AS latest_attachments,
      COALESCE(unread.unread_count, 0)::int AS unread_count,
      preferences.nickname, preferences.favorite, preferences.archived, preferences.muted, preferences.restricted,
      presence.last_active_at AS other_last_active_at,
      (
        presence.last_active_at >= now() - interval '90 seconds'
      ) AS other_is_online
    FROM user_conversations c
    JOIN wildcard_accounts other
      ON other.id = c.other_account_id
    LEFT JOIN LATERAL (
      SELECT
        m.id,
        m.sender_account_id,
        m.body,
        m.created_at,
        (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'attachment_id', a.id,
            'attachment_original_name', a.original_name,
            'attachment_content_type', a.content_type,
            'attachment_byte_size', a.byte_size
          ) ORDER BY a.position), '[]'::jsonb)
          FROM wildcard_message_attachments a
          WHERE a.message_id = m.id
        ) AS attachments
      FROM wildcard_messages m
      WHERE m.conversation_id = c.id
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT 1
    ) latest ON true
    LEFT JOIN unread
      ON unread.conversation_id = c.id
    LEFT JOIN wildcard_conversation_preferences preferences
      ON preferences.conversation_id = c.id AND preferences.account_id = ${currentId}::uuid
    LEFT JOIN wildcard_account_presence presence
      ON presence.account_id = c.other_account_id
    ORDER BY
      COALESCE(latest.created_at, c.created_at) DESC,
      c.created_at DESC,
      c.id DESC
  `

  return rows.map((row) => ({
    id: row.id,
    otherAccount: publicAccount(row, 'other_'),
    latestMessage: row.latest_id
      ? {
          id: row.latest_id,
          senderAccountId: row.latest_sender_account_id,
          body: row.latest_body,
          createdAt: row.latest_created_at,
          attachment: publicAttachments(row.latest_attachments)[0] || null,
          attachments: publicAttachments(row.latest_attachments),
        }
      : null,
    unreadCount: Number(row.unread_count) || 0,
    preferences: publicConversationPreferences(row),
    otherPresence: publicPresence(row, 'other_'),
  }))
}

export async function setConversationPreferences(accountId, conversationId, value) {
  await ensureCommsSchema()
  const currentId=normalizeUuid(accountId), id=normalizeUuid(conversationId)
  const patch=normalizeConversationPreferences(value)
  if(!currentId||!id||!patch)return null
  const sql=database()
  const [row]=await sql`
    INSERT INTO wildcard_conversation_preferences(conversation_id,account_id,nickname,favorite,archived,muted,restricted)
    SELECT c.id,${currentId}::uuid,COALESCE(${patch.nickname??null}::text,''),COALESCE(${patch.favorite??null}::boolean,false),
      COALESCE(${patch.archived??null}::boolean,false),COALESCE(${patch.muted??null}::boolean,false),COALESCE(${patch.restricted??null}::boolean,false)
    FROM wildcard_conversations c WHERE c.id=${id}::uuid
      AND ${currentId}::uuid IN (c.account_a_id,c.account_b_id)
      AND party_social.unblocked(c.account_a_id,c.account_b_id)
    ON CONFLICT (conversation_id,account_id) DO UPDATE SET
      nickname=COALESCE(${patch.nickname??null}::text,wildcard_conversation_preferences.nickname),
      favorite=COALESCE(${patch.favorite??null}::boolean,wildcard_conversation_preferences.favorite),
      archived=COALESCE(${patch.archived??null}::boolean,wildcard_conversation_preferences.archived),
      muted=COALESCE(${patch.muted??null}::boolean,wildcard_conversation_preferences.muted),
      restricted=COALESCE(${patch.restricted??null}::boolean,wildcard_conversation_preferences.restricted)
    RETURNING nickname,favorite,archived,muted,restricted
  `
  return row?publicConversationPreferences(row):null
}

export async function openConversation(accountId, otherAccountId) {
  await ensureCommsSchema()
  const sql = database()
  const pair = normalizePair(accountId, otherAccountId)

  if (!pair) {
    const error = new Error('Conversation participants are invalid.')
    error.code = 'INVALID_CONVERSATION_PAIR'
    throw error
  }

  const [accountAId, accountBId] = pair
  const otherId = normalizeUuid(otherAccountId)

  const [candidate] = await sql`
    SELECT
      other.id AS other_id,
      other.handle AS other_handle,
      other.display_name AS other_display_name,
      c.id AS conversation_id,
      preferences.nickname, preferences.favorite, preferences.archived, preferences.muted, preferences.restricted,
      presence.last_active_at AS other_last_active_at,
      (
        presence.last_active_at >= now() - interval '90 seconds'
      ) AS other_is_online
    FROM wildcard_accounts other
    LEFT JOIN wildcard_conversations c
      ON c.account_a_id = ${accountAId}::uuid
     AND c.account_b_id = ${accountBId}::uuid
    LEFT JOIN wildcard_conversation_preferences preferences
      ON preferences.conversation_id = c.id AND preferences.account_id = ${normalizeUuid(accountId)}::uuid
    LEFT JOIN wildcard_account_presence presence
      ON presence.account_id = other.id
    WHERE other.id = ${otherId}::uuid
      AND party_social.unblocked(${accountAId}::uuid,${accountBId}::uuid)
    LIMIT 1
  `

  if (!candidate) {
    const error = new Error('Account not found.')
    error.code = 'ACCOUNT_NOT_FOUND'
    throw error
  }

  const otherAccount = publicAccount(candidate, 'other_')
  const otherPresence = publicPresence(candidate, 'other_')

  if (candidate.conversation_id) {
    return {
      id: candidate.conversation_id,
      preferences: publicConversationPreferences(candidate),
      otherAccount,
      latestMessage: null,
      unreadCount: 0,
      otherPresence,
    }
  }

  const conversationId = randomUUID()
  const [created] = await sql`
    INSERT INTO wildcard_conversations (
      id, account_a_id, account_b_id
    )
    VALUES (
      ${conversationId},
      ${accountAId}::uuid,
      ${accountBId}::uuid
    )
    ON CONFLICT (account_a_id, account_b_id) DO NOTHING
    RETURNING id
  `

  if (created?.id) {
    return {
      id: created.id,
      otherAccount,
      latestMessage: null,
      unreadCount: 0,
      otherPresence,
    }
  }

  const [existing] = await sql`
    SELECT id
    FROM wildcard_conversations
    WHERE account_a_id = ${accountAId}::uuid
      AND account_b_id = ${accountBId}::uuid
    LIMIT 1
  `

  if (!existing?.id) {
    throw new Error('Conversation creation did not resolve to a canonical row.')
  }

  return {
    id: existing.id,
    otherAccount,
    latestMessage: null,
    unreadCount: 0,
    otherPresence,
  }
}

export async function listMessages({
  accountId,
  conversationId,
  after = '',
  before = '',
}) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  const currentConversationId = normalizeUuid(conversationId)
  const afterId = after ? normalizeUuid(after) : ''
  const beforeId = before ? normalizeUuid(before) : ''

  if (!currentId || !currentConversationId) return null

  let rows

  if (afterId) {
    rows = await sql`
      WITH authorized AS (
        SELECT
          id,
          CASE
            WHEN account_a_id = ${currentId}::uuid THEN account_b_id
            ELSE account_a_id
          END AS other_account_id
        FROM wildcard_conversations
        WHERE id = ${currentConversationId}::uuid
          AND (
            account_a_id = ${currentId}::uuid
            OR account_b_id = ${currentId}::uuid
          )
      )
      SELECT
        authorized.id AS authorized_id,
        page.id,
        page.conversation_id,
        page.sender_account_id,
        page.body,
        page.created_at,
        (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'attachment_id', a.id,
            'attachment_original_name', a.original_name,
            'attachment_content_type', a.content_type,
            'attachment_byte_size', a.byte_size
          ) ORDER BY a.position), '[]'::jsonb)
          FROM wildcard_message_attachments a
          WHERE a.message_id = page.id
        ) AS attachments,
        other_read.last_read_message_id AS other_read_message_id,
        other_read.last_read_created_at AS other_read_created_at,
        other_read.read_at AS other_read_read_at
      FROM authorized
      LEFT JOIN LATERAL (
        SELECT
          m.id,
          m.conversation_id,
          m.sender_account_id,
          m.body,
          m.created_at
        FROM wildcard_messages m
        JOIN wildcard_messages cursor
          ON cursor.id = ${afterId}::uuid
         AND cursor.conversation_id = authorized.id
        WHERE m.conversation_id = authorized.id
          AND (m.created_at, m.id) > (cursor.created_at, cursor.id)
        ORDER BY m.created_at ASC, m.id ASC
        LIMIT 50
      ) page ON true
      LEFT JOIN wildcard_conversation_reads other_read
        ON other_read.conversation_id = authorized.id
       AND other_read.account_id = authorized.other_account_id
      ORDER BY page.created_at ASC NULLS FIRST, page.id ASC NULLS FIRST
    `
  } else if (beforeId) {
    rows = await sql`
      WITH authorized AS (
        SELECT
          id,
          CASE
            WHEN account_a_id = ${currentId}::uuid THEN account_b_id
            ELSE account_a_id
          END AS other_account_id
        FROM wildcard_conversations
        WHERE id = ${currentConversationId}::uuid
          AND (
            account_a_id = ${currentId}::uuid
            OR account_b_id = ${currentId}::uuid
          )
      )
      SELECT
        authorized.id AS authorized_id,
        page.id,
        page.conversation_id,
        page.sender_account_id,
        page.body,
        page.created_at,
        (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'attachment_id', a.id,
            'attachment_original_name', a.original_name,
            'attachment_content_type', a.content_type,
            'attachment_byte_size', a.byte_size
          ) ORDER BY a.position), '[]'::jsonb)
          FROM wildcard_message_attachments a
          WHERE a.message_id = page.id
        ) AS attachments,
        other_read.last_read_message_id AS other_read_message_id,
        other_read.last_read_created_at AS other_read_created_at,
        other_read.read_at AS other_read_read_at
      FROM authorized
      LEFT JOIN LATERAL (
        SELECT
          selected.id,
          selected.conversation_id,
          selected.sender_account_id,
          selected.body,
          selected.created_at
        FROM (
          SELECT
            m.id,
            m.conversation_id,
            m.sender_account_id,
            m.body,
            m.created_at
          FROM wildcard_messages m
          JOIN wildcard_messages cursor
            ON cursor.id = ${beforeId}::uuid
           AND cursor.conversation_id = authorized.id
          WHERE m.conversation_id = authorized.id
            AND (m.created_at, m.id) < (cursor.created_at, cursor.id)
          ORDER BY m.created_at DESC, m.id DESC
          LIMIT 50
        ) selected
        ORDER BY selected.created_at ASC, selected.id ASC
      ) page ON true
      LEFT JOIN wildcard_conversation_reads other_read
        ON other_read.conversation_id = authorized.id
       AND other_read.account_id = authorized.other_account_id
      ORDER BY page.created_at ASC NULLS FIRST, page.id ASC NULLS FIRST
    `
  } else {
    rows = await sql`
      WITH authorized AS (
        SELECT
          id,
          CASE
            WHEN account_a_id = ${currentId}::uuid THEN account_b_id
            ELSE account_a_id
          END AS other_account_id
        FROM wildcard_conversations
        WHERE id = ${currentConversationId}::uuid
          AND (
            account_a_id = ${currentId}::uuid
            OR account_b_id = ${currentId}::uuid
          )
      )
      SELECT
        authorized.id AS authorized_id,
        page.id,
        page.conversation_id,
        page.sender_account_id,
        page.body,
        page.created_at,
        (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'attachment_id', a.id,
            'attachment_original_name', a.original_name,
            'attachment_content_type', a.content_type,
            'attachment_byte_size', a.byte_size
          ) ORDER BY a.position), '[]'::jsonb)
          FROM wildcard_message_attachments a
          WHERE a.message_id = page.id
        ) AS attachments,
        other_read.last_read_message_id AS other_read_message_id,
        other_read.last_read_created_at AS other_read_created_at,
        other_read.read_at AS other_read_read_at
      FROM authorized
      LEFT JOIN LATERAL (
        SELECT
          selected.id,
          selected.conversation_id,
          selected.sender_account_id,
          selected.body,
          selected.created_at
        FROM (
          SELECT
            m.id,
            m.conversation_id,
            m.sender_account_id,
            m.body,
            m.created_at
          FROM wildcard_messages m
          WHERE m.conversation_id = authorized.id
          ORDER BY m.created_at DESC, m.id DESC
          LIMIT 50
        ) selected
        ORDER BY selected.created_at ASC, selected.id ASC
      ) page ON true
      LEFT JOIN wildcard_conversation_reads other_read
        ON other_read.conversation_id = authorized.id
       AND other_read.account_id = authorized.other_account_id
      ORDER BY page.created_at ASC NULLS FIRST, page.id ASC NULLS FIRST
    `
  }

  if (rows.length === 0) return null

  return {
    messages: rows.filter((row) => row.id).map(publicMessage),
    otherReadThrough: publicReadState(rows[0], 'other_read_'),
  }
}

export async function totalUnreadCount(accountId) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  if (!currentId) return 0
  try { await deliverDueCreatorMessages(sql,currentId) } catch(error) { console.error('Creator updates unavailable',error?.code||error?.name) }

  const [row] = await sql`
    SELECT count(*)::int AS unread_count
    FROM wildcard_messages m
    JOIN wildcard_conversations c
      ON c.id = m.conversation_id
    LEFT JOIN wildcard_conversation_reads current_read
      ON current_read.conversation_id = c.id
     AND current_read.account_id = ${currentId}::uuid
    WHERE (
        c.account_a_id = ${currentId}::uuid
        OR c.account_b_id = ${currentId}::uuid
      )
      AND party_social.unblocked(c.account_a_id,c.account_b_id)
      AND NOT EXISTS (SELECT 1 FROM wildcard_conversation_preferences preferences
        WHERE preferences.conversation_id=c.id AND preferences.account_id=${currentId}::uuid AND (preferences.muted OR preferences.archived OR preferences.restricted))
      AND m.sender_account_id <> ${currentId}::uuid
      AND (
        current_read.last_read_message_id IS NULL
        OR (m.created_at, m.id) >
           (current_read.last_read_created_at, current_read.last_read_message_id)
      )
  `

  return Number(row?.unread_count) || 0
}

export async function markConversationRead({
  accountId,
  conversationId,
  messageId,
}) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  const currentConversationId = normalizeUuid(conversationId)
  const currentMessageId = normalizeUuid(messageId)

  if (!currentId || !currentConversationId || !currentMessageId) return null

  const [row] = await sql`
    WITH target AS (
      SELECT
        m.id AS message_id,
        m.created_at
      FROM wildcard_conversations c
      JOIN wildcard_messages m
        ON m.id = ${currentMessageId}::uuid
       AND m.conversation_id = c.id
      WHERE c.id = ${currentConversationId}::uuid
        AND (
          c.account_a_id = ${currentId}::uuid
          OR c.account_b_id = ${currentId}::uuid
        )
      LIMIT 1
    ),
    upsert AS (
      INSERT INTO wildcard_conversation_reads (
        conversation_id,
        account_id,
        last_read_message_id,
        last_read_created_at,
        read_at
      )
      SELECT
        ${currentConversationId}::uuid,
        ${currentId}::uuid,
        target.message_id,
        target.created_at,
        now()
      FROM target
      ON CONFLICT (conversation_id, account_id) DO UPDATE
      SET
        last_read_message_id = EXCLUDED.last_read_message_id,
        last_read_created_at = EXCLUDED.last_read_created_at,
        read_at = now()
      WHERE
        (EXCLUDED.last_read_created_at, EXCLUDED.last_read_message_id) >
        (
          wildcard_conversation_reads.last_read_created_at,
          wildcard_conversation_reads.last_read_message_id
        )
      RETURNING
        last_read_message_id AS message_id,
        last_read_created_at AS created_at,
        read_at
    )
    SELECT message_id, created_at, read_at
    FROM upsert
    UNION ALL
    SELECT
      existing.last_read_message_id AS message_id,
      existing.last_read_created_at AS created_at,
      existing.read_at
    FROM target
    JOIN wildcard_conversation_reads existing
      ON existing.conversation_id = ${currentConversationId}::uuid
     AND existing.account_id = ${currentId}::uuid
    WHERE NOT EXISTS (SELECT 1 FROM upsert)
    LIMIT 1
  `

  return publicReadState(row)
}

// Preserve successful human sends even if the optional assistant reply fails.
export async function respondAsPennyLine(message) {
  try { await replyToCreatorInbox(database(),message) } catch(error) { console.error('Creator inbox unavailable',error?.code||error?.name) }
  if (!pennyLineEnabled()) return
  await replyToPennyLine(database(), message)
}

export async function createMessage({
  accountId,
  conversationId,
  clientMessageId,
  body,
  attachment = null,
  attachments = attachment ? [attachment] : [],
}) {
  await ensureCommsSchema()
  const sql = database()
  const senderId = normalizeUuid(accountId)
  const currentConversationId = normalizeUuid(conversationId)
  const currentClientMessageId = normalizeUuid(clientMessageId)
  if (!Array.isArray(attachments) || attachments.length > MAX_MESSAGE_ATTACHMENTS ||
      attachments.some(a => !a || typeof a.storageKey !== 'string' || !a.storageKey) ||
      new Set(attachments.map(a => a.storageKey)).size !== attachments.length) {
    throw Object.assign(new Error('Invalid attachment bundle.'), {code:'ATTACHMENT_KEY_INVALID'})
  }
  const attachmentKeys = attachments.map(a => a.storageKey)

  if (!senderId || !currentConversationId || !currentClientMessageId) {
    const error = new Error('Message identifiers are invalid.')
    error.code = 'INVALID_MESSAGE_IDENTIFIERS'
    throw error
  }

  if (!await conversationParticipantExists(senderId,currentConversationId)) {
    throw Object.assign(new Error('Conversation unavailable.'),{code:'CONVERSATION_NOT_FOUND'})
  }
  const loadExisting = async () => {
    const [existing] = await sql`
      SELECT
        message.id,
        message.conversation_id,
        message.sender_account_id,
        message.body,
        message.created_at,
        (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'attachment_id', a.id,
            'attachment_original_name', a.original_name,
            'attachment_content_type', a.content_type,
            'attachment_byte_size', a.byte_size,
            'attachment_storage_key', a.storage_key
          ) ORDER BY a.position), '[]'::jsonb)
          FROM wildcard_message_attachments a
          WHERE a.message_id = message.id
        ) AS attachments
      FROM wildcard_messages message
      WHERE message.sender_account_id = ${senderId}::uuid
        AND message.client_message_id = ${currentClientMessageId}::uuid
      LIMIT 1
    `

    return existing || null
  }

  const replayExisting = (existing) => {
    if (!existing) return null

    const existingAttachmentKeys = (existing.attachments || []).map(a => a.attachment_storage_key)
    if (
      existing.conversation_id !== currentConversationId ||
      existing.body !== body ||
      JSON.stringify(existingAttachmentKeys) !== JSON.stringify(attachmentKeys)
    ) {
      const error = new Error('That client message ID was already used for different content.')
      error.code = 'IDEMPOTENCY_CONFLICT'
      throw error
    }

    return {
      message: publicMessage(existing),
      replayed: true,
    }
  }

  const existing = await loadExisting()
  if (existing) return replayExisting(existing)

  const messageId = randomUUID()
  const attachmentRows = attachments.map((a, position) => ({
    id: randomUUID(), position, storage_key: a.storageKey,
    original_name: a.name, content_type: a.contentType, byte_size: a.size,
  }))

  let inserted
  try {
    ;[inserted] = await sql`
      WITH authorized AS (
        SELECT id
        FROM wildcard_conversations
        WHERE id = ${currentConversationId}::uuid
          AND party_social.unblocked(account_a_id,account_b_id)
          AND (
            account_a_id = ${senderId}::uuid
            OR account_b_id = ${senderId}::uuid
          )
      ),
      inserted_message AS (
        INSERT INTO wildcard_messages (
          id,
          conversation_id,
          sender_account_id,
          client_message_id,
          body
        )
        SELECT
          ${messageId},
          authorized.id,
          ${senderId}::uuid,
          ${currentClientMessageId}::uuid,
          ${body}
        FROM authorized
        ON CONFLICT (sender_account_id, client_message_id) DO NOTHING
        RETURNING
          id,
          conversation_id,
          sender_account_id,
          body,
          created_at
      ),
      inserted_attachment AS (
        INSERT INTO wildcard_message_attachments (
          id,
          message_id,
          uploader_account_id,
          storage_key,
          original_name,
          content_type,
          byte_size,
          position
        )
        SELECT
          entry.id,
          inserted_message.id,
          ${senderId}::uuid,
          entry.storage_key,
          entry.original_name,
          entry.content_type,
          entry.byte_size,
          entry.position
        FROM inserted_message
        CROSS JOIN jsonb_to_recordset(${JSON.stringify(attachmentRows)}::jsonb) AS entry(
          id uuid, position smallint, storage_key text, original_name text,
          content_type text, byte_size bigint
        )
        RETURNING id, message_id, original_name, content_type, byte_size, position
      )
      SELECT
        inserted_message.id,
        inserted_message.conversation_id,
        inserted_message.sender_account_id,
        inserted_message.body,
        inserted_message.created_at,
        (
          SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'attachment_id', a.id,
            'attachment_original_name', a.original_name,
            'attachment_content_type', a.content_type,
            'attachment_byte_size', a.byte_size
          ) ORDER BY a.position), '[]'::jsonb)
          FROM inserted_attachment a
          WHERE a.message_id = inserted_message.id
        ) AS attachments
      FROM inserted_message
    `
  } catch (error) {
    if (error?.code === '23505') {
      const conflict = new Error('That attachment or client message ID is already registered.')
      conflict.code = 'IDEMPOTENCY_CONFLICT'
      throw conflict
    }
    throw error
  }

  if (inserted) {
    return {
      message: publicMessage(inserted),
      replayed: false,
    }
  }

  const racedExisting = await loadExisting()
  if (racedExisting) return replayExisting(racedExisting)

  const error = new Error('Conversation not found.')
  error.code = 'CONVERSATION_NOT_FOUND'
  throw error
}

function publicCall(row) {
  if (!row?.id) return null
  return {
    id: row.id,
    conversationId: row.conversation_id,
    callerAccountId: row.caller_account_id,
    mode: row.mode,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

async function expireStaleRingingCalls(sql, conversationId) {
  await sql`
    UPDATE wildcard_calls
    SET status = 'ended', updated_at = now(), rtc_caller=NULL, rtc_callee=NULL, rtc_signal_expires_at=NULL
    WHERE conversation_id = ${conversationId}::uuid
      AND status = 'ringing'
      AND created_at < now() - interval '60 seconds'
  `
}

export async function currentConversationCall({ accountId, conversationId }) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  const currentConversationId = normalizeUuid(conversationId)

  if (!currentId || !currentConversationId) {
    const error = new Error('Call identifiers are invalid.')
    error.code = 'INVALID_CALL_IDENTIFIERS'
    throw error
  }

  const [authorized] = await sql`
    SELECT id
    FROM wildcard_conversations
    WHERE id = ${currentConversationId}::uuid
      AND (
        account_a_id = ${currentId}::uuid
        OR account_b_id = ${currentId}::uuid
      )
    LIMIT 1
  `

  if (!authorized?.id) {
    const error = new Error('Conversation not found.')
    error.code = 'CONVERSATION_NOT_FOUND'
    throw error
  }

  await expireStaleRingingCalls(sql, currentConversationId)
  await sql`
    UPDATE wildcard_calls SET rtc_caller=NULL, rtc_callee=NULL, rtc_signal_expires_at=NULL
    WHERE conversation_id=${currentConversationId}::uuid AND rtc_signal_expires_at < now()
  `

  const [row] = await sql`
    SELECT
      id,
      conversation_id,
      caller_account_id,
      mode,
      status,
      created_at,
      updated_at
    FROM wildcard_calls
    WHERE conversation_id = ${currentConversationId}::uuid
      AND status IN ('ringing', 'accepted')
    ORDER BY created_at DESC
    LIMIT 1
  `

  return publicCall(row)
}

export async function startConversationCall({ accountId, conversationId, mode }) {
  await ensureCommsSchema()
  const sql = database()
  const callerId = normalizeUuid(accountId)
  const currentConversationId = normalizeUuid(conversationId)
  const callMode = mode === 'audio' || mode === 'video' ? mode : ''

  if (!callerId || !currentConversationId || !callMode) {
    const error = new Error('Call identifiers or mode are invalid.')
    error.code = 'INVALID_CALL_IDENTIFIERS'
    throw error
  }

  await expireStaleRingingCalls(sql, currentConversationId)

  const callId = randomUUID()

  try {
    const [row] = await sql`
      INSERT INTO wildcard_calls (
        id,
        conversation_id,
        caller_account_id,
        mode,
        status
      )
      SELECT
        ${callId},
        conversation.id,
        ${callerId}::uuid,
        ${callMode},
        'ringing'
      FROM wildcard_conversations conversation
      WHERE conversation.id = ${currentConversationId}::uuid
        AND conversation.account_a_id <> ${PENNYLINE_ID}::uuid
        AND conversation.account_b_id <> ${PENNYLINE_ID}::uuid
        AND conversation.account_a_id NOT IN (SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(CREATOR_BOT_IDS)}::jsonb))
        AND conversation.account_b_id NOT IN (SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(CREATOR_BOT_IDS)}::jsonb))
        AND (
          conversation.account_a_id = ${callerId}::uuid
          OR conversation.account_b_id = ${callerId}::uuid
        )
      RETURNING
        id,
        conversation_id,
        caller_account_id,
        mode,
        status,
        created_at,
        updated_at
    `

    if (!row?.id) {
      const error = new Error('Conversation not found.')
      error.code = 'CONVERSATION_NOT_FOUND'
      throw error
    }

    return publicCall(row)
  } catch (error) {
    if (error?.code === '23505') {
      const conflict = new Error('That conversation already has an active call.')
      conflict.code = 'CALL_ALREADY_ACTIVE'
      throw conflict
    }
    throw error
  }
}

export async function updateConversationCall({ accountId, callId, action }) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  const currentCallId = normalizeUuid(callId)

  if (!currentId || !currentCallId || !['accept', 'decline', 'end'].includes(action)) {
    const error = new Error('Call action is invalid.')
    error.code = 'INVALID_CALL_ACTION'
    throw error
  }

  const [existing] = await sql`
    SELECT
      call.id,
      call.conversation_id,
      call.caller_account_id,
      call.mode,
      call.status,
      call.created_at,
      call.updated_at
    FROM wildcard_calls call
    JOIN wildcard_conversations conversation
      ON conversation.id = call.conversation_id
    WHERE call.id = ${currentCallId}::uuid
      AND (
        conversation.account_a_id = ${currentId}::uuid
        OR conversation.account_b_id = ${currentId}::uuid
      )
    LIMIT 1
  `

  if (!existing?.id) {
    const error = new Error('Call not found.')
    error.code = 'CALL_NOT_FOUND'
    throw error
  }

  if (
    existing.status === 'ringing' &&
    new Date(existing.created_at).getTime() < Date.now() - 60000
  ) {
    await sql`
      UPDATE wildcard_calls
      SET status = 'ended', updated_at = now(), rtc_caller=NULL, rtc_callee=NULL, rtc_signal_expires_at=NULL
      WHERE id = ${currentCallId}::uuid
        AND status = 'ringing'
    `
    const error = new Error('That call is no longer active.')
    error.code = 'CALL_NOT_ACTIVE'
    throw error
  }

  if (action === 'end') {
    if (!['ringing', 'accepted'].includes(existing.status)) {
      return publicCall(existing)
    }

    const [ended] = await sql`
      UPDATE wildcard_calls
      SET status = 'ended', updated_at = now(), rtc_caller=NULL, rtc_callee=NULL, rtc_signal_expires_at=NULL
      WHERE id = ${currentCallId}::uuid
        AND status IN ('ringing', 'accepted')
      RETURNING
        id,
        conversation_id,
        caller_account_id,
        mode,
        status,
        created_at,
        updated_at
    `

    return publicCall(ended || existing)
  }

  if (existing.caller_account_id === currentId) {
    const error = new Error('The caller cannot accept or decline their own call.')
    error.code = 'CALL_ACTION_FORBIDDEN'
    throw error
  }

  if (existing.status !== 'ringing') {
    const error = new Error('That call is no longer ringing.')
    error.code = 'CALL_NOT_ACTIVE'
    throw error
  }

  const nextStatus = action === 'accept' ? 'accepted' : 'declined'
  const [updated] = await sql`
    UPDATE wildcard_calls
    SET status = ${nextStatus}, updated_at = now()
    WHERE id = ${currentCallId}::uuid
      AND status = 'ringing'
    RETURNING
      id,
      conversation_id,
      caller_account_id,
      mode,
      status,
      created_at,
      updated_at
  `

  if (!updated?.id) {
    const error = new Error('Call state changed before this action completed.')
    error.code = 'CALL_NOT_ACTIVE'
    throw error
  }

  return publicCall(updated)
}

export async function acceptedCallForParticipant(accountId, callId) {
  await ensureCommsSchema()
  const sql = database()
  const currentId = normalizeUuid(accountId)
  const currentCallId = normalizeUuid(callId)
  if (!currentId || !currentCallId) return null

  const [row] = await sql`
    SELECT
      call.id,
      call.conversation_id,
      call.caller_account_id,
      call.mode,
      call.status,
      call.created_at,
      call.updated_at
    FROM wildcard_calls call
    JOIN wildcard_conversations conversation
      ON conversation.id = call.conversation_id
    WHERE call.id = ${currentCallId}::uuid
      AND call.status = 'accepted'
      AND (
        conversation.account_a_id = ${currentId}::uuid
        OR conversation.account_b_id = ${currentId}::uuid
      )
    LIMIT 1
  `

  return publicCall(row)
}


export async function readRtcSignal(accountId, callId) {
  await ensureCommsSchema()
  const sql = database()
  const [row] = await sql`
    SELECT CASE WHEN call.rtc_signal_expires_at < now() THEN NULL
      WHEN call.caller_account_id = ${accountId}::uuid
      THEN call.rtc_callee ELSE call.rtc_caller END AS signal
    FROM wildcard_calls call JOIN wildcard_conversations c ON c.id=call.conversation_id
    WHERE call.id=${callId}::uuid AND call.status='accepted'
      AND ${accountId}::uuid IN (c.account_a_id,c.account_b_id)
  `
  return row ? {signal:row.signal??null} : null
}

export async function writeRtcSignal(accountId, callId, value) {
  const call = await acceptedCallForParticipant(accountId, callId)
  if (!call) return 'missing'
  const role = call.callerAccountId===accountId?'caller':'callee'
  const signal=normalizeRtcSignal(value,role)
  if (!signal) return 'invalid'
  const json=JSON.stringify(signal)
  const sql=database()
  const [row]=await sql`
    UPDATE wildcard_calls call SET
      rtc_caller=CASE WHEN call.caller_account_id=${accountId}::uuid THEN ${json}::jsonb ELSE call.rtc_caller END,
      rtc_callee=CASE WHEN call.caller_account_id<>${accountId}::uuid THEN ${json}::jsonb ELSE call.rtc_callee END,
      rtc_signal_expires_at=now()+interval '5 minutes'
    FROM wildcard_conversations c
    WHERE call.id=${callId}::uuid AND call.status='accepted'
      AND c.id=call.conversation_id AND ${accountId}::uuid IN (c.account_a_id,c.account_b_id)
    RETURNING call.id
  `
  return row?'ok':'missing'
}
