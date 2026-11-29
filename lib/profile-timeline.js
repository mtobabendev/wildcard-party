import { databaseSql,partyDatabaseUrl } from './database-sql.js'
export const TIMELINE_PAGE_SIZE=20
export function parseTimelineCursor(value){
 if(typeof value!=='string'||value.length>200||!/^[A-Za-z0-9_-]+$/.test(value))return null
 try{
  const [stamp,id,...extra]=Buffer.from(value,'base64url').toString('utf8').split('|')
  if(extra.length||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(stamp)||!Number.isFinite(Date.parse(stamp))||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))return null
  return {stamp,id}
 }catch{return null}
}
export function timelineDatabase(){
 const url=partyDatabaseUrl()
 if(!url)throw Object.assign(new Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'})
 return databaseSql(url)
}
export async function listMemberTimeline(sql,actor,cursor=null){
 // Cursor preserves full PostgreSQL timestamp precision; no offset drift on new posts.
 const rows=await sql`
  SELECT p.id,p.body,p.created_at,
   to_char(p.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_stamp,
   (SELECT count(*)::int FROM public.wildcard_comments c WHERE c.post_id=p.id) AS comment_count
  FROM public.wildcard_posts p
  WHERE p.account_id=${actor}::uuid AND (${cursor?.stamp||null}::timestamptz IS NULL OR (p.created_at,p.id)<(${cursor?.stamp||null}::timestamptz,${cursor?.id||null}::uuid))
  ORDER BY p.created_at DESC,p.id DESC LIMIT ${TIMELINE_PAGE_SIZE+1}
 `
 const page=rows.slice(0,TIMELINE_PAGE_SIZE),last=page.at(-1)
 return {posts:page.map(row=>({id:row.id,text:row.body,createdAt:row.created_at,comments:row.comment_count})),nextCursor:rows.length>TIMELINE_PAGE_SIZE?Buffer.from(last.cursor_stamp+'|'+last.id).toString('base64url'):null}
}
