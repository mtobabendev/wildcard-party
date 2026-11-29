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
  if(kind===undefined&&req.method==='GET'){
   const raw=req.query?.cursor,cursor=raw===undefined?null:parseTimelineCursor(raw)
   if(raw!==undefined&&!cursor)return res.status(400).json({error:'Invalid timeline cursor.'})
   return res.status(200).json(await listMemberTimeline(timelineDatabase(),account.id,cursor))
  }
  if(!artworkSpec(kind))return res.status(400).json({error:'Invalid artwork type.'})
  if(req.method==='GET'){
   const bytes=await getArtwork(account.id,kind)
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
