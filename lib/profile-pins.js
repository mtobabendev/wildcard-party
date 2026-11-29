import {validPostId} from './post-engagement.js'
export async function getPin(sql,target){
 if(!validPostId(target))return null
 const [r]=await sql`SELECT p.id,p.body,p.created_at FROM party_social.profile_pins pin JOIN public.wildcard_posts p ON p.id=pin.post_id AND p.account_id=pin.account_id WHERE pin.account_id=${target}::uuid`
 return r?{id:r.id,text:r.body,createdAt:r.created_at}:null
}
export async function setPin(sql,actor,id){
 if(!validPostId(actor))return false
 if(id===null){await sql`DELETE FROM party_social.profile_pins WHERE account_id=${actor}::uuid`;return true}
 if(!validPostId(id))return false
 const rows=await sql`INSERT INTO party_social.profile_pins(account_id,post_id) SELECT ${actor}::uuid,p.id FROM public.wildcard_posts p WHERE p.id=${id}::uuid AND p.account_id=${actor}::uuid ON CONFLICT(account_id) DO UPDATE SET post_id=EXCLUDED.post_id RETURNING post_id`
 return rows.length>0
}
