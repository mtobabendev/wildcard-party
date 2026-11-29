import {currentAccount,sameOrigin} from '../lib/auth-db.js'
import {validPostId} from '../lib/post-engagement.js'
import {validPhoto} from '../src/profiles/photo-policy.js'
import {photoDatabase,reservePhoto,finishPhoto,visiblePhotos,photoQuota,editPhoto,beginDelete,deletingPhotos,finishDelete} from '../lib/photos.js'
import {decodePhoto,putPhoto,getPhoto,removePhoto} from '../lib/photo-storage.js'
import {profileAccess} from '../lib/profile-privacy.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 if(!['GET','POST','PATCH','DELETE'].includes(req.method)){res.setHeader('Allow','GET, POST, PATCH, DELETE');return res.status(405).json({error:'Method not allowed.'})}
 if(req.method!=='GET'&&(!req.headers.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
 try{
  const account=await currentAccount(req)
  if(!account)return res.status(401).json({error:'Sign in required.'})
  const sql=photoDatabase(),actor=account.id
  if(req.method==='GET'){
   const id=req.query?.image,member=req.query?.member
   if((id!==undefined&&!validPostId(id))||(member!==undefined&&!validPostId(member)))return res.status(400).json({error:'Invalid photo request.'})
   if(member&&member!==actor&&!await profileAccess(sql,actor,member))return res.status(404).json({error:'Profile unavailable.'})
   if(id){if(!(await visiblePhotos(sql,actor,{id,member:member||null})).length)return res.status(404).json({error:'Photo unavailable.'})
    const bytes=await getPhoto(id);res.setHeader('Content-Type','image/jpeg');return res.status(200).send(bytes)}
   const mine=req.query?.mine==='1'
   const photos=await visiblePhotos(sql,actor,{member:member||null,mine})
   return res.status(200).json({photos,...(mine?{quota:await photoQuota(sql,actor),deleting:await deletingPhotos(sql,actor)}:{})})
  }
  let b
  try{b=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
  if(req.method==='DELETE'){
   if(!await beginDelete(sql,actor,b?.id))return res.status(404).json({error:'Photo unavailable.'})
   await removePhoto(b.id);await finishDelete(sql,actor,b.id);return res.status(200).json({ok:true})
  }
  if(!validPhoto(b))return res.status(400).json({error:'Invalid album, caption or audience.'})
  if(req.method==='PATCH'){
   if(!await editPhoto(sql,actor,b.id,b))return res.status(404).json({error:'Photo unavailable.'})
   return res.status(200).json({ok:true})
  }
  const bytes=decodePhoto(b.image)
  if(!bytes)return res.status(400).json({error:'Invalid optimized JPEG. Please select a photo again.'})
  const id=await reservePhoto(sql,actor,b)
  if(!id)return res.status(409).json({error:'Photo allowance full or another upload reserved the slot. Refresh and try again if space remains.'})
  // Reserve before storage writes; never free uncertain uploads automatically.
  await putPhoto(id,bytes)
  if(!await finishPhoto(sql,actor,id))throw new Error('Photo reservation could not be finalized')
  return res.status(201).json({id})
 }catch(e){
  if(e?.name==='NoSuchKey'||e?.$metadata?.httpStatusCode===404)return res.status(404).json({error:'Photo unavailable.'})
  if(['42P01','3F000','42501','DATABASE_NOT_CONFIGURED','STORAGE_NOT_CONFIGURED'].includes(e?.code))return res.status(503).json({error:'Photo service not configured.'})
  console.error('Photo API error',e?.code||e?.name||'unknown')
  return res.status(500).json({error:'Photo request failed. Refresh before retrying; uncertain uploads reserve capacity until reviewed.'})
 }
}
