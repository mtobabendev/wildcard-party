import WardDiscussion from './WardDiscussion.jsx'
import ReportButton from './ReportButton.jsx'
import {useEffect,useRef,useState} from 'react'
import './wards.css'
const themes={spade:'♠',flame:'🔥',moon:'☾',circuit:'◇'}
const blank={name:'',description:'',visibility:'public',theme:'spade'}
const staff=r=>['owner','admin','moderator'].includes(r)
async function json(url,opts){const r=await fetch(url,opts),p=await r.json();if(!r.ok)throw new Error(p.error||'Wards unavailable.');return p}
function WardForm({value,onChange,onSubmit,busy,label,onCancel}){
 return <form className="ward-form" onSubmit={e=>{e.preventDefault();onSubmit()}}>
 <label>Name<input required minLength={3} maxLength={80} value={value.name} onChange={e=>onChange({...value,name:e.target.value})}/></label>
 <label>Description<textarea maxLength={500} rows={3} value={value.description} onChange={e=>onChange({...value,description:e.target.value})}/></label>
 <label>Visibility<select value={value.visibility} onChange={e=>onChange({...value,visibility:e.target.value})}><option value="public">Public · signed-in visitors can read</option><option value="private">Private · approved members only</option></select></label>
 <small>Ward name and description remain discoverable. Changing a private Ward to public makes prior posts visible to signed-in visitors.</small>
 <label>Artwork<select value={value.theme} onChange={e=>onChange({...value,theme:e.target.value})}>{Object.entries(themes).map(([k,v])=><option key={k} value={k}>{v} {k}</option>)}</select></label>
 <div><button disabled={busy||value.name.trim().length<3}>{label}</button><button type="button" disabled={busy} onClick={onCancel}>Cancel</button></div>
 </form>
}
export default function PartyWards({account,accountLoading,onSignIn,initialWard=null}){
 const [wards,setWards]=useState([]),[selected,setSelected]=useState(null),[detail,setDetail]=useState(null),[form,setForm]=useState(null),[creating,setCreating]=useState(false),[body,setBody]=useState(''),[busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const ctrl=useRef(null),alive=useRef(false)
 async function load(id=null){
  ctrl.current?.abort();const c=new AbortController();ctrl.current=c
  setBusy(true);setError('');setDetail(null);setSelected(id)
  try{const p=await json('/api/wards'+(id?'?ward='+encodeURIComponent(id):''),{signal:c.signal});if(!c.signal.aborted){if(id)setDetail(p.ward);else setWards(p.wards)}}
  catch(e){if(!c.signal.aborted)setError(e.message)}
  finally{if(!c.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{alive.current=true;if(account)load(initialWard);return()=>{alive.current=false;ctrl.current?.abort()}},[account?.id])
 async function action(action,extra={}){
  if(busy)return
  setBusy(true);setError('');setNotice('')
  try{const p=await json('/api/wards',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,wardId:selected,...extra})});if(alive.current){setForm(null);setCreating(false);setBody('');await load(p.id||selected);if(alive.current)setNotice('Ward action saved.')}}
  catch(e){if(alive.current){setError(e.message);setBusy(false)}}
 }
 if(!account)return <section className="panel ward-panel"><h2>◇ Wards</h2><p>{accountLoading?'Checking your account…':'Sign in to discover communities and join the Party.'}</p>{!accountLoading&&<button onClick={onSignIn}>Sign in</button>}</section>
 return <section className="ward-shell">
 <section className="panel ward-panel"><header className="ward-header"><h2>{selected?'◇ Community':'◇ Wards'}</h2><div>{selected?<button disabled={busy} onClick={()=>{setForm(null);setCreating(false);load()}}>← All Wards</button>:<button disabled={busy} onClick={()=>{setCreating(true);setForm({...blank})}}>+ Create Ward</button>}<button disabled={busy} onClick={()=>load(selected)}>Refresh</button></div></header>
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Loading Wards…</p>}
 {creating&&form&&<WardForm value={form} onChange={setForm} busy={busy} label="Create Ward" onSubmit={()=>action('create',form)} onCancel={()=>{setCreating(false);setForm(null)}}/>}
 {!selected&&!busy&&wards.length===0&&<p>No Wards found.</p>}
 {!selected&&<div className="ward-directory">{wards.map(w=><button type="button" key={w.id} disabled={busy} className={'ward-tile ward-'+w.theme} onClick={()=>{setCreating(false);setForm(null);load(w.id)}}><span className="ward-sigil">{themes[w.theme]}</span><strong>{w.name}</strong><small>{w.visibility==='private'?'Private':'Public'} · {w.role||'Discover'}</small><span>{w.description}</span></button>)}</div>}
 {!selected&&<small>Showing up to 50 communities, with your Wards and Headquarters first.</small>}
 </section>
 {detail&&<><section className="panel ward-panel"><div className={'ward-cover ward-'+detail.theme}><span>{themes[detail.theme]}</span><h2>{detail.name}</h2></div><p>{detail.description}</p><small>{detail.visibility==='private'?'Private Ward':'Public Ward'} · {detail.role||'Visitor'}</small>
 {!detail.managed&&<p>Founding Ward awaiting administrator assignment. Posting is disabled.</p>}
 <div>{detail.banned?<p>Your access to this Ward is restricted.</p>:!detail.role?<button disabled={busy} onClick={()=>action('join')}>{detail.visibility==='private'?'Request membership':'Join Ward'}</button>:detail.role!=='owner'&&<button disabled={busy} onClick={()=>{if(window.confirm(detail.role==='pending'?'Cancel membership request?':'Leave this Ward?'))action('leave')}}>{detail.role==='pending'?'Cancel request':'Leave Ward'}</button>}
 {detail.role==='owner'&&<button disabled={busy} onClick={()=>setForm({name:detail.name,description:detail.description,visibility:detail.visibility,theme:detail.theme})}>Edit Ward</button>}</div>
 {form&&!creating&&<WardForm value={form} onChange={setForm} busy={busy} label="Save Ward" onSubmit={()=>action('edit',form)} onCancel={()=>setForm(null)}/>}
 </section>
 {detail.canRead?<><section className="panel ward-panel"><h3>Community feed</h3>{detail.writable?<form className="ward-form" onSubmit={e=>{e.preventDefault();action('post',{body})}}><textarea maxLength={2000} rows={3} value={body} onChange={e=>setBody(e.target.value)} placeholder="Post to this Ward…"/><button disabled={busy||!body.trim()}>Post</button></form>:<p>Approved members can post when the Ward is managed.</p>}<small>One pinned announcement, then latest posts (up to 50).</small></section>
 {detail.posts.map(p=><article key={p.id} className="panel ward-panel"><header>{p.pinned&&<small>📌 Pinned announcement</small>}<strong>{p.author}</strong><small>@{p.handle} · {new Date(p.createdAt).toLocaleDateString()}</small></header><p className="ward-body">{p.body}</p><WardDiscussion ward={detail} post={p} busy={busy} onAction={action}/>{!p.owned&&<ReportButton kind="ward" target={p.id}/>} {p.canDelete&&<button disabled={busy} onClick={()=>{if(window.confirm('Delete this Ward post?'))action('deletePost',{postId:p.id})}}>Delete post</button>}</article>)}
 {!detail.posts.length&&<section className="panel ward-panel">No posts yet.</section>}</>:<section className="panel ward-panel">{detail.banned?'Access restricted by Ward staff.':'This feed is private. Approved members only.'}</section>}
 {staff(detail.role)&&<section className="panel ward-panel"><h3>Membership & moderation</h3><small>Latest 100 member records, pending requests first.</small>{detail.members.map(m=><div key={m.id} className="ward-member"><div><strong>{m.displayName}</strong><small>@{m.handle} · {m.role}</small></div>{m.id!==account.id&&m.role!=='owner'&&<div>
 {m.role==='pending'&&<><button disabled={busy} onClick={()=>action('approve',{targetId:m.id})}>Approve</button><button disabled={busy} onClick={()=>action('decline',{targetId:m.id})}>Decline</button></>}
 {m.role==='member'&&['owner','admin'].includes(detail.role)&&<button disabled={busy} onClick={()=>{if(window.confirm('Remove this member?'))action('remove',{targetId:m.id})}}>Remove</button>}
 {(detail.role==='owner'||(detail.role==='admin'&&['pending','member'].includes(m.role)))&&<button disabled={busy} onClick={()=>{const reason=window.prompt('Reason for banning @'+m.handle+' from this Ward (max 300 characters):');if(reason?.trim()&&reason.trim().length<=300&&window.confirm('Ban this member until the Ward owner lifts the ban?'))action('ban',{targetId:m.id,reason})}}>Ban</button>}
 {detail.role==='owner'&&m.role!=='pending'&&<label>Role<select value={m.role} disabled={busy} onChange={e=>action('role',{targetId:m.id,role:e.target.value})}><option value="member">Member</option><option value="moderator">Moderator</option><option value="admin">Admin</option></select></label>}
 </div>}</div>)}<h3>Ward bans</h3>{!detail.bans.length&&<small>No active bans.</small>}{detail.bans.map(b=><div className="ward-member" key={b.id}><div><strong>@{b.handle}</strong><small>{b.reason}</small></div>{detail.role==='owner'&&<button disabled={busy} onClick={()=>{if(window.confirm('Lift this ban? The member must rejoin.'))action('unban',{targetId:b.id})}}>Lift ban</button>}</div>)}<h3>Ward reports</h3>{!detail.reports.length&&<small>No reports.</small>}{detail.reports.map(r=><div className="ward-member" key={r.id}><div><strong>{r.status} · @{r.reporter}</strong><small>{r.reason}</small><small>Post ID: {r.post_id}</small></div>{r.status==='open'&&<div><button disabled={busy} onClick={()=>action('reviewReport',{postId:r.post_id,reportId:r.id,status:'resolved'})}>Resolve</button><button disabled={busy} onClick={()=>action('reviewReport',{postId:r.post_id,reportId:r.id,status:'dismissed'})}>Dismiss</button></div>}</div>)}</section>}
 </>}
 </section>
}
