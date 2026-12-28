import {currentAccount,sameOrigin} from '../../lib/auth-db.js'
import {canManageCreators} from '../../lib/creator-admin.js'
import {hasCreatorAccess} from '../../lib/creator-subscriptions.js'
import {readStripagram} from '../../lib/creator-content.js'
import {stripagramPostRef,isPublicStripagramPost,engagementAction} from '../../lib/stripagram-engagement-model.js'
import {readStripagramEngagement,writeStripagramEngagement} from '../../lib/stripagram-engagement.js'
export function createStripagramEngagementHandler({account=currentAccount,owner=canManageCreators,grant=hasCreatorAccess,catalog=readStripagram,read=readStripagramEngagement,write=writeStripagramEngagement}={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff')
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})}
  if(req.method==='POST'&&(!req.headers?.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
  const ref=stripagramPostRef(req.query?.area,req.query?.postId)
  if(!ref)return res.status(400).json({error:'Invalid post.'})
  let action=null
  if(req.method==='POST'){
   try{action=engagementAction(typeof req.body==='string'?JSON.parse(req.body):req.body)}catch{}
   if(!action)return res.status(400).json({error:'Invalid interaction.'})
  }
  try{
   const user=await account(req)
   if(!user)return res.status(401).json({error:'Sign in to save interactions.'})
   const moderator=await owner(user,process.env)
   if(!isPublicStripagramPost(ref.area,ref.id)){
    if(!moderator&&!await grant(user.id,ref.area))return res.status(404).json({error:'Post unavailable.'})
    const result=await catalog(ref.area)
    if(!result?.content?.posts?.some(p=>p.id===ref.id))return res.status(404).json({error:'Post unavailable.'})
   }
   if(req.method==='GET')return res.status(200).json(await read(user.id,ref,moderator))
   const result=await write(user.id,ref,action,moderator)
   if(result.error)return res.status(result.error).json({error:result.error===429?'Too many comments. Try again shortly.':result.error===409?'Comment changed. Try again.':'Comment unavailable.'})
   return res.status(200).json(result.engagement)
  }catch(error){console.error('Strip-A-Gram engagement unavailable',error?.code||error?.name);return res.status(503).json({error:'Saved interactions are unavailable. Try again.'})}
 }
}
export default createStripagramEngagementHandler()
