import {ensureIdentitySchema} from './auth-db.js'
import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {VIP_AREAS} from './vip-channel-model.js'
let schemaPromise
const database=()=>databaseSql(partyDatabaseUrl())
export async function ensureVipSchema(){
 await ensureIdentitySchema()
 if(!schemaPromise)schemaPromise=(async()=>{
  const sql=database()
  await sql`-- Native creator broadcast channels. Existing WildCard identities, no separate login.
CREATE TABLE IF NOT EXISTS public.wildcard_vip_members (
 area text NOT NULL CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn')),
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 active boolean NOT NULL DEFAULT true, muted boolean NOT NULL DEFAULT false,
 joined_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(area,account_id)
)`
  await sql`CREATE TABLE IF NOT EXISTS public.wildcard_vip_posts (
 id uuid PRIMARY KEY, area text NOT NULL CHECK (area IN ('penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn')),
 actor_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE SET NULL,
 body text NOT NULL, media jsonb NOT NULL DEFAULT '[]', poll jsonb NOT NULL DEFAULT '[]',
 replies boolean NOT NULL DEFAULT false, live boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
)`
  await sql`CREATE INDEX IF NOT EXISTS wildcard_vip_posts_area_idx ON public.wildcard_vip_posts(area,created_at DESC,id DESC)`
  await sql`CREATE TABLE IF NOT EXISTS public.wildcard_vip_seen (
 post_id uuid REFERENCES public.wildcard_vip_posts(id) ON DELETE CASCADE,
 account_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 PRIMARY KEY(post_id,account_id)
)`
  await sql`CREATE TABLE IF NOT EXISTS public.wildcard_vip_reactions (
 post_id uuid REFERENCES public.wildcard_vip_posts(id) ON DELETE CASCADE,
 account_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 emoji text NOT NULL, PRIMARY KEY(post_id,account_id,emoji)
)`
  await sql`CREATE TABLE IF NOT EXISTS public.wildcard_vip_votes (
 post_id uuid REFERENCES public.wildcard_vip_posts(id) ON DELETE CASCADE,
 account_id uuid REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 choice integer NOT NULL CHECK(choice BETWEEN 0 AND 4), PRIMARY KEY(post_id,account_id)
)`
  await sql`CREATE TABLE IF NOT EXISTS public.wildcard_vip_replies (
 id uuid PRIMARY KEY, post_id uuid NOT NULL REFERENCES public.wildcard_vip_posts(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.wildcard_accounts(id) ON DELETE CASCADE,
 body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
)`
  await sql`CREATE INDEX IF NOT EXISTS wildcard_vip_replies_post_idx ON public.wildcard_vip_replies(post_id,created_at DESC)`
  await sql`ALTER TABLE public.wildcard_vip_members ENABLE ROW LEVEL SECURITY`
  await sql`ALTER TABLE public.wildcard_vip_posts ENABLE ROW LEVEL SECURITY`
  await sql`ALTER TABLE public.wildcard_vip_seen ENABLE ROW LEVEL SECURITY`
  await sql`ALTER TABLE public.wildcard_vip_reactions ENABLE ROW LEVEL SECURITY`
  await sql`ALTER TABLE public.wildcard_vip_votes ENABLE ROW LEVEL SECURITY`
  await sql`ALTER TABLE public.wildcard_vip_replies ENABLE ROW LEVEL SECURITY`
  await sql`REVOKE ALL ON public.wildcard_vip_members,public.wildcard_vip_posts,public.wildcard_vip_seen,public.wildcard_vip_reactions,public.wildcard_vip_votes,public.wildcard_vip_replies FROM PUBLIC`
 })().catch(e=>{schemaPromise=null;throw e})
 return schemaPromise
}
export async function vipDirectory(accountId){
 await ensureVipSchema()
 const sql=database()
 const rows=await sql`SELECT a.area,m.active,m.muted,
   (SELECT count(*)::int FROM wildcard_vip_members other WHERE other.area=a.area AND other.active) AS members,
   CASE WHEN m.active THEN (SELECT count(*)::int FROM wildcard_vip_posts p WHERE p.area=m.area
    AND NOT EXISTS(SELECT 1 FROM wildcard_vip_seen s WHERE s.post_id=p.id AND s.account_id=${accountId}::uuid)) ELSE 0 END AS unread
  FROM (SELECT unnest(${VIP_AREAS}::text[]) AS area) a
  LEFT JOIN wildcard_vip_members m ON m.area=a.area AND m.account_id=${accountId}::uuid
 `
 // Use the creator list for stable ordering and zero-member channels.
 return VIP_AREAS.map(area=>{
  const m=rows.find(r=>r.area===area)
  return {area,joined:m?.active===true,muted:m?.muted===true,unread:Number(m?.unread||0),members:Number(m?.members||0)}
 })
}
export async function vipFeed(accountId,area,manager,before=null){
 const channels=await vipDirectory(accountId),channel=channels.find(c=>c.area===area)
 if(!manager&&!channel.joined)return {...channel,posts:[],more:false}
 const sql=database()
 const rows=await sql`SELECT p.id,p.body,p.media,p.poll,p.replies,p.live,p.created_at,
  (SELECT count(*)::int FROM wildcard_vip_seen s WHERE s.post_id=p.id) AS seen,
  EXISTS(SELECT 1 FROM wildcard_vip_seen s WHERE s.post_id=p.id AND s.account_id=${accountId}::uuid) AS read,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('emoji',emoji,'count',n,'active',mine)) FROM
   (SELECT emoji,count(*)::int AS n,bool_or(account_id=${accountId}::uuid) AS mine FROM wildcard_vip_reactions WHERE post_id=p.id GROUP BY emoji) r),'[]') AS reactions,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('option',choice,'count',n,'active',mine)) FROM
   (SELECT choice,count(*)::int AS n,bool_or(account_id=${accountId}::uuid) AS mine FROM wildcard_vip_votes WHERE post_id=p.id GROUP BY choice) v),'[]') AS votes,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id',r.id,'text',r.body,'name',r.display_name,'date',r.created_at) ORDER BY r.created_at) FROM
   (SELECT r.id,r.body,r.created_at,a.display_name FROM wildcard_vip_replies r JOIN wildcard_accounts a ON a.id=r.account_id WHERE r.post_id=p.id ORDER BY r.created_at DESC LIMIT 30) r),'[]') AS comments
  FROM wildcard_vip_posts p WHERE p.area=${area}
  AND (${before}::uuid IS NULL OR (p.created_at,p.id)<(SELECT created_at,id FROM wildcard_vip_posts WHERE id=${before}::uuid AND area=${area}))
  ORDER BY p.created_at DESC,p.id DESC LIMIT 31`
 return {...channel,more:rows.length>30,posts:rows.slice(0,30).map(p=>({...p,date:p.created_at,created_at:undefined}))}
}
export async function vipMutation(accountId,a,manager){
 await ensureVipSchema()
 const sql=database(),{area,id,action}=a
 if(action==='join'){
  await sql`INSERT INTO wildcard_vip_members(area,account_id) VALUES(${area},${accountId}::uuid)
   ON CONFLICT(area,account_id) DO UPDATE SET active=true WHERE NOT wildcard_vip_members.active`
  return true
 }
 if(action==='leave'||action==='mute'){
  await sql`UPDATE wildcard_vip_members SET active=CASE WHEN ${action}='leave' THEN false ELSE active END,
   muted=CASE WHEN ${action}='mute' THEN ${a.muted??false} ELSE muted END WHERE area=${area} AND account_id=${accountId}::uuid AND active`
  return true
 }
 if(action==='publish'){
  if(!manager)return false
  const rows=await sql`INSERT INTO wildcard_vip_posts(id,area,actor_id,body,media,poll,replies,live)
   VALUES(${id}::uuid,${area},${accountId}::uuid,${a.text},${JSON.stringify(a.media)}::jsonb,${JSON.stringify(a.poll)}::jsonb,${a.replies},${a.live})
   ON CONFLICT(id) DO NOTHING RETURNING id`
  if(rows.length)return true
  const [existing]=await sql`SELECT id FROM wildcard_vip_posts WHERE id=${id}::uuid AND area=${area} AND actor_id=${accountId}::uuid AND body=${a.text} AND media=${JSON.stringify(a.media)}::jsonb AND poll=${JSON.stringify(a.poll)}::jsonb AND replies=${a.replies} AND live=${a.live}`
  return Boolean(existing)
 }
 if(action==='delete'){
  if(!manager)return false
  await sql`DELETE FROM wildcard_vip_posts WHERE id=${id}::uuid AND area=${area}`
  return true
 }
 const [member]=await sql`SELECT 1 FROM wildcard_vip_members WHERE area=${area} AND account_id=${accountId}::uuid AND active`
 if(!member)return false
 if(action==='seen'){
  await sql`INSERT INTO wildcard_vip_seen(post_id,account_id)
   SELECT p.id,${accountId}::uuid FROM wildcard_vip_posts p JOIN wildcard_vip_members m ON m.area=p.area AND m.account_id=${accountId}::uuid AND m.active
   WHERE p.area=${area} AND p.id=ANY(${a.ids}::uuid[]) ON CONFLICT DO NOTHING`
  return true
 }
 if(action==='react'){
  if(a.active){
   const rows=await sql`INSERT INTO wildcard_vip_reactions(post_id,account_id,emoji)
    SELECT p.id,${accountId}::uuid,${a.emoji} FROM wildcard_vip_posts p JOIN wildcard_vip_members m ON m.area=p.area AND m.account_id=${accountId}::uuid AND m.active
    WHERE p.id=${id}::uuid AND p.area=${area} ON CONFLICT DO NOTHING RETURNING post_id`
   if(rows.length)return true
   const [existing]=await sql`SELECT r.post_id FROM wildcard_vip_reactions r JOIN wildcard_vip_posts p ON p.id=r.post_id WHERE p.area=${area} AND p.id=${id}::uuid AND r.account_id=${accountId}::uuid AND r.emoji=${a.emoji}`
   return Boolean(existing)
  }
  await sql`DELETE FROM wildcard_vip_reactions r USING wildcard_vip_posts p WHERE r.post_id=p.id AND p.area=${area} AND p.id=${id}::uuid AND r.account_id=${accountId}::uuid AND r.emoji=${a.emoji}`
  return true
 }
 if(action==='vote'){
  const rows=await sql`INSERT INTO wildcard_vip_votes(post_id,account_id,choice)
   SELECT p.id,${accountId}::uuid,${a.option} FROM wildcard_vip_posts p JOIN wildcard_vip_members m ON m.area=p.area AND m.account_id=${accountId}::uuid AND m.active
   WHERE p.id=${id}::uuid AND p.area=${area} AND jsonb_array_length(p.poll)>${a.option}
   ON CONFLICT(post_id,account_id) DO UPDATE SET choice=EXCLUDED.choice RETURNING post_id`
  return rows.length===1
 }
 if(action==='reply'){
  const rows=await sql`INSERT INTO wildcard_vip_replies(id,post_id,account_id,body)
   SELECT ${a.replyId}::uuid,p.id,${accountId}::uuid,${a.text} FROM wildcard_vip_posts p JOIN wildcard_vip_members m ON m.area=p.area AND m.account_id=${accountId}::uuid AND m.active
   WHERE p.id=${id}::uuid AND p.area=${area} AND p.replies
   AND (SELECT count(*) FROM wildcard_vip_replies r WHERE r.account_id=${accountId}::uuid AND r.created_at>now()-interval '1 minute')<5
   ON CONFLICT(id) DO NOTHING RETURNING id`
  return rows.length===1
 }
 return false
}
