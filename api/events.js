import {currentAccount,sameOrigin} from '../lib/auth-db.js'
import {validPostId} from '../lib/post-engagement.js'
import {eventDatabase,listEvents,eventWards,createEvent,changeEvent} from '../lib/party-events.js'
import {calendarEntry} from '../lib/event-calendar.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff')
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed.'})}
 if(req.method==='POST'&&(!req.headers.origin||!sameOrigin(req)))return res.status(403).json({error:'Origin check failed.'})
 try{
  const account=await currentAccount(req);if(!account)return res.status(401).json({error:'Sign in required.'})
  const sql=eventDatabase(),actor=account.id
  if(req.method==='GET'){
   const {mode='all',calendar}=req.query||{}
   if(calendar!==undefined){
    if(!validPostId(calendar))return res.status(400).json({error:'Invalid event.'})
    const [e]=await listEvents(sql,actor,'all',calendar)
    if(!e)return res.status(404).json({error:'Event unavailable.'})
    res.setHeader('Content-Type','text/calendar; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="wildcard-event.ics"')
    return res.status(200).send(calendarEntry(e))
   }
   if(!['all','mine','invited'].includes(mode))return res.status(400).json({error:'Invalid event filter.'})
   return res.status(200).json({events:await listEvents(sql,actor,mode),wards:await eventWards(sql,actor)})
  }
  let b;try{b=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return res.status(400).json({error:'Invalid request.'})}
  if(b?.action==='create'){const id=await createEvent(sql,actor,b);return id?res.status(201).json({id}):res.status(400).json({error:'Invalid event, no Ward access or creation limit reached.'})}
  if(!await changeEvent(sql,actor,b?.action,b?.id,b))return res.status(403).json({error:'Event action unavailable or not permitted.'})
  return res.status(200).json({ok:true})
 }catch(e){if(e?.code==='P0001')return res.status(403).json({error:'Publishing restricted.'});console.error('Party events error',e?.code||'unknown');return res.status(503).json({error:'Events unavailable.'})}
}
