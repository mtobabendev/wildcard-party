import {currentAccount} from '../lib/auth-db.js'
import {validSearch,searchDatabase,searchParty,formatSearch} from '../lib/party-search.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Method not allowed.'})}
 try{
  const account=await currentAccount(req)
  if(!account)return res.status(401).json({error:'Sign in required.'})
  const {q,type='all'}=req.query||{}
  if(!validSearch(q,type))return res.status(400).json({error:'Search requires 2–60 characters and a valid filter.'})
  return res.status(200).json(formatSearch(await searchParty(searchDatabase(),account.id,q,type)))
 }catch(e){console.error('Party search error',e?.code||'unknown');return res.status(503).json({error:'Search unavailable.'})}
}
