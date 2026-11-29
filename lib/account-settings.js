import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {validPostId} from './post-engagement.js'
import {PENNYLINE_ID} from './pennyline.js'
export const EXPORT_SECTIONS=['profile','posts','comments','restrictedPosts','photos','friendships','wardMemberships','wardPosts','wardComments','events','rsvps','invitations','reactionsAndSaves','wardReactions','sentMessages']
const validActor=id=>validPostId(id)&&id.toLowerCase()!==PENNYLINE_ID
export function settingsDatabase(){const url=partyDatabaseUrl();if(!url)throw Object.assign(Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'});return databaseSql(url)}
export async function listSessions(sql,actor,current){
 if(!validActor(actor)||!validPostId(current))return []
 const rows=await sql`SELECT id,created_at,expires_at,id=${current}::uuid AS current FROM public.wildcard_sessions WHERE account_id=${actor}::uuid AND expires_at>now() ORDER BY (id=${current}::uuid) DESC,created_at DESC,id LIMIT 100`
 return rows.map(r=>({id:r.id,createdAt:r.created_at,expiresAt:r.expires_at,current:r.current}))
}
export async function revokeSessions(sql,actor,current,target=null){
 if(!validActor(actor)||!validPostId(current)||(target!==null&&(!validPostId(target)||target.toLowerCase()===current.toLowerCase())))return false
 const rows=await sql`DELETE FROM public.wildcard_sessions s WHERE s.account_id=${actor}::uuid AND s.id<>${current}::uuid AND (${target}::uuid IS NULL OR s.id=${target}::uuid) AND EXISTS(SELECT 1 FROM public.wildcard_sessions live WHERE live.id=${current}::uuid AND live.account_id=s.account_id AND live.expires_at>now()) RETURNING id`
 return target===null||rows.length>0
}
export function validExport(section,offset){return EXPORT_SECTIONS.includes(section)&&Number.isSafeInteger(offset)&&offset>=0&&offset<=1000000}
export async function exportPage(sql,actor,section,offset=0){
 if(!validActor(actor)||!validExport(section,offset))return null
 const limit=101
 let rows
 switch(section){
 case 'profile':
  rows=await sql`SELECT a.id,a.handle,a.display_name,a.bio,a.created_at,a.updated_at,COALESCE(v.audience,'private') AS visibility,COALESCE(v.notify_friends,true) AS notify_friends,COALESCE(v.notify_reactions,true) AS notify_reactions,COALESCE(v.notify_comments,true) AS notify_comments,d.theme,d.tagline,d.pronouns,d.location,d.occupation,d.interests,d.website,d.featured_photo,p.post_id AS pinned_post FROM public.wildcard_accounts a LEFT JOIN party_social.profile_visibility v ON v.account_id=a.id LEFT JOIN party_social.profile_details d ON d.account_id=a.id LEFT JOIN party_social.profile_pins p ON p.account_id=a.id WHERE a.id=${actor}::uuid LIMIT ${limit} OFFSET ${offset}`;break
 case 'posts':
  rows=await sql`SELECT id,body,created_at,updated_at FROM public.wildcard_posts WHERE account_id=${actor}::uuid ORDER BY id LIMIT ${limit} OFFSET ${offset}`;break
 case 'comments':
  rows=await sql`SELECT id,post_id,parent_id,body,created_at,updated_at FROM public.wildcard_comments WHERE account_id=${actor}::uuid ORDER BY id LIMIT ${limit} OFFSET ${offset}`;break
 case 'restrictedPosts':
  rows=await sql`SELECT id,body,audience,created_at,updated_at FROM party_social.restricted_posts WHERE account_id=${actor}::uuid ORDER BY id LIMIT ${limit} OFFSET ${offset}`;break
 case 'photos':
  rows=await sql`SELECT id,album,caption,audience,state,created_at FROM party_social.photos WHERE account_id=${actor}::uuid ORDER BY id LIMIT ${limit} OFFSET ${offset}`;break
 case 'friendships':
  rows=await sql`SELECT CASE WHEN account_low=${actor}::uuid THEN account_high ELSE account_low END AS other_account_id,requested_by,status,CASE WHEN account_low=${actor}::uuid THEN blocked_low ELSE blocked_high END AS blocked_by_me FROM party_social.friendships WHERE account_low=${actor}::uuid OR account_high=${actor}::uuid ORDER BY account_low,account_high LIMIT ${limit} OFFSET ${offset}`;break
 case 'wardMemberships':
  rows=await sql`SELECT ward_id,role,joined_at FROM party_social.ward_members WHERE account_id=${actor}::uuid ORDER BY ward_id LIMIT ${limit} OFFSET ${offset}`;break
 case 'wardPosts':
  rows=await sql`SELECT id,ward_id,body,created_at FROM party_social.ward_posts WHERE account_id=${actor}::uuid ORDER BY id LIMIT ${limit} OFFSET ${offset}`;break
 case 'wardComments':
  rows=await sql`SELECT id,post_id,body,created_at FROM party_social.ward_comments WHERE account_id=${actor}::uuid ORDER BY id LIMIT ${limit} OFFSET ${offset}`;break
 case 'events':
  rows=await sql`SELECT id,ward_id,audience,title,description,location,starts_at,ends_at,cancelled,created_at,updated_at,revision FROM party_social.events WHERE account_id=${actor}::uuid ORDER BY id LIMIT ${limit} OFFSET ${offset}`;break
 case 'rsvps':
  rows=await sql`SELECT event_id,status FROM party_social.event_rsvps WHERE account_id=${actor}::uuid ORDER BY event_id LIMIT ${limit} OFFSET ${offset}`;break
 case 'invitations':
  rows=await sql`SELECT event_id,created_at FROM party_social.event_invites WHERE account_id=${actor}::uuid ORDER BY event_id LIMIT ${limit} OFFSET ${offset}`;break
 case 'reactionsAndSaves':
  rows=await sql`SELECT post_id,reaction,saved,updated_at FROM party_social.post_engagement WHERE account_id=${actor}::uuid ORDER BY post_id LIMIT ${limit} OFFSET ${offset}`;break
 case 'wardReactions':
  rows=await sql`SELECT post_id,reaction FROM party_social.ward_reactions WHERE account_id=${actor}::uuid ORDER BY post_id LIMIT ${limit} OFFSET ${offset}`;break
 case 'sentMessages':
  rows=await sql`SELECT m.id,m.conversation_id,m.body,m.created_at,a.id AS attachment_id,a.original_name,a.content_type,a.byte_size FROM public.wildcard_messages m LEFT JOIN public.wildcard_message_attachments a ON a.message_id=m.id AND a.uploader_account_id=${actor}::uuid WHERE m.sender_account_id=${actor}::uuid ORDER BY m.id LIMIT ${limit} OFFSET ${offset}`;break
 }
 return {format:'wildcard-party-export-v1',section,offset,exportedAt:new Date().toISOString(),nextOffset:rows.length>100?offset+100:null,records:rows.slice(0,100)}
}
