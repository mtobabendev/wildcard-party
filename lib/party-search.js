import {databaseSql,partyDatabaseUrl} from './database-sql.js'
import {validPostId} from './post-engagement.js'
import {PENNYLINE_ID,PENNYLINE_HANDLE} from './pennyline.js'
export const SEARCH_TYPES=['all','member','post','restricted','ward','photo']
export const validSearch=(q,type)=>typeof q==='string'&&q.trim().length>=2&&q.trim().length<=60&&SEARCH_TYPES.includes(type)
export function searchDatabase(){const url=partyDatabaseUrl();if(!url)throw Object.assign(new Error('Database unavailable'),{code:'DATABASE_NOT_CONFIGURED'});return databaseSql(url)}
export async function searchParty(sql,actor,query,type='all'){
 if(!validPostId(actor)||actor===PENNYLINE_ID||!validSearch(query,type))return []
 const q=query.trim().toLowerCase()
 const rows=await sql`
 WITH matches AS (
 (SELECT 'member'::text AS kind,a.id,a.display_name AS title,'@'||a.handle AS excerpt,NULL::timestamptz AS stamp
 FROM public.wildcard_accounts a LEFT JOIN party_social.profile_visibility v ON v.account_id=a.id
 WHERE ${type} IN ('all','member') AND a.id<>${PENNYLINE_ID}::uuid AND a.handle<>${PENNYLINE_HANDLE}
 AND (a.id=${actor}::uuid OR (party_social.unblocked(${actor}::uuid,a.id) AND (v.audience='public' OR (v.audience='friends' AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(a.id,${actor}::uuid) AND f.account_high=GREATEST(a.id,${actor}::uuid) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))))
 AND (strpos(lower(a.display_name),${q})>0 OR strpos(lower(a.handle),ltrim(${q},'@'))>0 AND ltrim(${q},'@')<>'')
 ORDER BY lower(a.handle),a.id LIMIT 21)
 UNION ALL
 (SELECT 'post',p.id,p.author_name,left(p.body,300),p.created_at FROM public.wildcard_posts p
 WHERE ${type} IN ('all','post') AND party_social.unblocked(${actor}::uuid,p.account_id) AND strpos(lower(p.body),${q})>0
 ORDER BY p.created_at DESC,p.id DESC LIMIT 21)
 UNION ALL
 (SELECT 'restricted',p.id,a.display_name,left(p.body,300),p.created_at FROM party_social.restricted_posts p JOIN public.wildcard_accounts a ON a.id=p.account_id
 WHERE ${type} IN ('all','restricted') AND strpos(lower(p.body),${q})>0
 AND (p.account_id=${actor}::uuid OR (p.audience='friends' AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(${actor}::uuid,p.account_id) AND f.account_high=GREATEST(${actor}::uuid,p.account_id) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))
 ORDER BY p.created_at DESC,p.id DESC LIMIT 21)
 UNION ALL
 (SELECT 'ward',w.id,w.name,left(w.description,300),w.created_at FROM party_social.wards w
 WHERE ${type} IN ('all','ward') AND (strpos(lower(w.name),${q})>0 OR strpos(lower(w.description),${q})>0)
 ORDER BY lower(w.name),w.id LIMIT 21)
 UNION ALL
 (SELECT 'photo',p.id,a.display_name,left(p.album||' · '||p.caption,300),p.created_at FROM party_social.photos p JOIN public.wildcard_accounts a ON a.id=p.account_id
 WHERE ${type} IN ('all','photo') AND p.state='ready' AND (strpos(lower(p.caption),${q})>0 OR strpos(lower(p.album),${q})>0)
 AND (p.account_id=${actor}::uuid OR (party_social.unblocked(${actor}::uuid,p.account_id) AND (p.audience='public' OR (p.audience='friends' AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(${actor}::uuid,p.account_id) AND f.account_high=GREATEST(${actor}::uuid,p.account_id) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))))
 ORDER BY p.created_at DESC,p.id DESC LIMIT 21)
 )
 SELECT kind,id,title,excerpt,stamp FROM matches ORDER BY kind,stamp DESC NULLS LAST,lower(title),id
 `
 return rows
}
export function formatSearch(rows){
 const counts={},results=[];let truncated=false
 for(const r of rows){counts[r.kind]=(counts[r.kind]||0)+1;if(counts[r.kind]>20){truncated=true;continue}results.push({kind:r.kind,id:r.id,title:r.title,excerpt:r.excerpt,createdAt:r.stamp})}
 return {results,truncated}
}
