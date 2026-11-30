import ReportButton from './ReportButton.jsx'
import {useEffect,useRef,useState} from 'react'
import {compressImage} from './MemberArtwork.jsx'
import {PHOTO} from './photo-policy.js'
import './photos.css'
const initial={album:'My photos',caption:'',audience:'private'}
async function json(url,opts){const r=await fetch(url,opts),p=await r.json();if(!r.ok)throw new Error(p.error||'Photos unavailable.');return p}
export default function PartyPhotos({account,memberId,onSignIn,accountLoading,mineOnly=false}){
 const [mine,setMine]=useState(mineOnly),[photos,setPhotos]=useState([]),[quota,setQuota]=useState(null),[deleting,setDeleting]=useState([]),[form,setForm]=useState(initial),[file,setFile]=useState(null),[edit,setEdit]=useState(null),[busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const ctrl=useRef(null),alive=useRef(false)
 async function load(own=mine){
  ctrl.current?.abort();const c=new AbortController();ctrl.current=c;setBusy(true);setError('');setPhotos([])
  try{const p=await json('/api/photos?'+new URLSearchParams(memberId?{member:memberId}:own?{mine:'1'}:{}),{signal:c.signal});if(!c.signal.aborted){setPhotos(p.photos);setQuota(p.quota||null);setDeleting(p.deleting||[])}}
  catch(e){if(!c.signal.aborted)setError(e.message)}
  finally{if(!c.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{alive.current=true;if(account||memberId)load();return()=>{alive.current=false;ctrl.current?.abort()}},[account?.id,memberId,mine])
 function reset(){setEdit(null);setFile(null);setForm(initial)}
 async function save(e){
  e.preventDefault();if(busy||(!edit&&!file))return
  setBusy(true);setError('');setNotice(edit?'Saving changes…':'Optimizing photo on this device…')
  try{
   const image=edit?undefined:await compressImage(file,PHOTO,true)
   if(!alive.current)return
   setNotice(edit?'Saving changes…':'Uploading optimized photo…')
   await json('/api/photos',{method:edit?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,id:edit,image})})
   if(alive.current){reset();setNotice('Photo saved.');await load()}
  }catch(e){if(alive.current){setError(e.message);setNotice('');setBusy(false)}}
 }
 async function remove(id){
  if(busy||!window.confirm('Delete this photo?'))return
  setBusy(true);setError('');setNotice('')
  try{await json('/api/photos',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});if(alive.current){reset();setNotice('Photo deleted.');await load()}}
  catch(e){if(alive.current){setError(e.message);setBusy(false)}}
 }
 if(!account&&!memberId)return <section className="panel photo-panel"><h2>Photos & albums</h2><p>{accountLoading?'Checking your account…':'Sign in to upload or view member photos.'}</p>{!accountLoading&&<button onClick={onSignIn}>Sign in</button>}</section>
 const groups=Object.entries(photos.reduce((a,p)=>{const key=JSON.stringify([p.accountId||p.id,p.album]);(a[key] ||= []).push(p);return a},Object.create(null)))
 return <section className="photo-shell">
 <section className="panel photo-panel"><h2>{memberId?'Photo albums':'Photos & albums'}</h2>
 {!mineOnly&&!memberId&&<div><button aria-pressed={!mine} disabled={busy} onClick={()=>{reset();setMine(false)}}>Community photos</button><button aria-pressed={mine} disabled={busy} onClick={()=>{reset();setMine(true)}}>My albums</button></div>}
 <button disabled={busy} onClick={()=>load()}>Refresh</button>
 {mine&&!memberId&&<><p>Photos are resized on your device before upload. Only the chosen audience can view them. Public means signed-in members; photo permissions are independent of profile privacy.</p>{quota&&<small>{quota.used} / {quota.max} photo slots used{quota.pending?' · '+quota.pending+' incomplete uploads reserved':''}</small>}
 {quota?.pending>0&&<p>Incomplete uploads require owner storage review before a slot is freed.</p>}
 {deleting.map(p=><p key={p.id}>Unfinished deletion in {p.album} <button disabled={busy} onClick={()=>remove(p.id)}>Retry deletion</button></p>)}
 <form className="photo-form" onSubmit={save}>
 <label>Album<input maxLength={60} required value={form.album} disabled={busy} onChange={e=>setForm({...form,album:e.target.value})}/></label>
 <label>Caption<textarea rows={2} maxLength={500} value={form.caption} disabled={busy} onChange={e=>setForm({...form,caption:e.target.value})}/></label>
 <label>Audience<select value={form.audience} disabled={busy} onChange={e=>setForm({...form,audience:e.target.value})}><option value="private">Only me</option><option value="friends">Accepted friends</option><option value="public">All signed-in members</option></select></label>
 {!edit&&<label>Choose photo<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||quota?.used>=PHOTO.memberSlots} onChange={e=>{setFile(e.target.files?.[0]||null);e.target.value=''}}/>{file&&<small>{file.name}</small>}</label>}
 <div><button disabled={busy||!form.album.trim()||(!edit&&(!file||quota?.used>=PHOTO.memberSlots))}>{edit?'Save photo details':'Upload photo'}</button>{edit&&<button type="button" disabled={busy} onClick={reset}>Cancel</button>}</div></form></>}
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Working…</p>}
 </section>
 {!busy&&!error&&!photos.length&&<section className="panel photo-panel">No accessible photos yet.</section>}
 {groups.map(([key,items])=><section key={key} className="panel photo-panel"><h3>{items[0].album}</h3><small>{items[0].author}</small><div className="photo-grid">{items.map(p=><article key={p.id}><img src={'/api/photos?image='+p.id+(memberId?'&member='+memberId:'')} loading="lazy" decoding="async" width="960" height="720" alt={p.caption||'Album photo'}/><p>{p.caption}</p><small>{p.audience==='private'?'Only me':p.audience==='friends'?'Friends':'Signed-in members'}</small>{!p.owned&&<ReportButton kind="photo" target={p.id}/>} {p.owned&&mine&&<div><button disabled={busy} onClick={()=>{setEdit(p.id);setForm({album:p.album,caption:p.caption,audience:p.audience});window.scrollTo({top:0,behavior:'auto'})}}>Edit</button><button disabled={busy} onClick={()=>remove(p.id)}>Delete</button></div>}</article>)}</div></section>)}
 <small>Latest 50 accessible photos. Albums are grouped by member and album name.</small>
 </section>
}
