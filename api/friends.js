import { currentAccount, sameOrigin } from '../lib/auth-db.js'
import { friendDatabase, listFriends, changeFriend, validFriendTarget } from '../lib/friends-db.js'
export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store')
  if (!['GET','POST'].includes(req.method)) {res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})}
  if (req.method==='POST' && (!req.headers.origin || !sameOrigin(req))) return res.status(403).json({error:'Origin check failed.'})
  try {
    const account=await currentAccount(req)
    if (!account) return res.status(401).json({error:'Sign in required.'})
    const sql=friendDatabase()
    if(req.method==='GET') {
      const q=req.query?.q
      if(q!==undefined && (typeof q!=='string'||q.trim().length<2||q.trim().length>60)) return res.status(400).json({error:'Search requires 2–60 characters.'})
      return res.status(200).json(await listFriends(sql,account.id,q?.trim()||''))
    }
    let body
    try {body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
    if(!validFriendTarget(account.id,body?.targetId)||!['request','accept','decline','cancel','remove','block','unblock'].includes(body?.action)) return res.status(400).json({error:'Invalid friendship action.'})
    const changed=await changeFriend(sql,account.id,body.targetId,body.action)
    if(!changed)return res.status(409).json({error:'Relationship changed, member unavailable, or pending-request limit reached. Refresh and try again.'})
    return res.status(200).json({ok:true})
  }catch(error){
    if(['42P01','3F000','42501','DATABASE_NOT_CONFIGURED'].includes(error?.code))return res.status(503).json({error:'Friends is not enabled on this database yet.'})
    console.error('Friends API error',error?.code||'unknown')
    return res.status(500).json({error:'Friends could not complete that request.'})
  }
}
