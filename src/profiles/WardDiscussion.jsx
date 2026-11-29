import {useEffect,useState,useRef} from 'react'
const reactions=[['like','👍'],['love','❤️'],['fire','🔥'],['haha','😆'],['wicked','😈'],['wow','😮']]
export default function WardDiscussion({ward,post,busy,onAction}){
 const [open,setOpen]=useState(false),[rows,setRows]=useState([]),[body,setBody]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(false),[reporting,setReporting]=useState(false),[reason,setReason]=useState('')
 const ctrl=useRef(null)
 async function load(){
  ctrl.current?.abort();const c=new AbortController();ctrl.current=c;setLoading(true);setError('')
  try{const r=await fetch('/api/wards?'+new URLSearchParams({ward:ward.id,post:post.id}),{signal:c.signal}),p=await r.json();if(!r.ok)throw Error(p.error||'Discussion unavailable.');if(!c.signal.aborted)setRows(p.comments)}
  catch(e){if(!c.signal.aborted)setError(e.message)}finally{if(!c.signal.aborted)setLoading(false)}
 }
 useEffect(()=>()=>ctrl.current?.abort(),[])
 return <section className="ward-discussion">
 <div className="ward-reactions"><span>{post.reactions} reactions</span>{ward.writable&&reactions.map(([k,label])=><button key={k} type="button" aria-label={k} aria-pressed={post.myReaction===k} disabled={busy} onClick={()=>onAction('reaction',{postId:post.id,reaction:post.myReaction===k?null:k})}>{label}</button>)}<button type="button" disabled={busy} aria-expanded={open} onClick={()=>{if(open){setOpen(false);ctrl.current?.abort()}else{setOpen(true);load()}}}>{post.comments} comments</button></div>
 {open&&<div className="ward-thread">{loading&&<p role="status">Opening discussion…</p>}{error&&<p role="alert">{error}</p>}{rows.map(c=><div className="ward-thread-comment" key={c.id}><strong>{c.author}</strong><p>{c.body}</p>{c.canDelete&&<button disabled={busy} onClick={()=>{if(window.confirm('Delete this comment?'))onAction('deleteComment',{postId:post.id,commentId:c.id})}}>Delete comment</button>}</div>)}{!loading&&!rows.length&&<small>No comments yet.</small>}{ward.writable&&<form className="ward-form" onSubmit={e=>{e.preventDefault();onAction('comment',{postId:post.id,body})}}><label>Comment<textarea required maxLength={1000} value={body} onChange={e=>setBody(e.target.value)} rows={2}/></label><button disabled={busy||!body.trim()}>Post comment</button></form>}<small>Up to 50 comments, oldest first.</small></div>}
 {!post.owned&&<><button type="button" disabled={busy} onClick={()=>setReporting(v=>!v)}>Report to Ward staff</button>{reporting&&<form className="ward-form" onSubmit={e=>{e.preventDefault();onAction('reportLocal',{postId:post.id,reason})}}><label>Reason<textarea maxLength={300} required value={reason} onChange={e=>setReason(e.target.value)}/></label><small>Your reason and identity are visible to this Ward's staff.</small><button disabled={busy||!reason.trim()}>Submit Ward report</button></form>}</>}
 {['owner','admin','moderator'].includes(ward.role)&&<button disabled={busy} onClick={()=>onAction(post.pinned?'unpin':'pin',{postId:post.id})}>{post.pinned?'Unpin announcement':'Pin announcement'}</button>}
 </section>
}
