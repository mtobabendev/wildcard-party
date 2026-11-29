import { databaseSql, partyDatabaseUrl } from './database-sql.js'
import { PENNYLINE_ID, PENNYLINE_HANDLE } from './pennyline.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function validFriendTarget(actor, target) {
  return typeof actor === 'string' && typeof target === 'string' && uuid.test(actor) && uuid.test(target) &&
    actor.toLowerCase() !== target.toLowerCase() && target.toLowerCase() !== PENNYLINE_ID && actor.toLowerCase() !== PENNYLINE_ID
}
export function friendState(row, actor) {
  if (!row?.status) return 'none'
  if (row.status === 'accepted') return 'friend'
  return row.requested_by === actor ? 'outgoing' : 'incoming'
}
function member(row, actor) {
  return { id: row.id, handle: row.handle, displayName: row.display_name, relationship: friendState(row, actor) }
}
export function friendDatabase() {
  const url = partyDatabaseUrl()
  if (!url) throw Object.assign(new Error('Database unavailable'), { code:'DATABASE_NOT_CONFIGURED' })
  return databaseSql(url)
}
// All queries take the actor from the authenticated session. No client-supplied actor ID.
export async function listFriends(sql, actor, search = '') {
  if (search) {
    const rows = await sql`
      SELECT a.id, a.handle, a.display_name, f.status, f.requested_by
      FROM public.wildcard_accounts a
      LEFT JOIN party_social.friendships f ON f.account_low=LEAST(a.id,${actor}::uuid) AND f.account_high=GREATEST(a.id,${actor}::uuid)
      WHERE a.id <> ${actor}::uuid AND a.id <> ${PENNYLINE_ID}::uuid AND a.handle <> ${PENNYLINE_HANDLE}
        AND (strpos(lower(a.handle),lower(${search}))>0 OR strpos(lower(a.display_name),lower(${search}))>0)
      ORDER BY a.handle LIMIT 25
    `
    return { members:rows.map(row=>member(row,actor)), truncated:rows.length===25 }
  }
  const rows = await sql`
    SELECT a.id,a.handle,a.display_name,f.status,f.requested_by
    FROM party_social.friendships f
    JOIN public.wildcard_accounts a ON a.id=CASE WHEN f.account_low=${actor}::uuid THEN f.account_high ELSE f.account_low END
    WHERE (f.account_low=${actor}::uuid OR f.account_high=${actor}::uuid)
      AND a.id <> ${PENNYLINE_ID}::uuid AND a.handle <> ${PENNYLINE_HANDLE}
    ORDER BY (f.status='pending') DESC, f.updated_at DESC, a.id LIMIT 101
  `
  return { members: rows.slice(0,100).map(row=>member(row,actor)), truncated:rows.length>100 }
}
export async function changeFriend(sql, actor, target, action) {
  if (!validFriendTarget(actor,target)) return false
  if (action==='request') {
    // Atomic pair uniqueness; opposite-direction requests do not silently accept.
    const rows=await sql`
      INSERT INTO party_social.friendships (account_low,account_high,requested_by)
      SELECT LEAST(${actor}::uuid,a.id), GREATEST(${actor}::uuid,a.id), ${actor}::uuid
      FROM public.wildcard_accounts a
      WHERE a.id=${target}::uuid AND a.handle<>${PENNYLINE_HANDLE}
        AND (SELECT count(*) FROM party_social.friendships WHERE requested_by=${actor}::uuid AND status='pending') < 50
      ON CONFLICT (account_low,account_high) DO NOTHING RETURNING account_low
    `
    return rows.length>0
  }
  if (action==='accept') {
    const rows=await sql`
      UPDATE party_social.friendships SET status='accepted',updated_at=now()
      WHERE account_low=LEAST(${actor}::uuid,${target}::uuid) AND account_high=GREATEST(${actor}::uuid,${target}::uuid)
        AND status='pending' AND requested_by=${target}::uuid RETURNING account_low
    `
    return rows.length>0
  }
  if (!['decline','cancel','remove'].includes(action)) return false
  const status=action==='remove'?'accepted':'pending'
  const requester=action==='decline'?target:actor
  const rows=await sql`
    DELETE FROM party_social.friendships
    WHERE account_low=LEAST(${actor}::uuid,${target}::uuid) AND account_high=GREATEST(${actor}::uuid,${target}::uuid)
      AND status=${status} AND (${action}='remove' OR requested_by=${requester}::uuid)
    RETURNING account_low
  `
  return rows.length>0
}
