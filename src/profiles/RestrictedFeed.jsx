import ReportButton from './ReportButton.jsx'
import {useEffect,useRef,useState} from 'react'
import './restricted-feed.css'
const label=a=>a==='friends'?'Accepted friends':'Only me'
async function json(url,options){const r=await fetch(url,options),p=await r.json();if(!r.ok)throw new Error(p.error||'Restricted posts unavailable.');return p}
export default function RestrictedFeed({account,accountLoading,onSignIn}){
 const [shared,setShared]=useState(()=>new URLSearchParams(window.location.search).get('restricted'))
 const [posts,setPosts]=useState([]),[body,setBody]=useState(''),[audience,setAudience]=useState('private'),[editing,setEditing]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const ctrl=useRef(null),alive=useRef(false)
 async function load(id=shared){
  ctrl.current?.abort();const c=new AbortController();ctrl.current=c
  setBusy(true);setError('');setPosts([])
  try{const p=await json('/api/restricted-posts'+(id?'?post='+encodeURIComponent(id):''),{signal:c.signal});if(!c.signal.aborted)setPosts(p.posts)}
  catch(e){if(!c.signal.aborted)setError(e.message)}
  finally{if(!c.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{alive.current=true;if(account)load();return()=>{alive.current=false;ctrl.current?.abort()}},[account?.id])
 function reset(){setBody('');setAudience('private');setEditing(null)}
 function clearLink(){setShared(null);const u=new URL(window.location.href);u.searchParams.delete('restricted');history.replaceState(null,'',u)}
 async function save(e){
  e.preventDefault();if(busy||!body.trim())return
  setBusy(true);setError('');setNotice('')
  try{await json('/api/restricted-posts',{method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:editing,body,audience})});if(alive.current){reset();setNotice('Restricted post saved.');await load()}}
  catch(e){if(alive.current){setError(e.message);setBusy(false)}}
 }
 async function remove(id){
  if(busy||!window.confirm('Delete this restricted post?'))return
  setBusy(true);setError('')
  try{await json('/api/restricted-posts',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});if(alive.current){reset();clearLink();await load(null)}}
  catch(e){if(alive.current){setError(e.message);setBusy(false)}}
 }
 async function share(id){
  const url=new URL('/',window.location.origin);url.searchParams.set('restricted',id)
  try{if(navigator.share){await navigator.share({title:'Restricted WildCard Party post',url:url.href});return}if(navigator.clipboard){await navigator.clipboard.writeText(url.href);setNotice('Link copied. Audience restrictions still apply.');return}}catch(e){if(e.name==='AbortError')return}
  window.prompt('Copy link (audience restrictions still apply):',url.href)
 }
 if(!account)return <section className="panel party-restricted"><h2>Restricted posts</h2><p>{accountLoading?'Checking your account…':'Sign in to view restricted posts you are allowed to see.'}</p>{!accountLoading&&<button type="button" onClick={onSignIn}>Sign in</button>}</section>
 return <section className="party-restricted-list">
 <section className="panel party-restricted"><h2>🔒 Restricted posts</h2><p>Private and friends-only posts live separately from the public feed. Existing public posts stay public.</p>
 {shared?<button type="button" onClick={()=>{clearLink();load(null)}}>All restricted posts</button>:<form onSubmit={save}>
 <label>Audience<select value={audience} onChange={e=>setAudience(e.target.value)} disabled={busy}><option value="private">Only me</option><option value="friends">Accepted friends</option></select></label>
 <textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={2000} rows={3} disabled={busy} placeholder="Write a restricted post…" required/>
 <div><button disabled={busy||!body.trim()}>{editing?'Save changes':'Publish restricted post'}</button>{editing&&<button type="button" disabled={busy} onClick={reset}>Cancel</button>}</div>
 </form>}
 <button type="button" disabled={busy} onClick={()=>load()}>Refresh</button><small>Showing up to 50 recent accessible posts.</small>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">Loading…</p>}
 </section>
 {!busy&&!error&&!posts.length&&<section className="panel party-restricted">No accessible posts yet.</section>}
 {posts.map(p=><article className="panel party-restricted" key={p.id}><header><strong>{p.author}</strong><small>@{p.handle} · {label(p.audience)} · {new Date(p.createdAt).toLocaleDateString()}</small></header><p className="restricted-body">{p.body}</p><div>{!p.owned&&<ReportButton kind="restricted" target={p.id}/>} {p.audience==='friends'&&<button type="button" onClick={()=>share(p.id)}>↗ Share restricted link</button>}{p.owned&&<><button type="button" disabled={busy} onClick={()=>{clearLink();setEditing(p.id);setBody(p.body);setAudience(p.audience);window.scrollTo({top:0,behavior:'auto'})}}>Edit / audience</button><button type="button" disabled={busy} onClick={()=>remove(p.id)}>Delete</button></>}</div></article>)}
 </section>
}
