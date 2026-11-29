import { useEffect,useRef,useState } from 'react'
export default function MemberTimeline({account,onFeed,memberId}){
 const [posts,setPosts]=useState([]),[cursor,setCursor]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState('')
 const [pinned,setPinned]=useState(null)
 const controller=useRef(null)
 async function load(next=null){
  controller.current?.abort();const c=new AbortController();controller.current=c
  setBusy(true);setError('')
  try{
   const r=await fetch('/api/profile?'+new URLSearchParams({...memberId?{member:memberId}:{},...next?{cursor:next}:{}}),{signal:c.signal}),p=await r.json()
   if(!r.ok)throw new Error(p.error||'Timeline unavailable.')
   if(!c.signal.aborted){setPosts(prev=>next?[...prev,...p.posts.filter(x=>!prev.some(y=>y.id===x.id))]:p.posts);setCursor(p.nextCursor);if(!next)setPinned(p.pinned||null)}
  }catch(e){if(!c.signal.aborted)setError(e.message)}
  finally{if(!c.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{load();return()=>controller.current?.abort()},[])
 async function pin(id){if(busy||memberId)return;setBusy(true);setError('');try{const r=await fetch('/api/profile?view=pin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}),p=await r.json();if(!r.ok)throw new Error(p.error||'Pin unavailable.');await load()}catch(e){setError(e.message);setBusy(false)}}
 return <>
  <div className="panel party-profile-entry"><h2>Personal timeline</h2><p className="party-profile-muted">{memberId?'Visible profile posts, newest first.':'Your posts, newest first.'}</p>{!memberId&&<button type="button" onClick={onFeed}>Write a post in the feed</button>} <button type="button" disabled={busy} onClick={()=>load()}>Refresh</button></div>
  {error&&<div className="panel party-profile-entry" role="alert">{error}</div>}
  {pinned&&<article className="panel party-profile-entry"><header><strong>📌 Pinned post</strong><small>{new Date(pinned.createdAt).toLocaleDateString()}</small></header><p>{pinned.text}</p>{!memberId&&<button disabled={busy} onClick={()=>pin(null)}>Unpin</button>}</article>}
  {posts.filter(post=>post.id!==pinned?.id).map(post=><article className="panel party-profile-entry" key={post.id}><header><strong>{account.displayName}</strong><small>{new Date(post.createdAt).toLocaleDateString()}</small></header><p>{post.text}</p><small>{post.comments||0} comments</small>{!memberId&&<button type="button" disabled={busy} onClick={()=>pin(post.id)}>Pin to profile</button>}</article>)}
  {busy&&<p role="status">Loading posts…</p>}
  {!busy&&!error&&!posts.length&&<div className="panel party-profile-entry">No posts yet.</div>}
  {cursor&&<button type="button" disabled={busy} onClick={()=>load(cursor)}>Load older posts</button>}
 </>
}
