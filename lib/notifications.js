import {databaseSql,partyDatabaseUrl} from './database-sql.js'
export function notificationDatabase(){
 const url=partyDatabaseUrl()
 if(!url)throw Object.assign(new Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'})
 return databaseSql(url)
}
export const validNoticeId=id=>typeof id==='string'&&/^[1-9][0-9]{0,18}$/.test(id)&&BigInt(id)<=9223372036854775807n
export const validPreferences=p=>p&&['friends','reactions','comments'].every(k=>typeof p[k]==='boolean')
export async function listNotifications(sql,actor){
 const rows=await sql`
 SELECT n.id::text,CASE WHEN n.kind='comment' AND EXISTS(SELECT 1 FROM public.wildcard_comments c JOIN public.wildcard_comments root ON root.id=c.parent_id WHERE c.id=n.subject AND root.account_id=n.recipient) THEN 'reply' ELSE n.kind END AS kind,n.post_id,n.created_at,n.read_at,a.display_name,
 COALESCE(v.notify_friends,true) AS friends,COALESCE(v.notify_reactions,true) AS reactions,COALESCE(v.notify_comments,true) AS comments
 FROM party_social.notifications n JOIN public.wildcard_accounts a ON a.id=n.actor
 LEFT JOIN party_social.profile_visibility v ON v.account_id=n.recipient
 WHERE n.recipient=${actor}::uuid AND party_social.unblocked(n.recipient,n.actor)
 AND CASE n.kind
 WHEN 'request' THEN COALESCE(v.notify_friends,true) AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(n.recipient,n.actor) AND f.account_high=GREATEST(n.recipient,n.actor) AND f.status='pending' AND f.requested_by=n.actor)
 WHEN 'accepted' THEN COALESCE(v.notify_friends,true) AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(n.recipient,n.actor) AND f.account_high=GREATEST(n.recipient,n.actor) AND f.status='accepted')
 WHEN 'reaction' THEN COALESCE(v.notify_reactions,true) AND EXISTS(SELECT 1 FROM party_social.post_engagement e JOIN public.wildcard_posts p ON p.id=e.post_id WHERE e.post_id=n.post_id AND e.account_id=n.actor AND e.reaction IS NOT NULL AND p.account_id=n.recipient)
 WHEN 'comment' THEN COALESCE(v.notify_comments,true) AND EXISTS(SELECT 1 FROM public.wildcard_comments c JOIN public.wildcard_posts p ON p.id=c.post_id WHERE c.id=n.subject AND c.post_id=n.post_id AND c.account_id=n.actor AND party_social.unblocked(n.recipient,p.account_id) AND (p.account_id=n.recipient OR EXISTS(SELECT 1 FROM public.wildcard_comments root WHERE root.id=c.parent_id AND root.account_id=n.recipient AND root.post_id=p.id)))
 ELSE false END
 ORDER BY n.created_at DESC,n.id DESC LIMIT 100
 `
 return rows.map(r=>({id:r.id,kind:r.kind,actorName:r.display_name,postId:r.post_id,createdAt:r.created_at,read:Boolean(r.read_at)}))
}
export async function notificationPreferences(sql,actor){
 const [r]=await sql`SELECT notify_friends AS friends,notify_reactions AS reactions,notify_comments AS comments FROM party_social.profile_visibility WHERE account_id=${actor}::uuid`
 return r||{friends:true,reactions:true,comments:true}
}
export async function savePreferences(sql,actor,p){
 if(!validPreferences(p))return false
 await sql`INSERT INTO party_social.profile_visibility(account_id,notify_friends,notify_reactions,notify_comments) VALUES(${actor}::uuid,${p.friends},${p.reactions},${p.comments}) ON CONFLICT(account_id) DO UPDATE SET notify_friends=EXCLUDED.notify_friends,notify_reactions=EXCLUDED.notify_reactions,notify_comments=EXCLUDED.notify_comments`
 return true
}
export async function markNotifications(sql,actor,id=null){
 if(id!==null&&!validNoticeId(id))return false
 const rows=await sql`UPDATE party_social.notifications SET read_at=COALESCE(read_at,now()) WHERE recipient=${actor}::uuid AND (${id}::bigint IS NULL OR id=${id}::bigint) RETURNING id`
 return id===null||rows.length>0
}
export async function notificationCount(sql,actor){return (await listNotifications(sql,actor)).filter(n=>!n.read).length}
