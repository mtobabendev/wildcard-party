import {currentAccount,sameOrigin} from '../../lib/auth-db.js'
import {canManageCreators} from '../../lib/creator-admin.js'
import {hasCreatorAccess} from '../../lib/creator-subscriptions.js'
import {validArea} from '../../lib/afterhours-access.js'
import {rtcConfiguration} from '../../lib/rtc-signaling.js'
import {normalizeLiveAction} from '../../lib/live-broadcast-model.js'
import {listLiveRooms,startLiveRoom,updateLiveRoom} from '../../lib/live-broadcast-store.js'
const PUBLIC_ORIGINS=new Set(['https://wildcarddev.com','https://www.wildcarddev.com'])
export function createLiveHandler({account=currentAccount,manager=canManageCreators,grant=hasCreatorAccess,list=listLiveRooms,start=startLiveRoom,update=updateLiveRoom}={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Vary','Origin')
  try{
   if(req.method==='GET'){
    const area=req.query?.area===undefined?null:validArea(req.query.area)
    if(req.query?.area!==undefined&&!area)return res.status(400).json({error:'Invalid creator.'})
    if(req.query?.session!=='1'){
     if(PUBLIC_ORIGINS.has(req.headers?.origin))res.setHeader('Access-Control-Allow-Origin',req.headers.origin)
     return res.status(200).json({rooms:await list(area)})
    }
    if(!area)return res.status(400).json({error:'Choose a creator.'})
    const user=await account(req)
    if(!user)return res.status(401).json({error:'Sign in to WildCard Messenger.'})
    const canHost=await manager(user,process.env)
    const canWatch=canHost||await grant(user.id,area)
    return res.status(200).json({canHost,canWatch,rooms:await list(area,canWatch)})
   }
   if(req.method!=='POST')return res.status(405).json({error:'Method not allowed.'})
   if(!req.headers?.origin||!sameOrigin(req))return res.status(403).json({error:'Origin check failed.'})
   const user=await account(req)
   if(!user)return res.status(401).json({error:'Sign in to WildCard Messenger.'})
   let raw
   try{raw=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid JSON.'})}
   const action=normalizeLiveAction(raw)
   if(!action)return res.status(400).json({error:'Invalid broadcast request.'})
   if(!['leave','end'].includes(action.action)){
    const host=await manager(user,process.env)
    if(!action.peerId&&!host)return res.status(403).json({error:'Creator manager required.'})
    if(action.peerId&&!host&&!await grant(user.id,action.area))return res.status(403).json({error:'Approved creator subscription required.'})
   }
   const result=await (action.action==='start'?start:update)(user,action)
   if(result.error)return res.status(result.status||400).json({error:result.error})
   return res.status(200).json({...result,...(result.snapshot?{configuration:rtcConfiguration(user.id)}:{})})
  }catch(error){
   console.error('live broadcast request failed',error?.code||error?.name)
   return res.status(503).json({error:'Live broadcast service unavailable.'})
  }
 }
}
export default createLiveHandler()
