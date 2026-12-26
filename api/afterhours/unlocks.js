import {currentAccount,sameOrigin} from '../../lib/auth-db.js'
import {canManageCreators} from '../../lib/creator-admin.js'
import {validArea,validAccountId} from '../../lib/afterhours-access.js'
import {hasCreatorAccess} from '../../lib/creator-subscriptions.js'
import {openWalletStore} from '../../lib/pny-wallet-store.js'
import {contentIds,allocatePrice,quoteContent,settleContent,setContentPrices,priceItems,collectionItems} from '../../lib/pny-content.js'

export function createUnlockHandler({authenticate=currentAccount,manages=canManageCreators,granted=hasCreatorAccess,
 openStore=openWalletStore,getItems=priceItems,setPrices=setContentPrices,collection=collectionItems}={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Method not allowed.'})
  if(req.method==='POST'&&(!req.headers?.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
  try{
   const account=await authenticate(req)
   if(!account)return res.status(401).json({error:'Sign in to WildCard Messenger.'})
   if(req.method==='GET'){
    const store=await openStore(),current=await store.get(account.id),owned=new Set(await store.ownedContent(account.id))
    return res.status(200).json({accountId:account.id,version:current.version,balance:current.state.balance,
      ...(req.query?.collection==='1'?{items:await collection(account.id,owned)}:{owned:[...owned]})})
   }
   let body
   try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid JSON.'})}
   const area=validArea(body?.area),ids=contentIds(body?.ids)
   if(!area||!ids)return res.status(400).json({error:'Invalid content selection.'})
   if(body.action==='price'){
    if(!await manages(account,process.env))return res.status(403).json({error:'Creator manager required.'})
    const items=allocatePrice(ids,body.total)
    if(!items)return res.status(400).json({error:'Use a whole price of zero, or at least 1 PNY per item.'})
    if(!await setPrices(area,items))return res.status(404).json({error:'Content changed. Refresh.'})
    return res.status(200).json({items})
   }
   if(body.action!=='unlock'||body.accountId!==account.id||!validAccountId(body.requestId)||
     !Number.isSafeInteger(body.version)||body.version<0||!Number.isSafeInteger(body.cost)||body.cost<=0)
     return res.status(400).json({error:'Invalid purchase request. Refresh your wallet.'})
   if(!await granted(account.id,area))return res.status(403).json({error:'Owner-approved membership is required.'})
   const store=await openStore(),current=await store.get(account.id)
   const snapshot=row=>({accountId:account.id,version:row.version,balance:row.state.balance,owned:[]})
   const reply=async(extra={})=>res.status(200).json({...snapshot(await store.get(account.id)),owned:await store.ownedContent(account.id),...extra})
   const prior=await store.find(account.id,body.requestId)
   const same=receipt=>receipt?.action?.game==='content-unlock'&&receipt.action.area===area&&receipt.action.cost===body.cost&&
     JSON.stringify(receipt.action.ids)===JSON.stringify(ids)
   if(prior)return same(prior)?reply({replayed:true}):res.status(409).json({error:'Request ID already used.'})
   const owned=new Set(await store.ownedContent(account.id))
   if(ids.every(id=>owned.has(id)))return reply({alreadyOwned:true})
   if(current.version!==body.version)return res.status(409).json({error:'Wallet changed. Refresh before unlocking.'})
   const quote=quoteContent(await getItems(area,ids),ids,owned)
   if(!quote||quote.cost!==body.cost)return res.status(409).json({error:'Price or collection changed. Refresh before unlocking.'})
   const state=settleContent(current.state,quote.cost)
   if(!state)return res.status(422).json({error:'Not enough PNY. Earn more in the casino.'})
   const action={game:'content-unlock',area,ids,cost:quote.cost}
   const result={mediaIds:quote.items.map(x=>x.id),cost:quote.cost,balance:state.balance}
   const commit=await store.commitContent(account.id,current.version,body.requestId,action,result,state,quote.items)
   if(!commit){
    const duplicate=await store.find(account.id,body.requestId)
    if(same(duplicate))return reply({replayed:true})
    return res.status(409).json({error:'Wallet, price or access changed. Refresh before unlocking.'})
   }
   return reply()
  }catch(error){console.error('PNY unlock failed',error?.code||error?.name);return res.status(503).json({error:'Unlock service unavailable. Refresh before retrying.'})}
 }
}
export default createUnlockHandler()

