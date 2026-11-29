import {useEffect,useRef,useState} from 'react'
import './notifications.css'
const descriptions={request:'sent you a friend request.',accepted:'accepted your friend request.',reaction:'reacted to your post.',comment:'commented on your post.',reply:'replied to your comment.'}
const options=[['friends','Friend requests and acceptances'],['reactions','Post reactions'],['comments','Post comments and replies']]
export default function NotificationInbox({onCount,onClose,onNavigate}){
 const [items,setItems]=useState([]),[preferences,setPreferences]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState('')
 const controller=useRef(null)
 async function load(body=null){
  controller.current?.abort();const c=new AbortController();controller.current=c
  setBusy(true);setError('')
  try{
   const response=await fetch('/api/notifications',{signal:c.signal,...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
   const p=await response.json()
   if(!response.ok)throw new Error(p.error||'Notifications unavailable.')
   if(c.signal.aborted)return false
   setItems(p.notifications);setPreferences(p.preferences);onCount(p.unreadCount);return true
  }catch(e){if(!c.signal.aborted)setError(e.message);return false}
  finally{if(!c.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{load();return()=>controller.current?.abort()},[])
 async function visit(n){if(busy)return;if(n.read||await load({action:'read',id:n.id}))onNavigate(n)}
 return <aside className="panel party-notification-inbox" aria-label="Notifications">
  <header><h2>Notifications</h2><button type="button" onClick={onClose} aria-label="Close notifications">×</button></header>
  <div className="party-notification-actions"><button type="button" disabled={busy} onClick={()=>load()}>Refresh</button><button type="button" disabled={busy||!items.some(n=>!n.read)} onClick={()=>load({action:'readAll'})}>Mark all read</button></div>
  {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Updating notifications…</p>}
  {!busy&&!error&&!items.length&&<p>No notifications yet.</p>}
  <div className="party-notification-items">{items.map(n=><article key={n.id} className={n.read?'':'party-notification-new'}>
   <button type="button" disabled={busy} onClick={()=>visit(n)}><strong>{n.actorName}</strong> {descriptions[n.kind]}<small>{new Date(n.createdAt).toLocaleString()} · {n.read?'Read':'Unread'}</small></button>
   {!n.read&&<button type="button" disabled={busy} onClick={()=>load({action:'read',id:n.id})}>Mark read</button>}
  </article>)}</div>
  {preferences&&<details><summary>Notification preferences</summary>{options.map(([k,label])=><label key={k}><input type="checkbox" checked={preferences[k]} disabled={busy} onChange={e=>load({action:'preferences',preferences:{...preferences,[k]:e.target.checked}})}/> {label}</label>)}<small>In-app only. No push alerts or emails. Up to 100 recent events.</small></details>}
 </aside>
}
