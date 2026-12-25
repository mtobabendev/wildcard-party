import {makeGrid,settleSpin,applySpin} from './pny-slots-engine.js'
import {rollPair,applyCrapsRoll} from './pny-craps-engine.js'
import {applyTableRoll,validTableAction,readTable} from './pny-table-engine.js'

const ORIGINS=new Set(['https://www.wildcarddev.com','https://wildcarddev.com','https://party.wildcarddev.com'])
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STAKES=[10,25,50,100]
const AREAS=new Set(['penny','kandy','ashley','lucy','erica'])
const SURFACES=new Set(['afterhours','stripagram'])
export const unlockKey=a=>a.surface+'/'+a.area+'/'+a.postId
const validUnlock=a=>Object.keys(a).length===5&&SURFACES.has(a.surface)&&AREAS.has(a.area)&&typeof a.postId==='string'&&UUID.test(a.postId)&&Number.isSafeInteger(a.price)&&a.price>0&&a.price<=1000000
export function unlockPost(state,action,price){
 if(!validUnlock(action)||price!==action.price)throw new RangeError('Post price changed or is unavailable. Reload the post.')
 const key=unlockKey(action)
 if(Object.hasOwn(state.unlocks??{},key))return {state,result:{unlocked:key,price:0,alreadyUnlocked:true}}
 if(state.balance<price)throw new RangeError('Not enough free PNY for this unlock.')
 const balance=state.balance-price
 return {state:{...state,balance,unlocks:{...state.unlocks,[key]:true},history:[{game:'Post unlock',time:Date.now(),wager:price,payout:0,balance,post:key},...state.history].slice(0,30)},result:{unlocked:key,price}}
}
const versionOk=n=>Number.isInteger(n)&&n>=0&&n<2147483647
function validAction(a){
 if(!a||typeof a!=='object'||Array.isArray(a))return false
 if(a.game==='unlock-post')return validUnlock(a)
 if(a.game==='craps-table')return validTableAction(a)
 if(!STAKES.includes(a.bet))return false
 if(a.game==='slots')return Object.keys(a).length===3&&[1,5,10].includes(a.lines)
 if(a.game==='craps')return Object.keys(a).length===3&&['pass','dont-pass'].includes(a.side)
 return false
}
function sameAction(a,b){
 if(a.game==='unlock-post'||b.game==='unlock-post')return a.game===b.game&&unlockKey(a)===unlockKey(b)&&a.price===b.price
 if(a.game==='craps-table'||b.game==='craps-table')return a.game===b.game&&a.add.length===b.add.length&&a.remove.length===b.remove.length&&a.add.every((x,i)=>x.spot===b.add[i].spot&&x.stake===b.add[i].stake)&&a.remove.every((x,i)=>x===b.remove[i])
 return a.game===b.game&&a.bet===b.bet&&a.lines===b.lines&&a.side===b.side
}
export function playAction(state,action,random){
 if(!validAction(action)||action.game==='unlock-post')throw new RangeError('Invalid game or stake.')
 if(action.game==='slots'){
  const grid=makeGrid(random),result=settleSpin(grid,action.bet,action.lines)
  return {state:applySpin(state,result),result:{...result,grid}}
 }
 if(action.game==='craps-table'){const updated=applyTableRoll(state,action,rollPair(random));return {state:updated.wallet,result:updated.result}}
 if(state.crapsTable&&(readTable(state).point!==null||readTable(state).bets.length))throw new RangeError('Use the expanded table to finish your held wagers.')
 const updated=applyCrapsRoll(state,{side:action.side,bet:action.bet},rollPair(random))
 const {crapsTable,...legacy}=updated.wallet
 return {state:legacy,result:updated.result}
}
export function createWalletHandler({getAccount,openStore,random,getUnlockPrice=async()=>null}){
 return async(req,res)=>{
  const origin=req.headers?.origin
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Vary','Origin')
  // Same-origin browser GETs omit Origin; reject cross-site requests and all originless writes.
  const localRead=req.method==='GET'&&!origin&&req.headers?.['sec-fetch-site']==='same-origin'
  if(!ORIGINS.has(origin)&&!localRead)return res.status(403).json({error:'Origin not allowed.'})
  if(origin)res.setHeader('Access-Control-Allow-Origin',origin)
  res.setHeader('Access-Control-Allow-Credentials','true')
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers','Content-Type')
  if(req.method==='OPTIONS')return res.status(204).end()
  if(!['GET','POST'].includes(req.method))return res.status(405).json({error:'Method not allowed.'})
  try{
   const account=await getAccount(req)
   if(!account)return res.status(401).json({error:'Sign in to WildCard Party first.'})
   const store=await openStore()
   const snapshot=row=>({account:{id:account.id,handle:account.handle},version:row.version,wallet:row.state})
   if(req.method==='GET'){
    const q=req.query??{}
    if(Object.keys(q).some(k=>!['export','after','through','accountId'].includes(k)))return res.status(400).json({error:'Invalid query.'})
    if(q.export==='1'){
     if(q.accountId!==account.id)return res.status(409).json({error:'Account changed. Reconnect.'})
     const after=Number(q.after),through=Number(q.through)
     if(!versionOk(after)||!versionOk(through)||after>through)return res.status(400).json({error:'Invalid export range.'})
     const rows=await store.page(account.id,after,through)
     return res.status(200).json({rows,next:rows.length===100?rows.at(-1).version:null})
    }
    return res.status(200).json(snapshot(await store.get(account.id)))
   }
   if(!String(req.headers?.['content-type']||'').toLowerCase().startsWith('application/json'))return res.status(415).json({error:'JSON required.'})
   let body
   try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid JSON.'})}
   if(!body||Object.keys(body).length!==4||typeof body.requestId!=='string'||!UUID.test(body.requestId)||!versionOk(body.version)||!validAction(body.action)||typeof body.accountId!=='string')
    return res.status(400).json({error:'Invalid action.'})
   if(body.accountId!==account.id)return res.status(409).json({error:'Account changed. Reconnect.'})
   const {requestId,version,action}=body
   const current=await store.get(account.id)
   const prior=await store.find(account.id,requestId)
   if(prior){
    if(!sameAction(prior.action,action))return res.status(409).json({error:'Request ID already used.'})
    return res.status(200).json({...snapshot(await store.get(account.id)),result:prior.result,replayed:true})
   }
   if(action.game==='unlock-post'&&Object.hasOwn(current.state.unlocks??{},unlockKey(action)))return res.status(200).json({...snapshot(current),result:{unlocked:unlockKey(action),price:0,alreadyUnlocked:true}})
   if(current.version!==version)return res.status(409).json({error:'Wallet changed. Refresh before playing again.'})
   let played
   try{played=action.game==='unlock-post'?unlockPost(current.state,action,await getUnlockPrice(account,action)):playAction(current.state,action,random)}catch(e){
    if(e instanceof RangeError)return res.status(422).json({error:e.message})
    throw e
   }
   const committed=await store.commit(account.id,version,requestId,action,played.result,played.state)
   if(!committed){
    const duplicate=await store.find(account.id,requestId)
    if(duplicate&&sameAction(duplicate.action,action))return res.status(200).json({...snapshot(await store.get(account.id)),result:duplicate.result,replayed:true})
    return res.status(409).json({error:'Wallet changed. Refresh before playing again.'})
   }
   return res.status(200).json({...snapshot(committed),result:committed.result})
  }catch{
   return res.status(503).json({error:'Account wallet unavailable. No local wallet changes were made. Refresh before playing again.'})
  }
 }
}
