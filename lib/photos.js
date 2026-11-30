import {randomUUID} from 'node:crypto'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {validPostId} from './post-engagement.js'
import {validPhoto,PHOTO} from '../src/profiles/photo-policy.js'
import {PENNYLINE_ID} from './pennyline.js'
export function photoDatabase(){const url=partyDatabaseUrl();if(!url)throw Object.assign(new Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'});return databaseSql(url)}
export async function reservePhoto(sql,actor,v){
 if(!validPostId(actor)||actor===PENNYLINE_ID||!validPhoto(v))return null
 const id=randomUUID()
 const rows=await sql`
 INSERT INTO party_social.photos(id,account_id,global_slot,member_slot,album,caption,audience)
 SELECT ${id}::uuid,${actor}::uuid,g.slot,m.slot,${v.album.trim()},${v.caption.trim()},${v.audience}
 FROM (SELECT s.slot FROM generate_series(1,${PHOTO.globalSlots}::int) s(slot) WHERE NOT EXISTS(SELECT 1 FROM party_social.photos p WHERE p.global_slot=s.slot) ORDER BY s.slot LIMIT 1) g
 CROSS JOIN (SELECT s.slot FROM generate_series(1,${PHOTO.memberSlots}::int) s(slot) WHERE NOT EXISTS(SELECT 1 FROM party_social.photos p WHERE p.account_id=${actor}::uuid AND p.member_slot=s.slot) ORDER BY s.slot LIMIT 1) m
 ON CONFLICT DO NOTHING RETURNING id
 `
 return rows[0]?.id||null
}
export async function finishPhoto(sql,actor,id){
 const rows=await sql`UPDATE party_social.photos SET state='ready' WHERE id=${id}::uuid AND account_id=${actor}::uuid AND state='pending' RETURNING id`
 return rows.length>0
}
export async function visiblePhotos(sql,actor,{id=null,member=null,mine=false}={}){
 if(!validPostId(actor)||(id!==null&&!validPostId(id))||(member!==null&&!validPostId(member)))return []
 const rows=await sql`
 SELECT p.id,p.account_id,p.album,p.caption,p.audience,p.created_at,a.display_name
 FROM party_social.photos p JOIN public.wildcard_accounts a ON a.id=p.account_id
 WHERE p.state='ready' AND (${id}::uuid IS NULL OR p.id=${id}::uuid) AND (${member}::uuid IS NULL OR p.account_id=${member}::uuid) AND (NOT ${mine}::boolean OR p.account_id=${actor}::uuid)
 AND (p.account_id=${actor}::uuid OR (party_social.unblocked(${actor}::uuid,p.account_id) AND (p.audience='public' OR (p.audience='friends' AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(${actor}::uuid,p.account_id) AND f.account_high=GREATEST(${actor}::uuid,p.account_id) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))))
 ORDER BY p.created_at DESC,p.id DESC LIMIT 50
 `
 return rows.map(r=>({id:r.id,accountId:r.account_id,album:r.album,caption:r.caption,audience:r.audience,author:r.display_name,createdAt:r.created_at,owned:r.account_id===actor}))
}
export async function photoQuota(sql,actor){
 const [r]=await sql`SELECT count(*)::int AS used,count(*) FILTER(WHERE state='pending')::int AS pending,count(*) FILTER(WHERE state='deleting')::int AS deleting FROM party_social.photos WHERE account_id=${actor}::uuid`
 return {...r,max:PHOTO.memberSlots}
}
export async function editPhoto(sql,actor,id,v){
 if(!validPostId(id)||!validPhoto(v))return false
 const rows=await sql`UPDATE party_social.photos SET album=${v.album.trim()},caption=${v.caption.trim()},audience=${v.audience} WHERE id=${id}::uuid AND account_id=${actor}::uuid AND state='ready' RETURNING id`
 return rows.length>0
}
export async function beginDelete(sql,actor,id){
 if(!validPostId(id))return false
 const rows=await sql`UPDATE party_social.photos SET state='deleting' WHERE id=${id}::uuid AND account_id=${actor}::uuid AND state IN ('ready','deleting') RETURNING id`
 return rows.length>0
}
export async function deletingPhotos(sql,actor){
 const rows=await sql`SELECT id,album FROM party_social.photos WHERE account_id=${actor}::uuid AND state='deleting' ORDER BY created_at DESC`
 return rows
}
export async function finishDelete(sql,actor,id){await sql`DELETE FROM party_social.photos WHERE id=${id}::uuid AND account_id=${actor}::uuid AND state='deleting'`}
