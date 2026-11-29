import {useEffect,useRef,useState} from 'react'
import {DETAIL_FIELDS,THEMES,emptyDetails,normalizeDetails,safeWebsite} from './profile-details-model.js'
import './profile-details.css'
const names={spade:'♠ Midnight spade',flame:'🔥 Ember',moon:'☾ Moonlight',circuit:'◇ Circuit'}
const labels={tagline:'Tagline',pronouns:'Pronouns',location:'General location',occupation:'Work / occupation',interests:'Interests',website:'Website (HTTPS)'}
async function json(url,options){const r=await fetch(url,options),p=await r.json();if(!r.ok)throw Error(p.error||'Profile details unavailable.');return p}
export function useProfileDetails(accountId){
 const [details,setDetails]=useState(null),[photos,setPhotos]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false)
 const ctrl=useRef(null),alive=useRef(false)
 async function load(){
  ctrl.current?.abort();const c=new AbortController();ctrl.current=c;setBusy(true);setError('')
  try{const p=await json('/api/profile?view=details',{signal:c.signal});if(!c.signal.aborted){setDetails(p.details);setPhotos(p.photos||[])}}
  catch(e){if(!c.signal.aborted)setError(e.message)}finally{if(!c.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{alive.current=true;setDetails(null);setPhotos([]);setOpen(false);setError('');setBusy(false);if(accountId)load();return()=>{alive.current=false;ctrl.current?.abort()}},[accountId])
 async function save(form){
  const value=normalizeDetails(form)
  if(!value){setError('Check field lengths, theme and HTTPS website.');return}
  setBusy(true);setError('')
  try{const p=await json('/api/profile?view=details',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});if(alive.current){setDetails(p.details);setOpen(false)}}
  catch(e){if(alive.current)setError(e.message)}finally{if(alive.current)setBusy(false)}
 }
 return {details,photos,busy,error,open,setOpen,load,save}
}
export function ProfileDetailsEditor({state}){
 const [form,setForm]=useState(emptyDetails)
 const {details,photos,busy,error,open,setOpen,load,save}=state
 function begin(){setForm({...emptyDetails(),...details});setOpen(true);load()}
 return <section className="panel party-artwork-editor profile-details-editor"><strong>Customize your profile</strong><small>These optional fields follow your profile visibility. Only eligible viewers can see a featured photo. Avoid sharing an exact home address.</small>{error&&<p role="alert">{error}</p>}
 {!open?<div><button type="button" disabled={busy||!details} onClick={begin}>Customize profile</button>{!details&&!busy&&<button type="button" onClick={load}>Retry</button>}</div>:<form onSubmit={e=>{e.preventDefault();save(form)}}>
 <label>Theme<select disabled={busy} value={form.theme} onChange={e=>setForm({...form,theme:e.target.value})}>{THEMES.map(t=><option key={t} value={t}>{names[t]}</option>)}</select></label><div className={'profile-theme-sample profile-theme-'+form.theme}><span>♠</span> {names[form.theme]}</div>
 {Object.entries(DETAIL_FIELDS).map(([k,max])=><label key={k}>{labels[k]}{k==='interests'?<textarea rows={3} maxLength={max} disabled={busy} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/>:<input maxLength={max} disabled={busy} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/>}</label>)}
 <label>Featured photo<select disabled={busy} value={form.featuredPhoto||''} onChange={e=>setForm({...form,featuredPhoto:e.target.value||null})}><option value="">No featured photo</option>{photos.map(p=><option key={p.id} value={p.id}>{p.album} · {p.caption||p.id.slice(0,8)} ({p.audience})</option>)}</select></label><small>Choose an existing photo. No additional upload or audience changes.</small>
 <div className="profile-details-actions"><button disabled={busy}>Save customization</button><button type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancel</button></div>
 </form>}</section>
}
export function ProfileDetailsDisplay({details}){
 if(!details)return null
 const website=safeWebsite(details.website)
 return <div className="profile-details-display">{['tagline','pronouns','location','occupation','interests'].map(k=>details[k]?<div key={k}><small>{labels[k]}</small><p>{details[k]}</p></div>:null)}{website&&<div><small>Website</small><a href={website} target="_blank" rel="noopener noreferrer nofollow ugc">{website}</a></div>}</div>
}
export function FeaturedPhoto({details}){
 const [failed,setFailed]=useState(false)
 if(!details?.featuredPhoto||failed)return null
 return <article className="panel party-profile-entry profile-featured"><h2>Featured photo</h2><img src={'/api/photos?image='+encodeURIComponent(details.featuredPhoto)} alt={details.photoCaption||'Featured photo'} width="960" height="720" loading="lazy" decoding="async" onError={()=>setFailed(true)}/>{details.photoCaption&&<p>{details.photoCaption}</p>}</article>
}
