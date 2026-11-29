import { databaseSql, partyDatabaseUrl } from './database-sql.js'
import { ensureIdentitySchema } from './auth-db.js'
import { validAccountId } from './afterhours-access.js'
import { isOwner } from './penny-owner.js'

// The explicit migration creates this protected table before release.
async function ready() {
  await ensureIdentitySchema()
  return databaseSql(partyDatabaseUrl())
}
export async function getCreatorAdminId() {
  const sql=await ready()
  const [row]=await sql`SELECT account_id::text AS id FROM wildcard_creator_admin WHERE slot=true`
  return row?.id || null
}
export async function canManageCreators(account, env=process.env, lookup=getCreatorAdminId) {
  if(isOwner(account,env)) return true
  const id=validAccountId(account?.id)
  return Boolean(id && id===validAccountId(await lookup()))
}
export async function assignCreatorAdmin(operator, targetId, env=process.env) {
  if(!isOwner(operator,env)) return false
  const target=validAccountId(targetId)
  if(!target || target===validAccountId(operator.id)) return false
  const sql=await ready()
  const rows=await sql`INSERT INTO wildcard_creator_admin(slot,account_id,assigned_by)
    SELECT true,id,${operator.id}::uuid FROM wildcard_accounts WHERE id=${target}::uuid
    ON CONFLICT(slot) DO UPDATE SET account_id=EXCLUDED.account_id,assigned_by=EXCLUDED.assigned_by,assigned_at=now()
    RETURNING account_id`
  return rows.length===1
}
export async function revokeCreatorAdmin(operator, env=process.env) {
  if(!isOwner(operator,env)) return false
  const sql=await ready()
  await sql`DELETE FROM wildcard_creator_admin WHERE slot=true`
  return true
}
