import {randomUUID} from 'node:crypto'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {validPostId} from './post-engagement.js'
import {PENNYLINE_ID} from './pennyline.js'
import {HQ_ID} from './wards.js'
export const REPORT_KINDS=['post','restricted','ward','photo','conversation']
export const validReason=v=>typeof v==='string'&&v.trim().length>=1&&v.trim().length<=300
export function controlDatabase(){const url=partyDatabaseUrl();if(!url)throw Object.assign(new Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'});return databaseSql(url)}
export async function submitReport(sql,actor,kind,target,reason){
 if(!validPostId(actor)||!validPostId(target)||!REPORT_KINDS.includes(kind)||!validReason(reason))return false
 if(kind==='conversation'){
  // Only a participant can report a chat; no private message content is copied.
  const rows=await sql`
   INSERT INTO party_social.reports(id,reporter,kind,target,reason,excerpt)
   SELECT ${randomUUID()}::uuid,${actor}::uuid,'conversation',c.id,${reason.trim()},left('Member @'||other.handle,500)
   FROM public.wildcard_conversations c
   JOIN public.wildcard_accounts other ON other.id=CASE WHEN c.account_a_id=${actor}::uuid THEN c.account_b_id ELSE c.account_a_id END
   WHERE c.id=${target}::uuid AND ${actor}::uuid IN (c.account_a_id,c.account_b_id)
   AND (SELECT count(*) FROM party_social.reports WHERE reporter=${actor}::uuid AND created_at>now()-interval '24 hours')<20
   ON CONFLICT(reporter,kind,target) DO NOTHING RETURNING id
  `; return rows.length>0
 }
 const rows=await sql`
 WITH visible AS (
 SELECT p.id,p.body AS excerpt FROM public.wildcard_posts p WHERE ${kind}='post' AND p.id=${target}::uuid AND party_social.unblocked(${actor}::uuid,p.account_id)
 UNION ALL
 SELECT p.id,p.body FROM party_social.restricted_posts p WHERE ${kind}='restricted' AND p.id=${target}::uuid AND (p.account_id=${actor}::uuid OR (p.audience='friends' AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(${actor}::uuid,p.account_id) AND f.account_high=GREATEST(${actor}::uuid,p.account_id) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))
 UNION ALL
 SELECT p.id,p.body FROM party_social.ward_posts p JOIN party_social.wards w ON w.id=p.ward_id WHERE ${kind}='ward' AND p.id=${target}::uuid AND party_social.unblocked(${actor}::uuid,p.account_id) AND party_social.ward_readable(w.id,${actor}::uuid)
 UNION ALL
 SELECT p.id,p.caption FROM party_social.photos p WHERE ${kind}='photo' AND p.id=${target}::uuid AND p.state='ready' AND (p.account_id=${actor}::uuid OR (party_social.unblocked(${actor}::uuid,p.account_id) AND (p.audience='public' OR (p.audience='friends' AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(${actor}::uuid,p.account_id) AND f.account_high=GREATEST(${actor}::uuid,p.account_id) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))))
 )
 INSERT INTO party_social.reports(id,reporter,kind,target,reason,excerpt)
 SELECT ${randomUUID()}::uuid,${actor}::uuid,${kind},id,${reason.trim()},left(excerpt,500) FROM visible
 WHERE (SELECT count(*) FROM party_social.reports WHERE reporter=${actor}::uuid AND created_at>now()-interval '24 hours')<20
 ON CONFLICT(reporter,kind,target) DO NOTHING RETURNING id
 `;return rows.length>0
}
export async function dashboard(sql,q=''){
 const [metrics]=await sql`SELECT pg_database_size(current_database())::text AS database_bytes,(SELECT count(*)::int FROM public.wildcard_accounts) AS accounts,(SELECT count(*)::int FROM party_social.wards) AS wards,(SELECT count(*)::int FROM party_social.photos) AS photo_slots,(SELECT count(*)::int FROM party_social.photos WHERE state='pending') AS pending_photos,(SELECT count(*)::int FROM party_social.reports WHERE status='open') AS open_reports`
 const members=await sql`SELECT a.id,a.handle,a.display_name,COALESCE(r.restricted,false) AS restricted FROM public.wildcard_accounts a LEFT JOIN party_social.posting_restrictions r ON r.account_id=a.id WHERE a.id<>${PENNYLINE_ID}::uuid AND (strpos(lower(a.handle),lower(${q}))>0 OR strpos(lower(a.display_name),lower(${q}))>0) ORDER BY a.handle LIMIT 50`
 const wards=await sql`SELECT w.id,w.name,w.visibility,w.owner_id,a.handle AS owner_handle,(SELECT count(*)::int FROM party_social.ward_members m WHERE m.ward_id=w.id AND m.role<>'pending') AS members FROM party_social.wards w LEFT JOIN public.wildcard_accounts a ON a.id=w.owner_id ORDER BY (w.id=${HQ_ID}::uuid) DESC,w.created_at DESC LIMIT 50`
 const reports=await sql`SELECT r.id,r.kind,r.target,r.reason,r.excerpt,r.status,r.created_at,a.handle AS reporter FROM party_social.reports r JOIN public.wildcard_accounts a ON a.id=r.reporter ORDER BY (r.status='open') DESC,r.created_at DESC LIMIT 100`
 const audit=await sql`SELECT id::text,actor,action,target,reason,created_at FROM party_social.owner_audit ORDER BY id DESC LIMIT 100`
 return {metrics,members,wards,reports,audit}
}
export async function ownerAction(sql,actor,action,target,reason){
 if(!validPostId(actor)||!validPostId(target)||!validReason(reason))return false
 actor=actor.toLowerCase();target=target.toLowerCase()
 if(['resolve','dismiss','reopen'].includes(action)){
  const status=action==='resolve'?'resolved':action==='dismiss'?'dismissed':'open'
  const rows=await sql`WITH changed AS (UPDATE party_social.reports SET status=${status} WHERE id=${target}::uuid AND status<>${status} RETURNING id) INSERT INTO party_social.owner_audit(actor,action,target,reason) SELECT ${actor}::uuid,${action},id,${reason.trim()} FROM changed RETURNING id`;return rows.length>0
 }
 if(['restrict','reinstate'].includes(action)&&target!==actor&&target!==PENNYLINE_ID){
  const restricted=action==='restrict'
  const rows=await sql`WITH changed AS (
   INSERT INTO party_social.posting_restrictions(account_id,restricted)
   SELECT id,${restricted} FROM public.wildcard_accounts WHERE id=${target}::uuid
   ON CONFLICT(account_id) DO UPDATE SET restricted=EXCLUDED.restricted,updated_at=now() WHERE party_social.posting_restrictions.restricted IS DISTINCT FROM EXCLUDED.restricted RETURNING account_id
  ) INSERT INTO party_social.owner_audit(actor,action,target,reason) SELECT ${actor}::uuid,${action},account_id,${reason.trim()} FROM changed RETURNING id`;return rows.length>0
 }
 if(action==='claim_hq'&&target===HQ_ID){
  const rows=await sql`WITH claimed AS (UPDATE party_social.wards SET owner_id=${actor}::uuid WHERE id=${HQ_ID}::uuid AND owner_id IS NULL RETURNING id,owner_id),
   membership AS (INSERT INTO party_social.ward_members(ward_id,account_id,role) SELECT id,owner_id,'owner' FROM claimed ON CONFLICT(ward_id,account_id) DO UPDATE SET role='owner' RETURNING ward_id)
   INSERT INTO party_social.owner_audit(actor,action,target,reason) SELECT ${actor}::uuid,'claim_hq',ward_id,${reason.trim()} FROM membership RETURNING id`;return rows.length>0
 }
 return false
}
