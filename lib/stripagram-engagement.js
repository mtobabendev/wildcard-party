import {ensureIdentitySchema} from './auth-db.js'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
let schema
async function ready(){
 await ensureIdentitySchema()
 const sql=databaseSql(partyDatabaseUrl())
 if(!schema)schema=(async()=>{
  await sql`CREATE TABLE IF NOT EXISTS wildcard_stripagram_reactions (
   area varchar(16) NOT NULL, post_id varchar(80) NOT NULL,
   account_id uuid NOT NULL REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
   reaction text NOT NULL CHECK(reaction IN ('😂','😮','😍','😢','👏','🔥','🍆','🤯')),
   PRIMARY KEY(area,post_id,account_id))`
  await sql`CREATE TABLE IF NOT EXISTS wildcard_stripagram_comments (
   id uuid PRIMARY KEY, area varchar(16) NOT NULL, post_id varchar(80) NOT NULL,
   account_id uuid NOT NULL REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
   body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 240), created_at timestamptz NOT NULL DEFAULT now())`
  await sql`CREATE INDEX IF NOT EXISTS wildcard_stripagram_comments_post_idx ON wildcard_stripagram_comments(area,post_id,created_at DESC,id DESC)`
  await sql`CREATE INDEX IF NOT EXISTS wildcard_stripagram_comments_author_idx ON wildcard_stripagram_comments(account_id,created_at DESC)`
 })().catch(error=>{schema=null;throw error})
 await schema;return sql
}
export async function readStripagramEngagement(actor,{area,id},moderator=false){
 const sql=await ready()
 const [comments,reactions]=await Promise.all([
  sql`SELECT c.id,c.body,c.created_at,a.handle,(c.account_id=${actor}::uuid OR ${moderator}::boolean) AS can_delete,
      c.account_id=${actor}::uuid AS mine,count(*) OVER() AS total
      FROM wildcard_stripagram_comments c JOIN wildcard_accounts a ON a.id=c.account_id
      WHERE c.area=${area} AND c.post_id=${id} ORDER BY c.created_at DESC,c.id DESC LIMIT 50`,
  sql`SELECT count(*)::int AS total,max(reaction) FILTER (WHERE account_id=${actor}::uuid) AS mine
      FROM wildcard_stripagram_reactions WHERE area=${area} AND post_id=${id}`
 ])
 return {comments:comments.reverse().map(c=>({id:c.id,body:c.body,handle:c.handle,createdAt:c.created_at,mine:c.mine,canDelete:c.can_delete})),commentCount:Number(comments[0]?.total||0),reactionCount:Number(reactions[0]?.total||0),reaction:reactions[0]?.mine||null}
}
export async function writeStripagramEngagement(actor,ref,action,moderator=false){
 const {area,id}=ref,sql=await ready()
 if(action.action==='reaction'){
  if(action.value===null)await sql`DELETE FROM wildcard_stripagram_reactions WHERE area=${area} AND post_id=${id} AND account_id=${actor}::uuid`
  else await sql`INSERT INTO wildcard_stripagram_reactions(area,post_id,account_id,reaction) VALUES(${area},${id},${actor}::uuid,${action.value}) ON CONFLICT(area,post_id,account_id) DO UPDATE SET reaction=EXCLUDED.reaction`
 }else if(action.action==='delete'){
  const removed=await sql`DELETE FROM wildcard_stripagram_comments WHERE id=${action.commentId}::uuid AND area=${area} AND post_id=${id} AND (account_id=${actor}::uuid OR ${moderator}::boolean) RETURNING id`
  if(!removed.length)return {error:404}
 }else{
  const inserted=await sql`INSERT INTO wildcard_stripagram_comments(id,area,post_id,account_id,body)
   SELECT ${action.clientId}::uuid,${area},${id},${actor}::uuid,${action.body}
   WHERE (SELECT count(*) FROM wildcard_stripagram_comments WHERE account_id=${actor}::uuid AND created_at>now()-interval '5 minutes')<20
   ON CONFLICT(id) DO NOTHING RETURNING id`
  if(!inserted.length){
   const [previous]=await sql`SELECT area,post_id,account_id::text,body FROM wildcard_stripagram_comments WHERE id=${action.clientId}::uuid`
   if(!previous)return {error:429}
   if(previous.area!==area||previous.post_id!==id||previous.account_id!==actor||previous.body!==action.body)return {error:409}
  }
 }
 return {engagement:await readStripagramEngagement(actor,ref,moderator)}
}
