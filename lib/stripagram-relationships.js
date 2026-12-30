import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {ensureCommsSchema,setConversationPreferences} from './comms-db.js'
import {CREATOR_BOTS} from './creator-inbox-model.js'
import {RELATIONSHIP_AREAS,inboxRelationshipKey,relationshipPatch,relationshipState} from './stripagram-relationships-model.js'

let schemaPromise
async function database(){
 await ensureCommsSchema()
 const sql=databaseSql(partyDatabaseUrl())
 if(!schemaPromise)schemaPromise=sql`
  CREATE TABLE IF NOT EXISTS wildcard_stripagram_relationships (
    account_id uuid NOT NULL REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
    area varchar(16) NOT NULL CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn')),
    following boolean NOT NULL DEFAULT false,
    favorite boolean NOT NULL DEFAULT false,
    close_friend boolean NOT NULL DEFAULT false,
    mute_posts boolean NOT NULL DEFAULT false,
    mute_reels boolean NOT NULL DEFAULT false,
    PRIMARY KEY(account_id,area),
    CHECK(following OR (NOT favorite AND NOT close_friend))
  )
 `.catch(error=>{schemaPromise=undefined;throw error})
 await schemaPromise
 return sql
}
async function inboxes(sql,accountId){
 // Never accept a conversation ID supplied by the browser. Match the real,
 // locked creator assistant and the current viewer's conversation.
 return sql`
  SELECT bots.area,c.id AS conversation_id,COALESCE(p.muted,false) AS muted,
    COALESCE(p.restricted,false) AS restricted
  FROM jsonb_each(${JSON.stringify(CREATOR_BOTS)}::jsonb) AS bots(area,bot)
  JOIN wildcard_accounts b ON b.id=(bots.bot->>'id')::uuid AND b.handle=bots.bot->>'handle'
    AND b.password_hash='wildcard:creator-updates:non-login:v1'
  JOIN wildcard_conversations c ON c.account_a_id=LEAST(b.id,${accountId}::uuid)
    AND c.account_b_id=GREATEST(b.id,${accountId}::uuid)
  LEFT JOIN wildcard_conversation_preferences p ON p.conversation_id=c.id AND p.account_id=${accountId}::uuid
  WHERE party_social.unblocked(c.account_a_id,c.account_b_id)
 `
}
export async function readStripagramRelationships(accountId){
 const sql=await database()
 const [rows,conversations]=await Promise.all([
  sql`SELECT area,following,favorite,close_friend,mute_posts,mute_reels FROM wildcard_stripagram_relationships WHERE account_id=${accountId}::uuid`,
  inboxes(sql,accountId)
 ])
 return Object.fromEntries(RELATIONSHIP_AREAS.map(area=>[area,relationshipState(rows.find(r=>r.area===area),conversations.find(r=>r.area===area))]))
}
export async function writeStripagramRelationship(accountId,patch){
 const change=relationshipPatch(patch);if(!change)return {error:400}
 const {area,key,value}=change,sql=await database()
 if(inboxRelationshipKey(key)){
  const inbox=(await inboxes(sql,accountId)).find(r=>r.area===area)
  if(!inbox)return {error:409}
  const saved=await setConversationPreferences(accountId,inbox.conversation_id,key==='restricted'?{restricted:value}:{muted:value})
  if(!saved)return {error:409}
 }else if(key==='favorite'||key==='closeFriend'){
  const rows=await sql`
   UPDATE wildcard_stripagram_relationships SET
    favorite=CASE WHEN ${key}='favorite' THEN ${value}::boolean ELSE favorite END,
    close_friend=CASE WHEN ${key}='closeFriend' THEN ${value}::boolean ELSE close_friend END
   WHERE account_id=${accountId}::uuid AND area=${area} AND following
   RETURNING area
  `
  if(!rows.length)return {error:409}
 }else{
  // Each patch only touches its own setting. Never overwrite a concurrent
  // update or change a creator subscription, access grant, or coin balance.
  await sql`
   INSERT INTO wildcard_stripagram_relationships(account_id,area,following,mute_posts,mute_reels)
   VALUES(${accountId}::uuid,${area},${key==='following'&&value},${key==='mutePosts'&&value},${key==='muteReels'&&value})
   ON CONFLICT(account_id,area) DO UPDATE SET
    following=CASE WHEN ${key}='following' THEN ${value}::boolean ELSE wildcard_stripagram_relationships.following END,
    favorite=CASE WHEN ${key}='following' AND NOT ${value}::boolean THEN false ELSE wildcard_stripagram_relationships.favorite END,
    close_friend=CASE WHEN ${key}='following' AND NOT ${value}::boolean THEN false ELSE wildcard_stripagram_relationships.close_friend END,
    mute_posts=CASE WHEN ${key}='mutePosts' THEN ${value}::boolean ELSE wildcard_stripagram_relationships.mute_posts END,
    mute_reels=CASE WHEN ${key}='muteReels' THEN ${value}::boolean ELSE wildcard_stripagram_relationships.mute_reels END
  `
 }
 const relationships=await readStripagramRelationships(accountId)
 return {relationship:relationships[area]}
}
