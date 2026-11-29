import {randomUUID} from 'node:crypto'
import {validPostId,REACTIONS} from './post-engagement.js'
import {PENNYLINE_ID} from './pennyline.js'
const reasonOk=v=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=300
const actorOk=id=>validPostId(id)&&id.toLowerCase()!==PENNYLINE_ID
export async function wardDiscussion(sql,actor,ward,post){
 if(!actorOk(actor)||!validPostId(ward)||!validPostId(post))return null
 const [allowed]=await sql`SELECT party_social.ward_writable(p.ward_id,${actor}::uuid) AS writable FROM party_social.ward_posts p WHERE p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND party_social.ward_readable(p.ward_id,${actor}::uuid) AND party_social.unblocked(${actor}::uuid,p.account_id)`
 if(!allowed)return null
 const rows=await sql`SELECT c.id,c.body,c.created_at,a.display_name,c.account_id=${actor}::uuid AS owned,(c.account_id=${actor}::uuid OR party_social.ward_staff(p.ward_id,${actor}::uuid)) AS can_delete FROM party_social.ward_comments c JOIN party_social.ward_posts p ON p.id=c.post_id JOIN public.wildcard_accounts a ON a.id=c.account_id WHERE p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND party_social.ward_readable(p.ward_id,${actor}::uuid) AND party_social.unblocked(${actor}::uuid,p.account_id) AND party_social.unblocked(${actor}::uuid,c.account_id) ORDER BY c.created_at,c.id LIMIT 50`
 return {writable:allowed.writable,comments:rows.map(r=>({id:r.id,body:r.body,author:r.display_name,createdAt:r.created_at,canDelete:r.can_delete}))}
}
export async function wardEngage(sql,actor,ward,action,v){
 if(!actorOk(actor)||!validPostId(ward)||!validPostId(v?.postId))return false
 const post=v.postId
 if(action==='reaction'&&(v.reaction===null||REACTIONS.includes(v.reaction))){
  if(v.reaction===null){const rows=await sql`DELETE FROM party_social.ward_reactions r USING party_social.ward_posts p WHERE r.post_id=p.id AND p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND r.account_id=${actor}::uuid AND party_social.ward_readable(p.ward_id,${actor}::uuid) AND party_social.unblocked(${actor}::uuid,p.account_id) RETURNING r.post_id`;return rows.length>0}
  const rows=await sql`INSERT INTO party_social.ward_reactions(post_id,account_id,reaction) SELECT p.id,${actor}::uuid,${v.reaction} FROM party_social.ward_posts p WHERE p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND party_social.ward_writable(p.ward_id,${actor}::uuid) AND party_social.unblocked(${actor}::uuid,p.account_id) ON CONFLICT(post_id,account_id) DO UPDATE SET reaction=EXCLUDED.reaction RETURNING post_id`;return rows.length>0
 }
 if(action==='comment'&&typeof v.body==='string'&&v.body.trim().length>0&&v.body.trim().length<=1000){
  const rows=await sql`INSERT INTO party_social.ward_comments(id,post_id,account_id,body) SELECT ${randomUUID()}::uuid,p.id,${actor}::uuid,${v.body.trim()} FROM party_social.ward_posts p WHERE p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND party_social.ward_writable(p.ward_id,${actor}::uuid) AND party_social.unblocked(${actor}::uuid,p.account_id) AND (SELECT count(*) FROM party_social.ward_comments c WHERE c.account_id=${actor}::uuid AND c.created_at>now()-interval '1 hour')<30 RETURNING id`;return rows.length>0
 }
 if(action==='deleteComment'&&validPostId(v.commentId)){
  const rows=await sql`DELETE FROM party_social.ward_comments c USING party_social.ward_posts p WHERE c.id=${v.commentId}::uuid AND c.post_id=p.id AND p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND party_social.ward_readable(p.ward_id,${actor}::uuid) AND (c.account_id=${actor}::uuid OR party_social.ward_staff(p.ward_id,${actor}::uuid)) RETURNING c.id`;return rows.length>0
 }
 if(action==='pin'){
  const rows=await sql`INSERT INTO party_social.ward_pins(ward_id,post_id) SELECT p.ward_id,p.id FROM party_social.ward_posts p WHERE p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND party_social.ward_staff(p.ward_id,${actor}::uuid) AND party_social.unblocked(${actor}::uuid,p.account_id) ON CONFLICT(ward_id) DO UPDATE SET post_id=EXCLUDED.post_id RETURNING ward_id`;return rows.length>0
 }
 if(action==='unpin'){
  const rows=await sql`DELETE FROM party_social.ward_pins WHERE ward_id=${ward}::uuid AND post_id=${post}::uuid AND party_social.ward_staff(ward_id,${actor}::uuid) RETURNING ward_id`;return rows.length>0
 }
 if(action==='reportLocal'&&reasonOk(v.reason)){
  const rows=await sql`INSERT INTO party_social.ward_reports(id,post_id,reporter,reason) SELECT ${randomUUID()}::uuid,p.id,${actor}::uuid,${v.reason.trim()} FROM party_social.ward_posts p WHERE p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND party_social.ward_readable(p.ward_id,${actor}::uuid) AND party_social.unblocked(${actor}::uuid,p.account_id) AND (SELECT count(*) FROM party_social.ward_reports r WHERE r.reporter=${actor}::uuid AND r.created_at>now()-interval '24 hours')<20 ON CONFLICT(post_id,reporter) DO NOTHING RETURNING id`;return rows.length>0
 }
 if(action==='reviewReport'&&validPostId(v.reportId)&&['resolved','dismissed'].includes(v.status)){
  const rows=await sql`UPDATE party_social.ward_reports r SET status=${v.status},reviewed_by=${actor}::uuid,reviewed_at=now() FROM party_social.ward_posts p WHERE r.id=${v.reportId}::uuid AND r.post_id=p.id AND p.id=${post}::uuid AND p.ward_id=${ward}::uuid AND r.status='open' AND party_social.ward_staff(p.ward_id,${actor}::uuid) RETURNING r.id`;return rows.length>0
 }
 return false
}
export async function wardBan(sql,actor,ward,target,action,reason){
 if(!actorOk(actor)||!validPostId(ward)||!actorOk(target)||actor.toLowerCase()===target.toLowerCase())return false
 if(action==='ban'&&reasonOk(reason)){
  // Owner may ban any non-owner member; admin may ban ordinary/pending members. No silent deletion of content.
  const rows=await sql`WITH eligible AS (
 SELECT m.ward_id,m.account_id FROM party_social.ward_members m JOIN party_social.ward_members s ON s.ward_id=m.ward_id AND s.account_id=${actor}::uuid JOIN party_social.wards w ON w.id=m.ward_id
 WHERE m.ward_id=${ward}::uuid AND m.account_id=${target}::uuid AND m.role<>'owner' AND w.owner_id IS DISTINCT FROM m.account_id AND party_social.ward_staff(w.id,${actor}::uuid) AND (s.role='owner' OR (s.role='admin' AND m.role IN ('member','pending')))
 ), banned AS (INSERT INTO party_social.ward_bans(ward_id,account_id,imposed_by,reason) SELECT ward_id,account_id,${actor}::uuid,${reason.trim()} FROM eligible ON CONFLICT DO NOTHING RETURNING ward_id,account_id)
 DELETE FROM party_social.ward_members m USING banned b WHERE m.ward_id=b.ward_id AND m.account_id=b.account_id RETURNING m.account_id`;return rows.length>0
 }
 if(action==='unban'){
  const rows=await sql`DELETE FROM party_social.ward_bans b WHERE b.ward_id=${ward}::uuid AND b.account_id=${target}::uuid AND party_social.ward_staff(b.ward_id,${actor}::uuid) AND EXISTS(SELECT 1 FROM party_social.ward_members s WHERE s.ward_id=b.ward_id AND s.account_id=${actor}::uuid AND s.role='owner') RETURNING account_id`;return rows.length>0
 }
 return false
}
export async function wardModeration(sql,actor,ward){
 const bans=await sql`SELECT b.account_id AS id,a.display_name,a.handle,b.reason,b.created_at FROM party_social.ward_bans b JOIN public.wildcard_accounts a ON a.id=b.account_id WHERE b.ward_id=${ward}::uuid AND party_social.ward_staff(b.ward_id,${actor}::uuid) ORDER BY b.created_at DESC LIMIT 100`
 const reports=await sql`SELECT r.id,r.post_id,r.reason,r.status,r.created_at,r.reviewed_at,a.handle AS reporter FROM party_social.ward_reports r JOIN party_social.ward_posts p ON p.id=r.post_id JOIN public.wildcard_accounts a ON a.id=r.reporter WHERE p.ward_id=${ward}::uuid AND party_social.ward_staff(p.ward_id,${actor}::uuid) ORDER BY (r.status='open') DESC,r.created_at DESC LIMIT 100`
 return {bans,reports}
}
