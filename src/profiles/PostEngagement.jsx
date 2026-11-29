import {useState} from 'react'
import './engagement.css'
const reactions=[['like','♠','Like'],['love','🖤','Love'],['fire','🔥','Fire'],['haha','😂','Haha'],['wicked','😈','Wicked'],['wow','😮','Wow']]
export function PostEngagement({post,onChange,onNotice}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false)
 async function change(action,value){
  if(busy)return
  setBusy(true)
  try{await onChange(post,action,value);setOpen(false)}catch(e){onNotice(e.message||'Post action failed.')}
  finally{setBusy(false)}
 }
 async function share(){
  const url=new URL('/',window.location.origin);url.searchParams.set('post',post.id)
  try{if(navigator.share){await navigator.share({title:'WildCard Party post',url:url.href});return}
   if(navigator.clipboard){await navigator.clipboard.writeText(url.href);onNotice('Post link copied.');return}
  }catch(e){if(e.name==='AbortError')return}
  window.prompt('Copy this post link:',url.href)
 }
 const selected=reactions.find(r=>r[0]===post.myReaction)
 return <div className="party-post-engagement">
  <button type="button" aria-expanded={open} disabled={busy} onClick={()=>setOpen(v=>!v)} className={selected?'reacted':''}>{selected?selected[1]:'♠'} {post.reactions} {selected?selected[2]:'React'}</button>
  {open&&<div className="party-reactions" aria-label="Choose a reaction">{reactions.map(([id,emoji,label])=><button key={id} type="button" aria-label={label} aria-pressed={post.myReaction===id} disabled={busy} onClick={()=>change('reaction',post.myReaction===id?null:id)}>{emoji}<small>{label}</small></button>)}</div>}
  <button type="button" disabled={busy} aria-pressed={post.saved} onClick={()=>change('saved',!post.saved)}>{post.saved?'▣ Saved':'▢ Save'}</button>
  <button type="button" onClick={share}>↗ Share</button>
 </div>
}
