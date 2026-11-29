import {useEffect,useRef,useState} from 'react'
import './party-search.css'
const labels={all:'All',member:'Members',post:'Public posts',restricted:'Restricted posts',ward:'Wards',photo:'Photos'}
const order=['member','post','restricted','ward','photo']
export default function PartySearch({account,accountLoading,onSignIn,onOpen,initialQuery='',initialType='all'}){
 const [query,setQuery]=useState(initialQuery),[type,setType]=useState(initialType),[results,setResults]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[truncated,setTruncated]=useState(false),[preview,setPreview]=useState(null)
 const ctrl=useRef(null)
 useEffect(()=>{if(account&&initialQuery)search({preventDefault(){}});return()=>ctrl.current?.abort()},[])
 async function search(e){
  e.preventDefault();if(query.trim().length<2||busy)return
  ctrl.current?.abort();const c=new AbortController();ctrl.current=c
  setBusy(true);setError('');setResults(null);setPreview(null)
  try{
   const r=await fetch('/api/search?'+new URLSearchParams({q:query.trim(),type}),{cache:'no-store',signal:c.signal}),p=await r.json()
   if(!r.ok)throw new Error(p.error||'Search unavailable.')
   if(!c.signal.aborted){setResults(p.results);setTruncated(p.truncated)}
  }catch(e){if(!c.signal.aborted)setError(e.message)}
  finally{if(!c.signal.aborted)setBusy(false)}
 }
 if(!account)return <section className="panel search-panel"><h2>Search WildCard Party</h2><p>{accountLoading?'Checking your account…':'Sign in to search accessible content.'}</p>{!accountLoading&&<button onClick={onSignIn}>Sign in</button>}</section>
 return <section className="search-shell">
 <section className="panel search-panel"><h2>Search WildCard Party</h2><form onSubmit={search}><label>Search<input autoComplete="off" value={query} minLength={2} maxLength={60} onChange={e=>setQuery(e.target.value)} placeholder="Name, post, Ward or caption" required/></label><label>Content type<select value={type} onChange={e=>setType(e.target.value)}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><button disabled={busy||query.trim().length<2}>Search</button></form><small>Only content you are allowed to access appears. Search runs when submitted, not while typing.</small>
 {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Searching…</p>}{results&&<p role="status">{results.length} result{results.length===1?'':'s'}{truncated?' · refine search for more':''}</p>}</section>
 {results&&order.map(kind=>{const items=results.filter(r=>r.kind===kind);return items.length>0&&<section className="panel search-panel" key={kind}><h3>{labels[kind]}</h3>{items.map(r=><article className="search-result" key={r.id}><strong>{r.title}</strong><p>{r.excerpt}</p>{r.createdAt&&<small>{new Date(r.createdAt).toLocaleDateString()}</small>}
 {kind==='photo'?<><button type="button" onClick={()=>setPreview(v=>v===r.id?null:r.id)} aria-expanded={preview===r.id}>{preview===r.id?'Close photo':'Open photo'}</button>{preview===r.id&&<img src={'/api/photos?image='+encodeURIComponent(r.id)} alt="Matching photo" width="960" height="720" decoding="async" onError={e=>{e.currentTarget.hidden=true}}/>}</>:<button type="button" onClick={()=>onOpen(r)}>Open {kind==='member'?'profile':kind==='ward'?'Ward':'post'}</button>}</article>)}</section>})}
 </section>
}
