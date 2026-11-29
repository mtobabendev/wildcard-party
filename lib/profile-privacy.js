import { PENNYLINE_ID } from './pennyline.js'
export const validAudience=value=>['public','friends','private'].includes(value)
export async function profileAccess(sql,actor,target){
 const [row]=await sql`
 SELECT a.id,a.handle,a.display_name,a.bio,COALESCE(v.audience,'private') AS audience,
  COALESCE(f.status='accepted',false) AS is_friend,
  COALESCE(f.blocked_low OR f.blocked_high,false) AS blocked
 FROM public.wildcard_accounts a
 LEFT JOIN party_social.profile_visibility v ON v.account_id=a.id
 LEFT JOIN party_social.friendships f ON f.account_low=LEAST(a.id,${actor}::uuid) AND f.account_high=GREATEST(a.id,${actor}::uuid)
 WHERE a.id=${target}::uuid AND a.id<>${PENNYLINE_ID}::uuid
 `
 if(!row)return null
 const self=actor===target
 if(!self&&(row.blocked||!(row.audience==='public'||(row.audience==='friends'&&row.is_friend))))return null
 return {id:row.id,handle:row.handle,displayName:row.display_name,bio:row.bio||'',...(self?{audience:row.audience}:{})}
}
export async function setProfileAudience(sql,actor,audience){
 if(!validAudience(audience))return false
 await sql`INSERT INTO party_social.profile_visibility(account_id,audience) VALUES(${actor}::uuid,${audience}) ON CONFLICT(account_id) DO UPDATE SET audience=EXCLUDED.audience`
 return true
}
