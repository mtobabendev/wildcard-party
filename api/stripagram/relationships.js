import {currentAccount,sameOrigin} from '../../lib/auth-db.js'
import {relationshipPatch} from '../../lib/stripagram-relationships-model.js'
import {readStripagramRelationships,writeStripagramRelationship} from '../../lib/stripagram-relationships.js'

export function createStripagramRelationshipsHandler({account=currentAccount,read=readStripagramRelationships,write=writeStripagramRelationship}={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff')
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})}
  if(req.method==='POST'&&(!req.headers?.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
  let patch
  if(req.method==='POST'){
   try{patch=relationshipPatch(typeof req.body==='string'?JSON.parse(req.body):req.body)}catch{}
   if(!patch)return res.status(400).json({error:'Invalid creator preference.'})
  }
  try{
   const user=await account(req)
   if(!user)return res.status(401).json({error:'Sign in to manage your follows.'})
   if(req.method==='GET')return res.status(200).json({relationships:await read(user.id)})
   const result=await write(user.id,patch)
   if(result.error)return res.status(result.error).json({error:'Preference unavailable. Refresh and try again.'})
   return res.status(200).json(result)
  }catch(error){console.error('Strip-A-Gram relationships unavailable',error?.code||error?.name);return res.status(503).json({error:'Follow settings are temporarily unavailable.'})}
 }
}
export default createStripagramRelationshipsHandler()
