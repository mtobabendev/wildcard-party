import { currentAccount, databaseNotConfigured, sameOrigin } from '../../lib/auth-db.js'
import { hasAreaGrant, validArea } from '../../lib/afterhours-access.js'
import { isOwner } from '../../lib/penny-owner.js'
import { canManageCreators } from '../../lib/creator-admin.js'
import { subscriptionFor, changeCreatorSubscription, normalizeSubscriptionAction } from '../../lib/creator-subscriptions.js'
import { ensureCommsSchema } from '../../lib/comms-db.js'

export function createAccessHandler({
 getAccount=currentAccount, hasGrant=hasAreaGrant, ownerCheck=canManageCreators,
 getSubscription=subscriptionFor,
 changeSubscription=async (...args)=>{await ensureCommsSchema();return changeCreatorSubscription(...args)},
 originCheck=sameOrigin, env=process.env,
}={}) {
 return async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(!['GET','POST'].includes(req.method)){
   res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})
  }
  const area=validArea(req.query?.area)
  if(!area)return res.status(400).json({error:'Invalid area.'})
  let action
  if(req.method==='POST'){
   if(!req.headers?.origin||!originCheck(req))return res.status(403).json({error:'Origin check failed.'})
   try{action=normalizeSubscriptionAction(typeof req.body==='string'?JSON.parse(req.body):req.body)}catch{}
   if(!action)return res.status(400).json({error:'Invalid subscription action.'})
  }
  try{
   const account=await getAccount(req)
   if(!account)return res.status(401).json({allowed:false,reason:'login'})
   const creatorAdmin=await ownerCheck(account,env)
   if(creatorAdmin)return res.status(200).json({allowed:true,area,handle:account.handle,owner:isOwner(account,env),creatorAdmin,subscribed:false,followups:false})
   const grant=await hasGrant(account.id,area)
   if(!grant&&action?.action!=='unsubscribe')return res.status(403).json({allowed:false,reason:'not-approved'})
   const sub=action?await changeSubscription(account.id,area,action):await getSubscription(account.id,area)
   if(!sub&&action)return res.status(409).json({error:'Subscription could not be changed.'})
   const allowed=grant&&sub?.active===true
   return res.status(action||allowed?200:403).json({allowed,area,handle:account.handle,owner:false,creatorAdmin:false,
    subscribed:sub?.active===true,followups:sub?.followups===true,...(!allowed?{reason:grant?'subscription-required':'not-approved'}:{})})
  }catch(error){
   if(databaseNotConfigured(error))return res.status(503).json({error:'Membership database unavailable.'})
   console.error('after hours access failed',error?.code||error?.name)
   return res.status(503).json({error:'Access could not be verified.'})
  }
 }
}
export default createAccessHandler()
