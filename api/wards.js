import {currentAccount,sameOrigin} from '../lib/auth-db.js'
import {validPostId} from '../lib/post-engagement.js'
import {wardDatabase,listWards,wardDetail,createWard,editWard,changeMembership,createWardPost,deleteWardPost} from '../lib/wards.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})}
 if(req.method==='POST'&&(!req.headers.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
 try{
  const account=await currentAccount(req)
  if(!account)return res.status(401).json({error:'Sign in required.'})
  const sql=wardDatabase(),actor=account.id
  if(req.method==='GET'){
   const id=req.query?.ward
   if(id===undefined)return res.status(200).json({wards:await listWards(sql,actor)})
   if(!validPostId(id))return res.status(400).json({error:'Invalid Ward.'})
   const ward=await wardDetail(sql,actor,id)
   return ward?res.status(200).json({ward}):res.status(404).json({error:'Ward unavailable.'})
  }
  let b
  try{b=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
  if(b?.action==='create'){
   const id=await createWard(sql,actor,b)
   return id?res.status(201).json({id}):res.status(400).json({error:'Invalid Ward details or creation limit reached.'})
  }
  if(!validPostId(b?.wardId))return res.status(400).json({error:'Invalid Ward.'})
  let ok=false
  if(b.action==='edit')ok=await editWard(sql,actor,b.wardId,b)
  else if(b.action==='post')ok=await createWardPost(sql,actor,b.wardId,b.body)
  else if(b.action==='deletePost')ok=await deleteWardPost(sql,actor,b.wardId,b.postId)
  else if(['join','leave','approve','decline','remove','role'].includes(b.action))ok=await changeMembership(sql,actor,b.wardId,b.action,b.targetId,b.role)
  if(!ok)return res.status(403).json({error:'Action unavailable, invalid or not permitted.'})
  return res.status(200).json({ok:true})
 }catch(e){
  if(e?.code==='23505')return res.status(409).json({error:'That Ward name already exists.'})
  if(['42P01','3F000','42501','DATABASE_NOT_CONFIGURED'].includes(e?.code))return res.status(503).json({error:'Wards are not enabled on this database yet.'})
  console.error('Ward API error',e?.code||'unknown')
  return res.status(500).json({error:'Ward request failed.'})
 }
}
