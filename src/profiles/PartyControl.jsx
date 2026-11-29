import {useEffect,useRef,useState} from 'react'
import './party-control.css'
async function json(url,opts){const r=await fetch(url,opts),p=await r.json();if(!r.ok)throw new Error(p.error||'Owner Control unavailable.');return p}
export function OwnerControlLink({account,onOpen}){
 const [ready,setReady]=useState(false)
 useEffect(()=>{const c=new AbortController();setReady(false);if(account?.id)json('/api/party-control?view=status',{signal:c.signal}).then(p=>{if(!c.signal.aborted)setReady(p.owner===true&&p.ready===true)}).catch(()=>{});return()=>c.abort()},[account?.id])
 return ready?<button type="button" onClick={onOpen}>♠ Owner Control</button>:null
}
export default function PartyControl({account,onBack}){
 const [data,setData]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[query,setQuery]=useState(''),[activeQuery,setActiveQuery]=useState(''),[decision,setDecision]=useState(null),[reason,setReason]=useState('')
 const controller=useRef(null),alive=useRef(false)
 async function load(q=activeQuery){
  controller.current?.abort();const c=new AbortController();controller.current=c;setBusy(true);setError('')
  try{const p=await json('/api/party-control?q='+encodeURIComponent(q),{signal:c.signal});if(!c.signal.aborted){setData(p);setActiveQuery(q)}}
  catch(e){if(!c.signal.aborted){setError(e.message);setData(null)}}finally{if(!c.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{alive.current=true;if(account)load();return()=>{alive.current=false;controller.current?.abort()}},[account?.id])
 function prepare(action,target,label){setDecision({action,target,label});setReason('')}
 async function apply(e){e.preventDefault();if(busy||!decision||!reason.trim())return;setBusy(true);setError('')
  try{await json('/api/party-control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...decision,reason})});if(alive.current){setDecision(null);setReason('');await load()}}
  catch(e){if(alive.current){setError(e.message);setBusy(false)}}
 }
 return <section className="party-control">
 <section className="panel control-panel"><h2>♠ Owner Control Center</h2><p>Moderation, member publishing permissions, Wards and storage oversight.</p><div><button onClick={onBack}>← Feed</button><button disabled={busy} onClick={()=>load()}>Refresh</button></div>{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Working…</p>}
 {decision&&<form onSubmit={apply}><strong>{decision.label}</strong><label>Required audit reason<textarea rows={2} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} required/></label><button disabled={busy||!reason.trim()}>Confirm action</button><button type="button" disabled={busy} onClick={()=>setDecision(null)}>Cancel</button></form>}
 </section>
 {data&&<><section className="panel control-panel"><h3>System capacity</h3><div className="control-metrics">{[['Database allocated',(Number(data.metrics.database_bytes)/1000000).toFixed(2)+' MB'],['Accounts',data.metrics.accounts],['Wards',data.metrics.wards],['Photo slots',data.metrics.photo_slots+'/100'],['Incomplete uploads',data.metrics.pending_photos],['Open reports',data.metrics.open_reports]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div><small>Photo storage reservation ceiling: 30 MB. Shared bucket usage and monthly egress require provider dashboard checks.</small></section>
 <section className="panel control-panel"><h3>Members</h3><form onSubmit={e=>{e.preventDefault();load(query)}}><input value={query} maxLength={60} onChange={e=>setQuery(e.target.value)} placeholder="Name or handle" aria-label="Search members"/><button disabled={busy}>Search</button></form><p>Publishing restrictions stop new posts, comments, Ward posts and photo reservations by this account. Login, Messenger, existing content and After-Hours access are unaffected.</p>{data.members.map(m=><div className="control-row" key={m.id}><div><strong>{m.display_name}</strong><small>@{m.handle} · {m.restricted?'Publishing restricted':'Active'}</small></div>{m.id!==account?.id&&<button disabled={busy} onClick={()=>prepare(m.restricted?'reinstate':'restrict',m.id,(m.restricted?'Restore publishing for @':'Restrict publishing for @')+m.handle)}>{m.restricted?'Reinstate':'Restrict publishing'}</button>}</div>)}</section>
 <section className="panel control-panel"><h3>Reports</h3>{!data.reports.length&&<p>No reports.</p>}{data.reports.map(r=><article className="control-row" key={r.id}><div><strong>{r.kind} · {r.status}</strong><small>Reported by @{r.reporter}</small><p>{r.reason}</p><small>Reported text excerpt: {r.excerpt||'(none)'}</small></div><div>{r.status==='open'?<><button disabled={busy} onClick={()=>prepare('resolve',r.id,'Resolve report')}>Resolve</button><button disabled={busy} onClick={()=>prepare('dismiss',r.id,'Dismiss report')}>Dismiss</button></>:<button disabled={busy} onClick={()=>prepare('reopen',r.id,'Reopen report')}>Reopen</button>}</div></article>)}<small>Report decisions do not delete or hide content. Photo bytes are not copied into reports.</small></section>
 <section className="panel control-panel"><h3>Wards</h3>{data.wards.map(w=><div className="control-row" key={w.id}><div><strong>{w.name}</strong><small>{w.visibility} · {w.members} members · {w.owner_handle?'@'+w.owner_handle:'Unassigned'}</small></div>{w.id==='66600000-0000-4000-8000-000000000001'&&!w.owner_id&&<button disabled={busy} onClick={()=>prepare('claim_hq',w.id,'Assign Headquarters to your verified Owner account')}>Claim HQ</button>}</div>)}</section>
 <section className="panel control-panel"><h3>Owner audit log</h3>{!data.audit.length&&<p>No administrative actions yet.</p>}{data.audit.map(a=><div key={a.id} className="control-row"><div><strong>{a.action}</strong><small>{new Date(a.created_at).toLocaleString()} · {a.target}</small><p>{a.reason}</p></div></div>)}</section></>}
 </section>
}
