import {getProfileDetails,ownPhotoChoices,saveProfileDetails} from '../lib/profile-details.js'
import {getPin,setPin} from '../lib/profile-pins.js'
import { profileAccess,setProfileAudience,validAudience } from '../lib/profile-privacy.js'
import { currentAccount,sameOrigin } from '../lib/auth-db.js'
import { artworkSpec } from '../src/profiles/artwork-policy.js'
import { decodeArtwork,putArtwork,getArtwork,deleteArtwork } from '../lib/profile-artwork.js'
import { listMemberTimeline,parseTimelineCursor,timelineDatabase } from '../lib/profile-timeline.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 if(!['GET','POST','DELETE'].includes(req.method)){res.setHeader('Allow','GET, POST, DELETE');return res.status(405).json({error:'Method not allowed.'})}
 if(req.method!=='GET'&&(!req.headers.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
 try{
  const account=await currentAccount(req)
  if(!account)return res.status(401).json({error:'Sign in required.'})
  const kind=req.query?.image
  const member=req.query?.member
  if(member!==undefined&&(req.method!=='GET'||typeof member!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(member)))return res.status(400).json({error:'Invalid member.'})
  const target=member?.toLowerCase()||account.id
  if(req.query?.view==='details'&&req.method==='POST'){
   let body
   try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
   const sql=timelineDatabase()
   if(!await saveProfileDetails(sql,account.id,body))return res.status(400).json({error:'Invalid details, website or featured photo.'})
   return res.status(200).json({details:await getProfileDetails(sql,account.id,account.id)})
  }
  if(req.query?.view==='details'&&req.method==='GET'){
   const sql=timelineDatabase(),details=await getProfileDetails(sql,account.id,target)
   if(!details)return res.status(404).json({error:'Profile unavailable or private.'})
   return res.status(200).json({details,...(target===account.id?{photos:await ownPhotoChoices(sql,account.id)}:{})})
  }
  if(req.query?.view==='pin'&&req.method==='POST'){
   let body
   try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
   if(!await setPin(timelineDatabase(),account.id,body?.id))return res.status(403).json({error:'Only your own public posts may be pinned.'})
   return res.status(200).json({ok:true})
  }
  if(req.query?.view==='visibility'&&req.method==='POST'){
   let body
   try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
   if(!validAudience(body?.audience))return res.status(400).json({error:'Invalid audience.'})
   await setProfileAudience(timelineDatabase(),account.id,body.audience)
   return res.status(200).json({audience:body.audience})
  }
  if(req.query?.view==='info'||target!==account.id){
   const profile=await profileAccess(timelineDatabase(),account.id,target)
   if(!profile)return res.status(404).json({error:'Profile unavailable or private.'})
   if(req.query?.view==='info'&&req.method==='GET')return res.status(200).json({profile:{...profile,details:await getProfileDetails(timelineDatabase(),account.id,target)}})
  }
  if(kind===undefined&&req.method==='GET'){
   const raw=req.query?.cursor,cursor=raw===undefined?null:parseTimelineCursor(raw)
   if(raw!==undefined&&!cursor)return res.status(400).json({error:'Invalid timeline cursor.'})
   const sql=timelineDatabase(),page=await listMemberTimeline(sql,target,cursor)
   return res.status(200).json({...page,...(!cursor?{pinned:await getPin(sql,target)}:{})})
  }
  if(!artworkSpec(kind))return res.status(400).json({error:'Invalid artwork type.'})
  if(req.method==='GET'){
   const bytes=await getArtwork(target,kind)
   res.setHeader('Content-Type','image/jpeg')
   return res.status(200).send(bytes)
  }
  if(req.method==='DELETE'){await deleteArtwork(account.id,kind);return res.status(200).json({ok:true})}
  let body
  try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid upload.'})}
  const bytes=decodeArtwork(kind,body?.image)
  if(!bytes)return res.status(400).json({error:'Artwork is invalid or exceeds its size limit.'})
  await putArtwork(account.id,kind,bytes)
  return res.status(200).json({ok:true})
 }catch(e){
  if(e?.name==='NoSuchKey'||e?.$metadata?.httpStatusCode===404)return res.status(404).json({error:'Artwork not found.'})
  if(['STORAGE_NOT_CONFIGURED','DATABASE_NOT_CONFIGURED'].includes(e?.code))return res.status(503).json({error:'Profile service is not configured.'})
  console.error('Profile API error',e?.code||e?.name||'unknown')
  return res.status(500).json({error:'Profile request failed.'})
 }
}
