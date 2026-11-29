import {isOwner} from './penny-owner.js'
import {controlDatabase,dashboard,ownerAction,submitReport} from './party-control.js'
export function createControlHandler({currentAccount,sameOrigin,env=process.env,database=controlDatabase,read=dashboard,act=ownerAction,report=submitReport}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff')
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})}
  if(!sameOrigin(req)||(req.method==='POST'&&!req.headers.origin))return res.status(403).json({error:'Origin check failed.'})
  try{
   const account=await currentAccount(req)
   if(!account)return res.status(401).json({error:'Sign in required.'})
   const owner=isOwner(account,env)
   if(req.method==='GET'&&req.query?.view==='status')return res.status(200).json({owner,ready:owner&&env.VERCEL_ENV==='production'})
   let b=null
   if(req.method==='POST'){try{b=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}}
   if(req.method==='POST'&&b?.action==='report'){
    if(env.VERCEL_ENV!=='production')return res.status(503).json({error:'Reporting is enabled in production only.'})
    return await report(database(),account.id,b.kind,b.target,b.reason)?res.status(201).json({ok:true}):res.status(409).json({error:'Report unavailable, already submitted or daily limit reached.'})
   }
   if(!owner)return res.status(403).json({error:'Owner authorization required.'})
   if(env.VERCEL_ENV!=='production')return res.status(503).json({error:'Owner Control is production-only.'})
   if(req.method==='GET'){
    const q=req.query?.q??''
    if(typeof q!=='string'||q.length>60)return res.status(400).json({error:'Invalid search.'})
    return res.status(200).json(await read(database(),q.trim()))
   }
   return await act(database(),account.id,b?.action,b?.target,b?.reason)?res.status(200).json({ok:true}):res.status(409).json({error:'Action unavailable or already applied.'})
  }catch(e){
   console.error('Party Control error',e?.code||'unknown')
   return res.status(503).json({error:'Party Control unavailable.'})
  }
 }
}
