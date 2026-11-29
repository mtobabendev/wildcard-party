import {wardModeration} from './ward-engagement.js'
import {randomUUID} from 'node:crypto'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {validPostId} from './post-engagement.js'
import {PENNYLINE_ID} from './pennyline.js'
export const HQ_ID='66600000-0000-4000-8000-000000000001'
export const THEMES=['spade','flame','moon','circuit']
const text=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max
export const validWard=v=>v&&text(v.name,3,80)&&text(v.description,0,500)&&['public','private'].includes(v.visibility)&&THEMES.includes(v.theme)
export const validBody=v=>text(v,1,2000)
const memberActor=id=>validPostId(id)&&id!==PENNYLINE_ID
export function wardDatabase(){
 const url=partyDatabaseUrl()
 if(!url)throw Object.assign(new Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'})
 return databaseSql(url)
}
function ward(r){return {id:r.id,name:r.name,description:r.description,visibility:r.visibility,theme:r.theme,role:r.role||null,managed:Boolean(r.owner_id)}}
export async function listWards(sql,actor){
 if(!memberActor(actor))return []
 const rows=await sql`
 SELECT w.*,m.role FROM party_social.wards w LEFT JOIN party_social.ward_members m ON m.ward_id=w.id AND m.account_id=${actor}::uuid
 ORDER BY (w.id=${HQ_ID}::uuid) DESC,(m.role IS NOT NULL) DESC,w.created_at DESC,w.id LIMIT 50
 `
 return rows.map(ward)
}
export async function wardDetail(sql,actor,id){
 if(!memberActor(actor)||!validPostId(id))return null
 const [r]=await sql`SELECT w.*,m.role FROM party_social.wards w LEFT JOIN party_social.ward_members m ON m.ward_id=w.id AND m.account_id=${actor}::uuid WHERE w.id=${id}::uuid`
 if(!r)return null
 const result=ward(r)
 const [access]=await sql`SELECT party_social.ward_readable(${id}::uuid,${actor}::uuid) AS readable,party_social.ward_writable(${id}::uuid,${actor}::uuid) AS writable,EXISTS(SELECT 1 FROM party_social.ward_bans WHERE ward_id=${id}::uuid AND account_id=${actor}::uuid) AS banned`
 const canRead=access.readable
 const staff=access.writable&&['owner','admin','moderator'].includes(r.role)
 const posts=canRead?await sql`
 SELECT p.id,p.body,p.created_at,p.account_id,a.display_name,a.handle,(pin.post_id IS NOT NULL) AS pinned,
 (SELECT count(*)::int FROM party_social.ward_reactions e WHERE e.post_id=p.id AND party_social.unblocked(${actor}::uuid,e.account_id)) AS reactions,
 (SELECT count(*)::int FROM party_social.ward_comments c WHERE c.post_id=p.id AND party_social.unblocked(${actor}::uuid,c.account_id)) AS comments,
 (SELECT e.reaction FROM party_social.ward_reactions e WHERE e.post_id=p.id AND e.account_id=${actor}::uuid) AS my_reaction
 FROM party_social.ward_posts p JOIN public.wildcard_accounts a ON a.id=p.account_id JOIN party_social.wards w ON w.id=p.ward_id
 LEFT JOIN party_social.ward_pins pin ON pin.ward_id=w.id AND pin.post_id=p.id
 WHERE p.ward_id=${id}::uuid AND party_social.unblocked(${actor}::uuid,p.account_id)
 AND party_social.ward_readable(w.id,${actor}::uuid)
 ORDER BY (pin.post_id IS NOT NULL) DESC,p.created_at DESC,p.id DESC LIMIT 50
 `:[]
 const members=staff?await sql`
 SELECT m.account_id,m.role,a.display_name,a.handle FROM party_social.ward_members m JOIN public.wildcard_accounts a ON a.id=m.account_id
 WHERE m.ward_id=${id}::uuid AND party_social.ward_staff(m.ward_id,${actor}::uuid)
 ORDER BY (m.role='pending') DESC,m.joined_at DESC LIMIT 100
 `:[]
 const moderation=staff?await wardModeration(sql,actor,id):{bans:[],reports:[]}
 return {...result,canRead,writable:access.writable,banned:access.banned,...moderation,posts:posts.map(p=>({id:p.id,body:p.body,author:p.display_name,handle:p.handle,createdAt:p.created_at,owned:p.account_id===actor,canDelete:p.account_id===actor||staff,pinned:p.pinned,reactions:p.reactions,comments:p.comments,myReaction:p.my_reaction})),members:members.map(m=>({id:m.account_id,role:m.role,displayName:m.display_name,handle:m.handle}))}
}
export async function createWard(sql,actor,v){
 if(!memberActor(actor)||!validWard(v))return null
 const id=randomUUID()
 const rows=await sql`
 WITH created AS (
 INSERT INTO party_social.wards(id,owner_id,name,description,visibility,theme)
 SELECT ${id}::uuid,${actor}::uuid,${v.name.trim()},${v.description.trim()},${v.visibility},${v.theme}
 WHERE (SELECT count(*) FROM party_social.wards WHERE owner_id=${actor}::uuid)<10 RETURNING id,owner_id
 )
 INSERT INTO party_social.ward_members(ward_id,account_id,role) SELECT id,owner_id,'owner' FROM created RETURNING ward_id
 `
 return rows[0]?.ward_id||null
}
export async function editWard(sql,actor,id,v){
 if(!memberActor(actor)||!validPostId(id)||!validWard(v))return false
 const rows=await sql`UPDATE party_social.wards w SET name=${v.name.trim()},description=${v.description.trim()},visibility=${v.visibility},theme=${v.theme} WHERE id=${id}::uuid AND owner_id=${actor}::uuid RETURNING id`
 return rows.length>0
}
export async function changeMembership(sql,actor,id,action,target=null,role=null){
 if(!memberActor(actor)||!validPostId(id))return false
 if(action==='join'){
  const rows=await sql`
  INSERT INTO party_social.ward_members(ward_id,account_id,role)
  SELECT id,${actor}::uuid,CASE WHEN visibility='private' THEN 'pending' ELSE 'member' END FROM party_social.wards WHERE id=${id}::uuid AND NOT EXISTS(SELECT 1 FROM party_social.ward_bans b WHERE b.ward_id=${id}::uuid AND b.account_id=${actor}::uuid)
  ON CONFLICT(ward_id,account_id) DO NOTHING RETURNING ward_id
  `;return rows.length>0
 }
 if(action==='leave'){
  const rows=await sql`DELETE FROM party_social.ward_members WHERE ward_id=${id}::uuid AND account_id=${actor}::uuid AND role<>'owner' RETURNING ward_id`;return rows.length>0
 }
 if(!memberActor(target)||actor===target)return false
 if(action==='approve'){
  const rows=await sql`UPDATE party_social.ward_members m SET role='member' WHERE m.ward_id=${id}::uuid AND m.account_id=${target}::uuid AND m.role='pending' AND EXISTS(SELECT 1 FROM party_social.ward_members s WHERE s.ward_id=m.ward_id AND s.account_id=${actor}::uuid AND s.role IN ('owner','admin','moderator')) RETURNING m.ward_id`;return rows.length>0
 }
 if(action==='decline'||action==='remove'){
  const rows=await sql`DELETE FROM party_social.ward_members m WHERE m.ward_id=${id}::uuid AND m.account_id=${target}::uuid AND m.role IN ('pending','member') AND (m.role='pending' OR ${action}='remove') AND EXISTS(SELECT 1 FROM party_social.ward_members s WHERE s.ward_id=m.ward_id AND s.account_id=${actor}::uuid AND (s.role IN ('owner','admin') OR (s.role='moderator' AND m.role='pending'))) RETURNING m.ward_id`;return rows.length>0
 }
 if(action==='role'&&['member','moderator','admin'].includes(role)){
  const rows=await sql`UPDATE party_social.ward_members m SET role=${role} WHERE m.ward_id=${id}::uuid AND m.account_id=${target}::uuid AND m.role IN ('member','moderator','admin') AND EXISTS(SELECT 1 FROM party_social.wards w WHERE w.id=m.ward_id AND w.owner_id=${actor}::uuid) RETURNING m.ward_id`;return rows.length>0
 }
 return false
}
export async function createWardPost(sql,actor,id,body){
 if(!memberActor(actor)||!validPostId(id)||!validBody(body))return false
 const rows=await sql`
 INSERT INTO party_social.ward_posts(id,ward_id,account_id,body)
 SELECT ${randomUUID()}::uuid,w.id,${actor}::uuid,${body.trim()} FROM party_social.wards w
 JOIN party_social.ward_members m ON m.ward_id=w.id AND m.account_id=${actor}::uuid AND m.role<>'pending'
 WHERE w.id=${id}::uuid AND party_social.ward_writable(w.id,${actor}::uuid) RETURNING id
 `;return rows.length>0
}
export async function deleteWardPost(sql,actor,id,postId){
 if(!memberActor(actor)||!validPostId(id)||!validPostId(postId))return false
 const rows=await sql`DELETE FROM party_social.ward_posts p WHERE p.id=${postId}::uuid AND p.ward_id=${id}::uuid AND (p.account_id=${actor}::uuid OR EXISTS(SELECT 1 FROM party_social.ward_members m WHERE m.ward_id=p.ward_id AND m.account_id=${actor}::uuid AND m.role IN ('owner','admin','moderator'))) RETURNING p.id`;return rows.length>0
}
