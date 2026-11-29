import {currentDeviceSession,sameOrigin,changeAccountPassword,validPassword} from '../lib/auth-db.js'
import {PENNYLINE_ID} from '../lib/pennyline.js'
import {settingsDatabase,listSessions,revokeSessions,exportPage,validExport} from '../lib/account-settings.js'
const attempts=new Map(),windowMs=10*60*1000
function allowPasswordAttempt(actor){
 const now=Date.now()
 for(const [id,v] of attempts)if(v.until<=now)attempts.delete(id)
 let v=attempts.get(actor)
 if(!v){if(attempts.size>=2000)return false;v={until:now+windowMs,count:0};attempts.set(actor,v)}
 return ++v.count<=5
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff')
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})}
 if(req.method==='POST'&&(!req.headers.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
 try{
  const session=await currentDeviceSession(req)
  if(!session||session.account===PENNYLINE_ID)return res.status(401).json({error:'Sign in required.'})
  const sql=settingsDatabase(),actor=session.account,current=session.id
  if(req.method==='GET')return res.status(200).json({sessions:await listSessions(sql,actor,current)})
  let b;try{b=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
  if(b?.action==='password'){
   if(!validPassword(b.currentPassword)||!validPassword(b.newPassword)||b.currentPassword===b.newPassword)return res.status(400).json({error:'Choose a different password of 10–128 characters.'})
   if(!allowPasswordAttempt(actor))return res.status(429).json({error:'Too many password attempts. Try again later.'})
   if(!await changeAccountPassword(sql,actor,current,b.currentPassword,b.newPassword))return res.status(403).json({error:'Password change unavailable. Check your current password.'})
   return res.status(200).json({ok:true})
  }
  if(b?.action==='revoke'||b?.action==='revokeOthers'){
   if(!await revokeSessions(sql,actor,current,b.action==='revokeOthers'?null:b.id??''))return res.status(403).json({error:'Session unavailable or current session selected.'})
   return res.status(200).json({ok:true})
  }
  if(b?.action==='export'){
   if(!validExport(b.section,b.offset))return res.status(400).json({error:'Invalid export selection.'})
   const page=await exportPage(sql,actor,b.section,b.offset)
   return res.status(200).json(page)
  }
  return res.status(400).json({error:'Unknown account action.'})
 }catch(e){console.error('Account settings error',e?.code||e?.name||'unknown');return res.status(503).json({error:'Account settings unavailable.'})}
}
