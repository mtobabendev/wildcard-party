import {validPostId} from './post-engagement.js'
import {PENNYLINE_ID} from './pennyline.js'
import {normalizeDetails,emptyDetails,safeWebsite} from '../src/profiles/profile-details-model.js'
export async function getProfileDetails(sql,actor,target){
 if(!validPostId(actor)||!validPostId(target)||target.toLowerCase()===PENNYLINE_ID)return null
 const [r]=await sql`
 SELECT d.theme,d.tagline,d.pronouns,d.location,d.occupation,d.interests,d.website,p.id AS featured_photo,p.caption AS photo_caption
 FROM public.wildcard_accounts a LEFT JOIN party_social.profile_visibility v ON v.account_id=a.id
 LEFT JOIN party_social.profile_details d ON d.account_id=a.id
 LEFT JOIN party_social.photos p ON p.id=d.featured_photo AND p.account_id=a.id AND p.state='ready'
 AND (a.id=${actor}::uuid OR p.audience='public' OR (p.audience='friends' AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(a.id,${actor}::uuid) AND f.account_high=GREATEST(a.id,${actor}::uuid) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))
 WHERE a.id=${target}::uuid AND (a.id=${actor}::uuid OR (party_social.unblocked(${actor}::uuid,a.id) AND (v.audience='public' OR (v.audience='friends' AND EXISTS(SELECT 1 FROM party_social.friendships f WHERE f.account_low=LEAST(a.id,${actor}::uuid) AND f.account_high=GREATEST(a.id,${actor}::uuid) AND f.status='accepted' AND NOT f.blocked_low AND NOT f.blocked_high)))))
 `
 if(!r)return null
 return {...emptyDetails(),theme:r.theme||'spade',tagline:r.tagline||'',pronouns:r.pronouns||'',location:r.location||'',occupation:r.occupation||'',interests:r.interests||'',website:safeWebsite(r.website||'')||'',featuredPhoto:r.featured_photo||null,photoCaption:r.photo_caption||''}
}
export async function ownPhotoChoices(sql,actor){
 const rows=await sql`SELECT id,album,caption,audience FROM party_social.photos WHERE account_id=${actor}::uuid AND state='ready' ORDER BY created_at DESC,id DESC LIMIT 10`
 return rows
}
export async function saveProfileDetails(sql,actor,input){
 const v=normalizeDetails(input)
 if(!validPostId(actor)||actor.toLowerCase()===PENNYLINE_ID||!v)return false
 const rows=await sql`
 INSERT INTO party_social.profile_details(account_id,theme,tagline,pronouns,location,occupation,interests,website,featured_photo)
 SELECT a.id,${v.theme},${v.tagline},${v.pronouns},${v.location},${v.occupation},${v.interests},${v.website},${v.featuredPhoto}::uuid
 FROM public.wildcard_accounts a WHERE a.id=${actor}::uuid AND (${v.featuredPhoto}::uuid IS NULL OR EXISTS(SELECT 1 FROM party_social.photos p WHERE p.id=${v.featuredPhoto}::uuid AND p.account_id=a.id AND p.state='ready'))
 ON CONFLICT(account_id) DO UPDATE SET theme=EXCLUDED.theme,tagline=EXCLUDED.tagline,pronouns=EXCLUDED.pronouns,location=EXCLUDED.location,occupation=EXCLUDED.occupation,interests=EXCLUDED.interests,website=EXCLUDED.website,featured_photo=EXCLUDED.featured_photo RETURNING account_id
 `
 return rows.length>0
}
