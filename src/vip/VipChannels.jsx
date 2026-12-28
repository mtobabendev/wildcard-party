import {useCallback,useEffect,useRef,useState} from 'react'
import {VIP_AREAS,VIP_REACTIONS,vipArea,vipName} from '../../lib/vip-channel-model.js'
import './VipChannels.css'

const endpoint='/api/afterhours/vip'
const afterHours=area=>'https://www.wildcarddev.com/'+area+'/after-hours'
const isMedia=type=>/^(image|video|audio)\//.test(type)
async function request(url,options={}){
 const r=await fetch(url,{credentials:'same-origin',cache:'no-store',...options})
 const data=await r.json().catch(()=>({}))
 if(!r.ok)throw Object.assign(Error(data.error||'Request failed.'),{status:r.status})
 return data
}
const send=(url,body)=>request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
export const vipHref=area=>'/?app=messenger&view=vip'+(vipArea(area)?'&area='+area:'')
export function useVipDirectory(enabled){
 const [channels,setChannels]=useState([])
 useEffect(()=>{
  if(!enabled){setChannels([]);return}
  let stopped=false,timer,controller
  async function refresh(){
   if(stopped||document.hidden)return
   controller=new AbortController()
   const current=controller
   try{const data=await request(endpoint,{signal:current.signal});if(!stopped&&!current.signal.aborted)setChannels(data.channels||[])}
   catch(e){if(!stopped&&!current.signal.aborted&&e.status===401)setChannels([])}
   finally{if(!stopped&&controller===current&&!document.hidden)timer=setTimeout(refresh,30000)}
  }
  function visibility(){clearTimeout(timer);controller?.abort();controller=null;if(!document.hidden)refresh()}
  document.addEventListener('visibilitychange',visibility);refresh()
  return()=>{stopped=true;clearTimeout(timer);controller?.abort();document.removeEventListener('visibilitychange',visibility)}
 },[enabled])
 return channels
}
function AttachmentGallery({post,area,onUnlock}){
 const [index,setIndex]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const touch=useRef(null),items=post.media,selected=items[Math.min(index,items.length-1)]
 if(!post.attachmentCount)return null
 if(!items.length)return <div className="vip-media-locked"><span>🔒 {post.attachmentCount} private {post.attachmentCount===1?'attachment':'attachments'}</span><a href={afterHours(area)}>Open After Hours access</a></div>
 const src='/api/afterhours/media?id='+encodeURIComponent(selected.id)
 function move(delta){setIndex(i=>Math.max(0,Math.min(items.length-1,i+delta)));setError('')}
 async function unlock(){
  if(busy)return
  setBusy(true);setError('')
  try{
   const wallet=await request('/api/afterhours/unlocks')
   if(wallet.owned.includes(selected.id)){onUnlock();return}
   if(!window.confirm('Unlock this item for '+selected.pnyPrice+' free PennyCoins? Your balance is '+wallet.balance+' PNY.'))return
   await send('/api/afterhours/unlocks',{action:'unlock',area,ids:[selected.id],accountId:wallet.accountId,requestId:crypto.randomUUID(),version:wallet.version,cost:selected.pnyPrice})
   onUnlock()
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <section className="vip-gallery" aria-label="Channel attachments" onTouchStart={e=>{touch.current=[e.touches[0].clientX,e.touches[0].clientY]}} onTouchEnd={e=>{if(!touch.current)return;const dx=e.changedTouches[0].clientX-touch.current[0],dy=e.changedTouches[0].clientY-touch.current[1];if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.4)move(dx<0?1:-1);touch.current=null}}>
  {!selected.unlocked?<div className="vip-media-locked"><span>🔒 {selected.pnyPrice} PNY</span><button disabled={busy} onClick={unlock}>Unlock with PennyCoin</button><small>No real-money payment</small></div>
  :selected.type.startsWith('image/')?<img key={selected.id} src={src} alt="Creator attachment" loading="lazy"/>
  :selected.type.startsWith('video/')?<video key={selected.id} src={src} controls playsInline preload="none" aria-label="Creator video"/>
  :<audio key={selected.id} src={src} controls preload="none" aria-label="Creator audio"/>}
  {items.length>1&&<nav className="vip-gallery-nav" aria-label="Gallery navigation"><button onClick={()=>move(-1)} disabled={index<=0} aria-label="Previous attachment">‹</button><span>{Math.min(index+1,items.length)} / {items.length}</span><button onClick={()=>move(1)} disabled={index>=items.length-1} aria-label="Next attachment">›</button></nav>}
  {post.attachmentCount>items.length&&<small>Some attachments are no longer available.</small>}{error&&<p role="alert">{error}</p>}
 </section>
}
function VipPost({post,area,joined,manager,act,onSeen,refresh,busy}){
 const el=useRef(null),[reply,setReply]=useState(''),[open,setOpen]=useState(false)
 useEffect(()=>{
  if(!joined||post.read||!el.current||!('IntersectionObserver' in window))return
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!document.hidden){onSeen(post.id);observer.disconnect()}},{threshold:0.15})
  observer.observe(el.current);return()=>observer.disconnect()
 },[post.id,post.read,joined,onSeen])
 const reaction=emoji=>post.reactions.find(r=>r.emoji===emoji)
 const vote=i=>post.votes.find(v=>v.option===i)
 return <article ref={el} className="vip-post">
  <header><div><strong>♠ {vipName(area)}'s channel</strong><small>Creator team · {new Date(post.date).toLocaleString()}</small></div>{manager&&<button type="button" disabled={busy} aria-label="Delete channel post" onClick={()=>{if(window.confirm('Delete this announcement and its reactions?'))act('delete',{id:post.id})}}>Delete</button>}</header>
  {post.body&&<p className="vip-post-body">{post.body}</p>}
  {post.live&&<a className="vip-accent" href={'/?app=live&area='+area}>Open Live studio</a>}
  <AttachmentGallery post={post} area={area} onUnlock={refresh}/>
  {post.poll.length>0&&<div className="vip-poll" aria-label="Channel poll">{post.poll.map((choice,i)=><button key={i} aria-pressed={Boolean(vote(i)?.active)} disabled={!joined||busy} onClick={()=>act('vote',{id:post.id,option:i})}><span>{choice}</span><span>{vote(i)?.count||0} votes</span></button>)}</div>}
  <div className="vip-reactions" aria-label="Post reactions">{VIP_REACTIONS.map(emoji=><button type="button" key={emoji} disabled={!joined||busy} aria-label={emoji+' reaction, '+(reaction(emoji)?.count||0)} aria-pressed={Boolean(reaction(emoji)?.active)} onClick={()=>act('react',{id:post.id,emoji,active:!reaction(emoji)?.active})}>{emoji}{reaction(emoji)?.count>0?' '+reaction(emoji).count:''}</button>)}</div>
  <footer><small>Seen by {post.seen}{!post.read&&joined&&<button className="vip-mark" onClick={()=>onSeen(post.id)}>Mark read</button>}</small>{post.replies&&<button onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?'Hide replies':'Replies'}</button>}</footer>
  {open&&post.replies&&<div className="vip-thread">{post.comments.length===30&&<small>Latest 30 replies</small>}{post.comments.map(c=><p key={c.id}><strong>{c.name}</strong> {c.text}</p>)}{joined&&<form onSubmit={async e=>{e.preventDefault();if(reply.trim()&&await act('reply',{id:post.id,replyId:crypto.randomUUID(),text:reply}))setReply('')}}><input aria-label="Reply to announcement" maxLength={500} value={reply} onChange={e=>setReply(e.target.value)} placeholder="Reply to announcement"/><button disabled={busy||!reply.trim()}>Send</button></form>}</div>}
 </article>
}
function Composer({area,act,busy}){
 const [text,setText]=useState(''),[poll,setPoll]=useState(''),[replies,setReplies]=useState(false),[live,setLive]=useState(false),[catalog,setCatalog]=useState(null),[media,setMedia]=useState([]),[error,setError]=useState('')
 const pending=useRef(null)
 async function loadCatalog(){
  setError('')
  try{const data=await request(endpoint+'?area='+area+'&catalog=1');setCatalog(data.catalog?.filter(m=>isMedia(m.type))||[])}catch(e){setError(e.message)}
 }
 async function publish(e){
  e.preventDefault()
  const choices=poll.split('\n').map(v=>v.trim()).filter(Boolean)
  const payload={text,media,poll:choices,replies,live}
  const fingerprint=JSON.stringify(payload)
  if(pending.current?.fingerprint!==fingerprint)pending.current={fingerprint,id:crypto.randomUUID()}
  if(await act('publish',{...payload,id:pending.current.id})){setText('');setPoll('');setMedia([]);setReplies(false);setLive(false);pending.current=null}
 }
 return <form className="vip-composer" onSubmit={publish}>
  <h3>Post to {vipName(area)} VIP</h3><label>Announcement<textarea rows={3} maxLength={3000} value={text} onChange={e=>setText(e.target.value)} placeholder="Share a creator update…"/></label>
  <details><summary>Add poll or attachments</summary><label>Poll choices (2–5, one per line)<textarea rows={3} value={poll} onChange={e=>setPoll(e.target.value)} maxLength={405}/></label><button type="button" onClick={loadCatalog}>Choose existing private media</button>
  {catalog&&<div className="vip-catalog">{catalog.length?catalog.map(m=><label key={m.id}><input type="checkbox" checked={media.includes(m.id)} disabled={media.length>=8&&!media.includes(m.id)} onChange={e=>setMedia(old=>e.target.checked?[...old,m.id]:old.filter(id=>id!==m.id))}/>{m.name}{m.pnyPrice>0?' · '+m.pnyPrice+' PNY':''}</label>):<p>No media in this catalog.</p>}</div>}</details>
  <label className="vip-check"><input type="checkbox" checked={replies} onChange={e=>setReplies(e.target.checked)}/> Allow member replies</label>
  <label className="vip-check"><input type="checkbox" checked={live} onChange={e=>setLive(e.target.checked)}/> Include link to Live studio</label>
  {error&&<p role="alert">{error}</p>}<button className="vip-accent" disabled={busy||(!text.trim()&&!media.length)}>Publish announcement</button>
 </form>
}
function Channel({area,onChange}){
 const [before,setBefore]=useState(null)
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const latest=useRef(0),active=useRef(true),seen=useRef(new Set()),flushTimer=useRef(null),running=useRef(false)
 const refresh=useCallback(async()=>{
  const ticket=++latest.current
  try{const result=await request(endpoint+'?area='+area+(before?'&before='+before:''));if(active.current&&latest.current===ticket)setData(result)}
  catch(e){if(active.current&&latest.current===ticket){setError(e.message);if([401,403].includes(e.status))setData(null)}}
 },[area,before])
 useEffect(()=>{
  active.current=true;refresh()
  const timer=setInterval(()=>{if(!document.hidden&&!running.current)refresh()},25000)
  return()=>{active.current=false;latest.current++;clearInterval(timer)}
 },[refresh])
 useEffect(()=>()=>clearTimeout(flushTimer.current),[])
 const onSeen=useCallback(id=>{
  if(seen.current.has(id))return
  seen.current.add(id)
  if(flushTimer.current)return
  flushTimer.current=setTimeout(async()=>{
   flushTimer.current=null
   const ids=[...seen.current].slice(0,30)
   try{await send(endpoint,{area,action:'seen',ids});ids.forEach(id=>seen.current.delete(id));if(active.current){setData(d=>d?{...d,posts:d.posts.map(p=>ids.includes(p.id)?{...p,read:true}:p)}:d);onChange()}}
   catch{ids.forEach(id=>seen.current.delete(id))}
   if(seen.current.size){const next=[...seen.current][0];seen.current.delete(next);if(active.current)onSeen(next)}
  },350)
 },[area,onChange,refresh])
 async function act(action,extra={}){
  if(running.current)return false
  running.current=true;setBusy(true);setError('')
  try{await send(endpoint,{area,action,...extra});if(active.current){if(action==='leave'||action==='publish')setBefore(null);await refresh();onChange()}return true}
  catch(e){if(active.current)setError(e.message);return false}
  finally{running.current=false;if(active.current)setBusy(false)}
 }
 function loadMore(){
  const last=data?.posts.at(-1)
  if(last){setData(null);setBefore(last.id)}
 }
 const posts=data?.posts||[]
 return <section className="vip-room">
  <header className="vip-room-head"><div><h2>{vipName(area)} VIP</h2><p>{data?data.members+' '+(data.members===1?'member':'members'):'Loading channel…'}</p></div><a href={afterHours(area)}>After Hours ↗</a></header>
  {error&&<p role="alert">{error} <button onClick={refresh}>Retry</button></p>}
  {!data?null:<>
   <div className="vip-actions">{data.joined?<><button disabled={busy} onClick={()=>act('mute',{muted:!data.muted})}>{data.muted?'Unmute updates':'Mute updates'}</button><button disabled={busy} onClick={()=>act('leave')}>Leave channel</button></>:<button className="vip-accent" disabled={busy} onClick={()=>act('join')}>Join VIP · Free</button>}</div>
   {!data.joined&&!data.canManage&&<p>Join for creator announcements and in-app updates. After Hours media permissions are unchanged.</p>}
   {data.canManage&&<Composer key={area} area={area} act={act} busy={busy}/>}
   {(data.joined||data.canManage)&&<>{!posts.length&&<p>No announcements yet.</p>}{posts.map(p=><VipPost key={p.id} post={p} area={area} joined={data.joined} manager={data.canManage} busy={busy} act={act} refresh={refresh} onSeen={onSeen}/>)}{data.more&&<button disabled={busy} onClick={loadMore}>Older announcements</button>}{before&&<button disabled={busy} onClick={()=>{setData(null);setBefore(null)}}>Back to latest</button>}</>}
  </>}
 </section>
}
export default function VipChannels({initialArea,onUnread}){
 const [area,setArea]=useState(vipArea(initialArea)),[channels,setChannels]=useState([]),[error,setError]=useState('')
 const active=useRef(true),generation=useRef(0)
 const refresh=useCallback(async()=>{
  const ticket=++generation.current
  try{const data=await request(endpoint);if(active.current&&ticket===generation.current){setChannels(data.channels);onUnread?.(data.channels.filter(c=>!c.muted).reduce((sum,c)=>sum+c.unread,0));setError('')}}
  catch(e){if(active.current&&ticket===generation.current)setError(e.message)}
 },[onUnread])
 useEffect(()=>{active.current=true;refresh();const id=setInterval(()=>{if(!document.hidden)refresh()},30000);return()=>{active.current=false;generation.current++;clearInterval(id)}},[refresh])
 return <section className="vip-channels"><header><h1>♠ VIP channels</h1><p>Creator announcements · Free to join</p></header>
  {error&&<p role="alert">{error}</p>}
  <nav className="vip-directory" aria-label="Choose VIP channel">{VIP_AREAS.map(a=>{const c=channels.find(x=>x.area===a);return <button key={a} aria-pressed={a===area} onClick={()=>setArea(a)}><strong>{vipName(a)} VIP</strong><small>{c?.joined?(c.muted?'Muted':c.unread?c.unread+' new':'Joined'):c?c.members+' members':'Open channel'}</small></button>})}</nav>
  {area?<Channel key={area} area={area} onChange={refresh}/>:<p>Select a creator's channel to get started.</p>}
 </section>
}
