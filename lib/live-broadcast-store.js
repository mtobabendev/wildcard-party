import {ensureIdentitySchema} from './auth-db.js'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {freshLiveState,transitionLive,safeLiveSnapshot} from './live-broadcast-model.js'
let schemaPromise
function sqlClient(){
 const url=partyDatabaseUrl()
 if(!url)throw Object.assign(Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'})
 return databaseSql(url)
}
export async function ensureLiveSchema(){
 await ensureIdentitySchema()
 if(!schemaPromise)schemaPromise=(async()=>{
  const sql=sqlClient()
  await sql`CREATE TABLE IF NOT EXISTS wildcard_live_rooms (
   area text PRIMARY KEY CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn')),
   id uuid UNIQUE NOT NULL, host_id uuid NOT NULL REFERENCES wildcard_accounts(id) ON DELETE CASCADE,
   expires_at timestamptz NOT NULL, version integer NOT NULL DEFAULT 0,
   state jsonb NOT NULL
  )`
  await sql`ALTER TABLE wildcard_live_rooms ENABLE ROW LEVEL SECURITY`
  await sql`REVOKE ALL ON TABLE wildcard_live_rooms FROM PUBLIC`
 })().catch(error=>{schemaPromise=null;throw error})
 return schemaPromise
}
const asRoom=row=>row?{area:row.area,id:row.id,hostId:row.host_id,expiresAt:new Date(row.expires_at).getTime(),version:row.version,state:row.state}:null
async function clearExpired(sql){
 await sql`DELETE FROM wildcard_live_rooms WHERE expires_at<=now()`
}
export async function listLiveRooms(area=null,includeRoomId=false){
 await ensureLiveSchema()
 const sql=sqlClient()
 if(includeRoomId)await clearExpired(sql)
 const rows=await sql`SELECT area,id,(SELECT count(*)::int FROM jsonb_array_elements(state->'peers') p
  WHERE (p->>'expiresAt')::bigint>(extract(epoch FROM now())*1000)::bigint) AS viewers
  FROM wildcard_live_rooms WHERE expires_at>now() AND (${area}::text IS NULL OR area=${area})`
 return rows.map(row=>({area:row.area,live:true,viewers:Number(row.viewers),...(includeRoomId?{roomId:row.id}:{})}))
}
export async function startLiveRoom(account,action){
 await ensureLiveSchema()
 const sql=sqlClient()
 const [row]=await sql`INSERT INTO wildcard_live_rooms(area,id,host_id,expires_at,state)
 VALUES(${action.area},${action.roomId}::uuid,${account.id}::uuid,now()+interval '25 seconds',${JSON.stringify(freshLiveState())}::jsonb)
 ON CONFLICT(area) DO UPDATE SET id=EXCLUDED.id,host_id=EXCLUDED.host_id,expires_at=EXCLUDED.expires_at,state=EXCLUDED.state,version=wildcard_live_rooms.version+1
 WHERE wildcard_live_rooms.expires_at<=now() RETURNING *`
 if(row)return {snapshot:safeLiveSnapshot(asRoom(row),account.id,null)}
 const [existing]=await sql`SELECT * FROM wildcard_live_rooms WHERE area=${action.area} AND id=${action.roomId}::uuid AND host_id=${account.id}::uuid AND expires_at>now()`
 return existing?{snapshot:safeLiveSnapshot(asRoom(existing),account.id,null)}:{status:409,error:'This creator already has an active broadcast.'}
}
export async function updateLiveRoom(account,action){
 await ensureLiveSchema()
 const sql=sqlClient()
 for(let attempt=0;attempt<8;attempt++){
  const [current]=await sql`SELECT * FROM wildcard_live_rooms WHERE area=${action.area} AND id=${action.roomId}::uuid AND expires_at>now()`
  const room=asRoom(current)
  const change=transitionLive(room,action,account)
  if(change.error)return change
  if(change.ended){
   const rows=await sql`DELETE FROM wildcard_live_rooms WHERE id=${room.id}::uuid AND version=${room.version} AND expires_at>now() RETURNING id`
   if(rows.length)return {ended:true}
  }else{
   const [next]=await sql`UPDATE wildcard_live_rooms SET state=${JSON.stringify(change.state)}::jsonb,
    expires_at=CASE WHEN ${action.action==='pulse'&&room.hostId===account.id} THEN now()+interval '25 seconds' ELSE expires_at END, version=version+1
    WHERE id=${room.id}::uuid AND version=${room.version} AND expires_at>now() RETURNING *`
   if(next)return change.left?{left:true}:{snapshot:safeLiveSnapshot(asRoom(next),account.id,action.peerId)}
  }
 }
 return {status:409,error:'Broadcast changed. Retry.'}
}
