import {randomUUID} from 'node:crypto'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {validPostId} from './post-engagement.js'
import {PENNYLINE_ID} from './pennyline.js'
import {validEvent,RSVP} from '../src/profiles/event-model.js'
const actorOk=id=>validPostId(id)&&id.toLowerCase()!==PENNYLINE_ID
export function eventDatabase(){const url=partyDatabaseUrl();if(!url)throw Object.assign(new Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'});return databaseSql(url)}
function eventRow(r){return {id:r.id,title:r.title,description:r.description,location:r.location,audience:r.audience,wardId:r.ward_id,wardName:r.ward_name,host:r.display_name,startsAt:r.starts_at,endsAt:r.ends_at,updatedAt:r.updated_at,revision:r.revision,cancelled:r.cancelled,owned:r.owned,rsvp:r.rsvp,invited:r.invited}}
export async function listEvents(sql,actor,mode='all',id=null){
 if(!actorOk(actor)||!['all','mine','invited'].includes(mode)||(id!==null&&!validPostId(id)))return []
 const rows=await sql`SELECT e.*,a.display_name,w.name AS ward_name,e.account_id=${actor}::uuid AS owned,r.status AS rsvp,i.account_id IS NOT NULL AS invited
 FROM party_social.events e JOIN public.wildcard_accounts a ON a.id=e.account_id LEFT JOIN party_social.wards w ON w.id=e.ward_id
 LEFT JOIN party_social.event_rsvps r ON r.event_id=e.id AND r.account_id=${actor}::uuid LEFT JOIN party_social.event_invites i ON i.event_id=e.id AND i.account_id=${actor}::uuid
 WHERE party_social.event_visible(e.account_id,e.audience,e.ward_id,${actor}::uuid)
 AND (${id}::uuid IS NULL OR e.id=${id}::uuid)
 AND (${id}::uuid IS NOT NULL OR e.ends_at>=now()-interval '7 days')
 AND (${mode}='all' OR (${mode}='mine' AND (e.account_id=${actor}::uuid OR r.status IN ('going','interested'))) OR (${mode}='invited' AND i.account_id IS NOT NULL))
 ORDER BY e.starts_at,e.id LIMIT 50`
 return rows.map(eventRow)
}
export async function eventWards(sql,actor){
 const rows=await sql`SELECT w.id,w.name FROM party_social.wards w WHERE party_social.ward_writable(w.id,${actor}::uuid) ORDER BY w.name LIMIT 50`
 return rows
}
export async function createEvent(sql,actor,v){
 if(!actorOk(actor)||!validEvent(v)||(v.audience==='ward'?!validPostId(v.wardId):v.wardId!=null))return null
 const rows=await sql`INSERT INTO party_social.events(id,account_id,ward_id,audience,title,description,location,starts_at,ends_at)
 SELECT ${randomUUID()}::uuid,${actor}::uuid,${v.wardId||null}::uuid,${v.audience},${v.title.trim()},${v.description.trim()},${v.location.trim()},${v.startsAt}::timestamptz,${v.endsAt}::timestamptz
 WHERE (${v.audience}<>'ward' OR party_social.ward_writable(${v.wardId||null}::uuid,${actor}::uuid))
 AND (SELECT count(*) FROM party_social.events e WHERE e.account_id=${actor}::uuid AND e.created_at>now()-interval '30 days')<20
 RETURNING id`
 return rows[0]?.id||null
}
export async function changeEvent(sql,actor,action,id,v={}){
 if(!actorOk(actor)||!validPostId(id))return false
 if(action==='edit'&&validEvent(v)){
  const rows=await sql`UPDATE party_social.events e SET title=${v.title.trim()},description=${v.description.trim()},location=${v.location.trim()},starts_at=${v.startsAt}::timestamptz,ends_at=${v.endsAt}::timestamptz,updated_at=now(),revision=revision+1 WHERE e.id=${id}::uuid AND e.account_id=${actor}::uuid AND e.starts_at>now() AND NOT e.cancelled AND e.audience=${v.audience} AND e.ward_id IS NOT DISTINCT FROM ${v.wardId||null}::uuid AND (e.ward_id IS NULL OR party_social.ward_writable(e.ward_id,${actor}::uuid)) RETURNING id`
  return rows.length>0
 }
 if(action==='cancel'){
  const rows=await sql`UPDATE party_social.events e SET cancelled=true,updated_at=now(),revision=revision+1 WHERE e.id=${id}::uuid AND NOT e.cancelled AND (e.account_id=${actor}::uuid OR (e.ward_id IS NOT NULL AND party_social.ward_staff(e.ward_id,${actor}::uuid))) RETURNING id`
  return rows.length>0
 }
 if(action==='rsvp'&&RSVP.includes(v.status)){
  const rows=await sql`INSERT INTO party_social.event_rsvps(event_id,account_id,status) SELECT e.id,${actor}::uuid,${v.status} FROM party_social.events e WHERE e.id=${id}::uuid AND NOT e.cancelled AND e.ends_at>now() AND party_social.event_visible(e.account_id,e.audience,e.ward_id,${actor}::uuid) ON CONFLICT(event_id,account_id) DO UPDATE SET status=EXCLUDED.status RETURNING event_id`
  return rows.length>0
 }
 if(action==='invite'&&typeof v.handle==='string'&&v.handle.trim().length<=40&&v.handle.trim().length>=2){
  const handle=v.handle.trim().replace(/^@/,'').toLowerCase()
  const rows=await sql`INSERT INTO party_social.event_invites(event_id,account_id) SELECT e.id,a.id FROM party_social.events e JOIN public.wildcard_accounts a ON lower(a.handle)=${handle} WHERE e.id=${id}::uuid AND e.account_id=${actor}::uuid AND a.id<>${actor}::uuid AND a.id<>${PENNYLINE_ID}::uuid AND NOT e.cancelled AND e.starts_at>now()
 AND (e.ward_id IS NULL OR party_social.ward_writable(e.ward_id,${actor}::uuid))
 AND party_social.event_visible(e.account_id,e.audience,e.ward_id,a.id)
 AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(a.id,${actor}::uuid) AND f.account_high=GREATEST(a.id,${actor}::uuid) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)
 AND (SELECT count(*) FROM party_social.event_invites i WHERE i.event_id=e.id)<50
 ON CONFLICT DO NOTHING RETURNING event_id`
  return rows.length>0
 }
 return false
}
