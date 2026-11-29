import {currentAccount,sameOrigin} from '../lib/auth-db.js'
import {validPostId} from '../lib/post-engagement.js'
import {restrictedDatabase,listRestricted,createRestricted,editRestricted,deleteRestricted,restrictedAudience,restrictedBody} from '../lib/restricted-posts.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 if(!['GET','POST','PATCH','DELETE'].includes(req.method)){res.setHeader('Allow','GET, POST, PATCH, DELETE');return res.status(405).json({error:'Method not allowed.'})}
 if(req.method!=='GET'&&(!req.headers.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
 try{
  const account=await currentAccount(req)
  if(!account)return res.status(401).json({error:'Sign in required.'})
  const sql=restrictedDatabase()
  if(req.method==='GET'){
   const id=req.query?.post
   if(id!==undefined&&!validPostId(id))return res.status(400).json({error:'Invalid post link.'})
   const posts=await listRestricted(sql,account.id,{id:id||null})
   if(id&&!posts.length)return res.status(404).json({error:'Post unavailable.'})
   return res.status(200).json({posts})
  }
  let body
  try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
  if(req.method!=='POST'&&!validPostId(body?.id))return res.status(400).json({error:'Invalid post.'})
  if(req.method==='DELETE'){
   if(!await deleteRestricted(sql,account.id,body.id))return res.status(404).json({error:'Post unavailable.'})
   return res.status(200).json({ok:true})
  }
  if(!restrictedAudience(body?.audience)||!restrictedBody(body?.body))return res.status(400).json({error:'Choose a restricted audience and enter 1–2000 characters.'})
  if(req.method==='POST'){const id=await createRestricted(sql,account.id,body.body,body.audience);return res.status(201).json({id})}
  if(!await editRestricted(sql,account.id,body.id,body.body,body.audience))return res.status(404).json({error:'Post unavailable.'})
  return res.status(200).json({ok:true})
 }catch(e){
  if(['42P01','3F000','42501','DATABASE_NOT_CONFIGURED'].includes(e?.code))return res.status(503).json({error:'Restricted posts are not enabled on this database yet.'})
  console.error('Restricted post request failed',e?.code||'unknown')
  return res.status(500).json({error:'Restricted post request failed.'})
 }
}
