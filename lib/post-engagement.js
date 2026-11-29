import {databaseSql,partyDatabaseUrl} from './database-sql.js'
export const REACTIONS=['like','love','fire','haha','wicked','wow']
export const validPostId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
export function engagementDatabase(){return databaseSql(partyDatabaseUrl())}
export async function setEngagement(sql,actor,postId,action,value){
 if(!actor||!validPostId(postId))return false
 if(action==='reaction'&&(value===null||REACTIONS.includes(value))){
  const rows=await sql`
   INSERT INTO party_social.post_engagement(post_id,account_id,reaction)
   SELECT p.id,${actor}::uuid,${value} FROM public.wildcard_posts p WHERE p.id=${postId}::uuid AND party_social.unblocked(${actor}::uuid,p.account_id)
   ON CONFLICT(post_id,account_id) DO UPDATE SET reaction=EXCLUDED.reaction,updated_at=now() RETURNING post_id
  `
  return rows.length>0
 }
 if(action==='saved'&&typeof value==='boolean'){
  const rows=await sql`
   INSERT INTO party_social.post_engagement(post_id,account_id,saved)
   SELECT p.id,${actor}::uuid,${value} FROM public.wildcard_posts p WHERE p.id=${postId}::uuid AND party_social.unblocked(${actor}::uuid,p.account_id)
   ON CONFLICT(post_id,account_id) DO UPDATE SET saved=EXCLUDED.saved,updated_at=now() RETURNING post_id
  `
  return rows.length>0
 }
 return false
}
