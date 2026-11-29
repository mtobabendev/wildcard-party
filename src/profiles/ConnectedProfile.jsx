import {ProfileDetailsDisplay,FeaturedPhoto} from './ProfileDetails.jsx'
import PartyPhotos from './PartyPhotos.jsx'
import {useEffect,useState} from 'react'
import MemberTimeline from './MemberTimeline.jsx'
async function json(url,options){const r=await fetch(url,options),p=await r.json();if(!r.ok)throw new Error(p.error||'Profile unavailable.');return p}
export function ProfilePrivacy(){
 const [audience,setAudience]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState('')
 useEffect(()=>{const c=new AbortController();json('/api/profile?view=info',{signal:c.signal}).then(p=>{if(!c.signal.aborted)setAudience(p.profile.audience)}).catch(e=>{if(!c.signal.aborted)setError(e.message)}).finally(()=>{if(!c.signal.aborted)setBusy(false)});return()=>c.abort()},[])
 async function save(value){setBusy(true);setError('');try{const p=await json('/api/profile?view=visibility',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({audience:value})});setAudience(p.audience)}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <section className="panel party-artwork-editor"><strong>Profile visibility</strong><p className="party-profile-muted">Controls your profile bio, artwork, About fields, featured photo placement and profile timeline. Existing public feed posts and Messenger are not covered by this setting.</p><label>Who can visit your profile? <select value={audience||''} disabled={busy||audience===null} onChange={e=>save(e.target.value)}><option value="" disabled>Loading visibility…</option><option value="private">Only me</option><option value="friends">Accepted friends</option><option value="public">All signed-in members</option></select></label>{error&&<p role="alert">{error}</p>}</section>
}
export function ConnectedProfile({memberId,Header,onBack}){
 const [profile,setProfile]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(true)
 useEffect(()=>{const c=new AbortController();json('/api/profile?view=info&member='+encodeURIComponent(memberId),{signal:c.signal}).then(p=>{if(!c.signal.aborted)setProfile(p.profile)}).catch(e=>{if(!c.signal.aborted)setError(e.message)}).finally(()=>{if(!c.signal.aborted)setBusy(false)});return()=>c.abort()},[memberId])
 return <div className="party-profiles"><nav className="party-profile-switch"><button type="button" onClick={onBack}>← My friends</button></nav>{busy?<p role="status">Opening profile…</p>:error?<section className="panel party-profile-entry" role="status">{error}</section>:profile&&<><Header profile={profile} house={false} artwork={{accountId:profile.id,memberId,versions:{}}}/><div className="party-profile-body"><aside className="panel party-profile-about"><h2>About</h2><p>{profile.bio||'No bio added yet.'}</p><ProfileDetailsDisplay details={profile.details}/></aside><section className="party-profile-timeline"><FeaturedPhoto key={profile.details?.featuredPhoto||'none'} details={profile.details}/><MemberTimeline key={memberId} account={profile} memberId={memberId}/><LazyAlbums memberId={memberId}/></section></div></>}</div>
}

function LazyAlbums({memberId}){const [open,setOpen]=useState(false);return <section className="panel party-profile-entry"><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close photo albums':'View photo albums'}</button>{open&&<PartyPhotos key={memberId} memberId={memberId}/>}</section>}
