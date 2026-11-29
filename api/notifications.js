import {currentAccount,sameOrigin} from '../lib/auth-db.js'
import {notificationDatabase,listNotifications,notificationPreferences,savePreferences,markNotifications,validNoticeId,validPreferences} from '../lib/notifications.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})}
 if(req.method==='POST'&&(!req.headers.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
 try{
  const account=await currentAccount(req)
  if(!account)return res.status(401).json({error:'Sign in required.'})
  const sql=notificationDatabase(),actor=account.id
  if(req.method==='POST'){
   let body
   try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
   if(body?.action==='read'&&validNoticeId(body.id)){if(!await markNotifications(sql,actor,body.id))return res.status(404).json({error:'Notification unavailable.'})}
   else if(body?.action==='readAll')await markNotifications(sql,actor)
   else if(body?.action==='preferences'&&validPreferences(body.preferences))await savePreferences(sql,actor,body.preferences)
   else return res.status(400).json({error:'Invalid notification action.'})
  }
  const [notifications,preferences]=await Promise.all([listNotifications(sql,actor),notificationPreferences(sql,actor)])
  return res.status(200).json({notifications,preferences,unreadCount:notifications.filter(n=>!n.read).length})
 }catch(e){
  if(['42P01','42703','3F000','42501','DATABASE_NOT_CONFIGURED'].includes(e?.code))return res.status(503).json({error:'Notifications are not enabled yet.'})
  console.error('Notification API error',e?.code||'unknown')
  return res.status(500).json({error:'Notifications unavailable.'})
 }
}
