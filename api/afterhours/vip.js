import {currentAccount,sameOrigin} from '../../lib/auth-db.js'
import {canManageCreators} from '../../lib/creator-admin.js'
import {hasCreatorAccess} from '../../lib/creator-subscriptions.js'
import {listAllPrivateMedia} from '../../lib/afterhours-media.js'
import {ownedContent} from '../../lib/pny-content.js'
import {normalizeVipAction,vipArea,vipId} from '../../lib/vip-channel-model.js'
import {vipDirectory,vipFeed,vipMutation} from '../../lib/vip-channel-store.js'

export function createVipHandler({account=currentAccount,manager=canManageCreators,grant=hasCreatorAccess,
 directory=vipDirectory,feed=vipFeed,mutate=vipMutation,catalog=listAllPrivateMedia,owned=ownedContent}={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Method not allowed.'})
  if(req.method==='POST'&&(!req.headers?.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
  try{
   const user=await account(req)
   if(!user)return res.status(401).json({error:'Sign in to WildCard Messenger.'})
   if(req.method==='GET'&&req.query?.area===undefined)return res.status(200).json({channels:await directory(user.id)})
   const canManage=await manager(user,process.env)
   if(req.method==='GET'){
    const area=vipArea(req.query?.area),before=req.query?.before
    if(!area||(before!==undefined&&!vipId(before)))return res.status(400).json({error:'Invalid channel or page.'})
    const snapshot=await feed(user.id,area,canManage,before??null)
    const hasAttachments=snapshot.posts.some(p=>p.media.length)
    const canAccessMedia=canManage||(hasAttachments&&await grant(user.id,area))
    const items=canAccessMedia&&(hasAttachments||canManage&&req.query?.catalog==='1')?await catalog(area):[]
    const unlocked=!canManage&&items.some(m=>m.pnyPrice>0)?await owned(user.id):new Set()
    const byId=new Map(items.map(m=>[m.id,m]))
    const media=m=>({id:m.id,type:m.type,pnyPrice:m.pnyPrice||0,unlocked:canManage||!m.pnyPrice||unlocked.has(m.id)})
    const posts=snapshot.posts.map(p=>({...p,attachmentCount:p.media.length,media:p.media.map(id=>byId.get(id)).filter(Boolean).map(media)}))
    return res.status(200).json({...snapshot,posts,canManage,canAccessMedia,
     ...(canManage&&req.query?.catalog==='1'?{catalog:items.map(m=>({...media(m),name:m.name}))}:{})})
   }
   let raw
   try{raw=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid JSON.'})}
   const a=normalizeVipAction(raw)
   if(!a)return res.status(400).json({error:'Invalid channel action.'})
   if(['publish','delete'].includes(a.action)&&!canManage)return res.status(403).json({error:'Creator manager required.'})
   if(a.action==='publish'&&a.media.length){
    const items=await catalog(a.area)
    if(!a.media.every(id=>items.some(m=>m.id===id&&/^(image|video|audio)\//.test(m.type))))return res.status(400).json({error:'Choose media from this creator’s existing catalog.'})
   }
   if(!await mutate(user.id,a,canManage))return res.status(403).json({error:'Action not permitted, unavailable, or rate limited.'})
   return res.status(200).json({ok:true})
  }catch(error){
   console.error('VIP channel request failed',error?.code||error?.name)
   return res.status(503).json({error:'VIP channel service unavailable.'})
  }
 }
}
export default createVipHandler()
