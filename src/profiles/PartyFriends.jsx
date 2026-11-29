import { useEffect, useRef, useState } from 'react'
import './friends.css'
const labels={blocked:'Blocked profile',incoming:'Incoming request',outgoing:'Request sent',friend:'Friend',none:'Member'}
const actions={incoming:[['accept','Accept'],['decline','Decline']],outgoing:[['cancel','Cancel request']],friend:[['remove','Remove friend']],none:[['request','Add friend']]}
export default function PartyFriends({onVisit}){
  const [members,setMembers]=useState([])
  const [blocks,setBlocks]=useState([])
  const [query,setQuery]=useState('')
  const [activeQuery,setActiveQuery]=useState('')
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [truncated,setTruncated]=useState(false)
  const controller=useRef(null)
  const mounted=useRef(false)
  async function json(url,opts){
    const r=await fetch(url,opts),p=await r.json()
    if(!r.ok)throw new Error(p.error||'Friends unavailable.')
    return p
  }
  async function load(q=''){
    controller.current?.abort()
    const c=new AbortController();controller.current=c
    setBusy(true);setError('');setMembers([]);setActiveQuery(q);setTruncated(false)
    try{
      const p=await json('/api/friends'+(q?'?q='+encodeURIComponent(q):''),{signal:c.signal})
      if(!c.signal.aborted){setMembers(p.members);setBlocks(p.blocks||[]);setTruncated(p.truncated)}
    }catch(e){if(!c.signal.aborted)setError(e.message)}
    finally{if(!c.signal.aborted)setBusy(false)}
  }
  useEffect(()=>{mounted.current=true;load();return()=>{mounted.current=false;controller.current?.abort()}},[])
  async function change(member,action){
    if(busy)return
    if(action==='remove'&&!window.confirm('Remove '+member.displayName+' from your friends?'))return
    if(action==='block'&&!window.confirm('Block '+member.displayName+' from profiles and friendships? This removes any friendship or request. Signed-in feed interactions and new messages are also blocked. Public posts remain public to signed-out visitors; existing message history remains accessible.'))return
    setBusy(true);setError('')
    try{
      await json('/api/friends',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({targetId:member.id,action})})
      if(mounted.current)await load(activeQuery)
    }catch(e){if(mounted.current){setError(e.message);setBusy(false)}}
  }
  const sections=activeQuery?[['Search results',members]]:[
    ['Incoming requests',members.filter(m=>m.relationship==='incoming')],
    ['Sent requests',members.filter(m=>m.relationship==='outgoing')],
    ['Friends',members.filter(m=>m.relationship==='friend')],['Blocked profiles',blocks]
  ]
  return <section className="panel party-friends">
    <h2>Friends &amp; members</h2>
    <p className="party-profile-muted">Find a member by name or handle. Friendships require both members to agree.</p>
    <form onSubmit={e=>{e.preventDefault();if(query.trim().length>=2)load(query.trim())}}>
      <label htmlFor="party-friend-search">Find members</label>
      <div className="party-friend-controls"><input id="party-friend-search" value={query} onChange={e=>setQuery(e.target.value)} maxLength={60} minLength={2} placeholder="Name or handle" required/><button disabled={busy||query.trim().length<2}>Search</button></div>
    </form>
    <button type="button" disabled={busy} onClick={()=>{setQuery('');load()}}>My friends / requests · Refresh</button>
    {error&&<p role="alert">{error}</p>}
    {busy&&<p role="status">Loading friends…</p>}
    {!busy&&!error&&sections.map(([label,items])=><div key={label} className="party-friend-section"><h3>{label}</h3>{items.length===0?<p className="party-profile-muted">Nothing here yet.</p>:items.map(m=><article key={m.id} className="party-friend-row"><div><strong>{m.displayName}</strong><small>@{m.handle} · {labels[m.relationship]}</small></div><div className="party-friend-controls">{m.relationship!=='blocked'&&<><button type="button" onClick={()=>onVisit(m.id)}>View profile</button><button type="button" onClick={()=>change(m,'block')}>Block profile</button></>}{m.relationship==='blocked'?<button type="button" onClick={()=>change(m,'unblock')}>Unblock</button>:null}{actions[m.relationship]?.map(([action,label])=><button type="button" key={action} disabled={busy} onClick={()=>change(m,action)}>{label}</button>)}</div></article>)}</div>)}
    {truncated&&<p className="party-profile-muted">Showing a limited result set. Search by name to find a specific member.</p>}
  </section>
}
