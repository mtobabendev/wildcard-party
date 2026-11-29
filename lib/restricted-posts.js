import {randomUUID} from 'node:crypto'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {validPostId} from './post-engagement.js'
export const restrictedAudience=v=>v==='friends'||v==='private'
export const restrictedBody=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=2000
export function restrictedDatabase(){
 const url=partyDatabaseUrl()
 if(!url)throw Object.assign(new Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'})
 return databaseSql(url)
}
export async function listRestricted(sql,actor,{id=null}={}){
 if(!validPostId(actor)||(id!==null&&!validPostId(id)))return []
 const rows=await sql`
 SELECT p.id,p.account_id,p.body,p.audience,p.created_at,p.updated_at,a.display_name,a.handle
 FROM party_social.restricted_posts p JOIN public.wildcard_accounts a ON a.id=p.account_id
 WHERE (${id}::uuid IS NULL OR p.id=${id}::uuid)
 AND (p.account_id=${actor}::uuid OR (p.audience='friends' AND EXISTS(
 SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(${actor}::uuid,p.account_id)
 AND f.account_high=GREATEST(${actor}::uuid,p.account_id) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))
 ORDER BY p.created_at DESC,p.id DESC LIMIT 50
 `
 return rows.map(r=>({id:r.id,author:r.display_name,handle:r.handle,body:r.body,audience:r.audience,createdAt:r.created_at,updatedAt:r.updated_at,owned:r.account_id===actor}))
}
export async function createRestricted(sql,actor,body,audience){
 if(!validPostId(actor)||!restrictedBody(body)||!restrictedAudience(audience))return null
 const id=randomUUID()
 await sql`INSERT INTO party_social.restricted_posts(id,account_id,body,audience) VALUES(${id}::uuid,${actor}::uuid,${body.trim()},${audience})`
 return id
}
export async function editRestricted(sql,actor,id,body,audience){
 if(!validPostId(actor)||!validPostId(id)||!restrictedBody(body)||!restrictedAudience(audience))return false
 const rows=await sql`UPDATE party_social.restricted_posts SET body=${body.trim()},audience=${audience},updated_at=now() WHERE id=${id}::uuid AND account_id=${actor}::uuid RETURNING id`
 return rows.length>0
}
export async function deleteRestricted(sql,actor,id){
 if(!validPostId(actor)||!validPostId(id))return false
 const rows=await sql`DELETE FROM party_social.restricted_posts WHERE id=${id}::uuid AND account_id=${actor}::uuid RETURNING id`
 return rows.length>0
}
