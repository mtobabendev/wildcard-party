import {useEffect,useRef,useState} from 'react'
import {ProfilePrivacy} from './ConnectedProfile.jsx'
import './account-settings.css'
const sections=[['profile','Profile & preferences'],['posts','Public posts'],['comments','Public comments'],['restrictedPosts','Restricted posts'],['photos','Photo metadata'],['friendships','Friendship records'],['wardMemberships','Ward memberships'],['wardPosts','Ward posts'],['wardComments','Ward comments'],['events','Hosted events'],['rsvps','RSVPs'],['invitations','Received event invitations'],['reactionsAndSaves','Reactions & saved posts'],['wardReactions','Ward reactions'],['sentMessages','Sent messages & attachment metadata']]
async function json(url,opts){const r=await fetch(url,opts),p=await r.json();if(!r.ok)throw Error(p.error||'Account settings unavailable.');return p}
export default function AccountSettings({account,onSignIn,onBack,onProfile}){
 const [sessions,setSessions]=useState([]),[busy,setBusy]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[oldPassword,setOld]=useState(''),[newPassword,setNew]=useState(''),[confirmPassword,setConfirm]=useState(''),[section,setSection]=useState('profile'),[offset,setOffset]=useState(0),[complete,setComplete]=useState(false)
 const ctrl=useRef(null),alive=useRef(false)
 async function load(){
  ctrl.current?.abort();const c=new AbortController();ctrl.current=c;setBusy(true);setError('')
  try{const p=await json('/api/account-settings',{signal:c.signal});if(!c.signal.aborted)setSessions(p.sessions)}
  catch(e){if(!c.signal.aborted)setError(e.message)}finally{if(!c.signal.aborted)setBusy(false)}
 }
 useEffect(()=>{alive.current=true;if(account)load();return()=>{alive.current=false;ctrl.current?.abort()}},[account?.id])
 async function action(action,data={}){
  if(busy)return;setBusy(true);setError('');setNotice('')
  try{
   const p=await json('/api/account-settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data})})
   if(!alive.current)return
   if(action==='export'){
    const blob=new Blob([JSON.stringify(p,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='wildcard-'+section+'-'+(offset+1)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
    if(p.nextOffset===null)setComplete(true);else setOffset(p.nextOffset)
    setNotice('Export page prepared. Check your downloads.')
   }else{
    setOld('');setNew('');setConfirm('');setNotice(action==='password'?'Password changed. Other existing sessions revoked.':'Session access revoked.')
    await load()
   }
  }catch(e){if(alive.current)setError(e.message)}finally{if(alive.current)setBusy(false)}
 }
 if(!account)return <section className="panel account-settings"><h2>Account settings</h2><p>Sign in to manage your account.</p><button onClick={onSignIn}>Sign in</button><button onClick={onBack}>Back</button></section>
 return <section className="account-settings"><section className="panel settings-panel"><h2>♠ Account settings</h2><p>@{account.handle}</p><div className="settings-actions"><button onClick={onBack}>← Feed</button><button onClick={onProfile}>Edit profile</button><button disabled={busy} onClick={load}>Refresh sessions</button></div>{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</section>
 <ProfilePrivacy key={account.id}/>
 <section className="panel settings-panel"><h3>Password</h3><p>Changing your password revokes other existing WildCard sessions, including linked device grants that depend on them. This browser stays signed in.</p><form onSubmit={e=>{e.preventDefault();if(newPassword!==confirmPassword){setError('New passwords do not match.');return}if(window.confirm('Change your password and sign out other sessions?'))action('password',{currentPassword:oldPassword,newPassword})}}><label>Current password<input type="password" autoComplete="current-password" value={oldPassword} onChange={e=>setOld(e.target.value)} required minLength={10} maxLength={128}/></label><label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNew(e.target.value)} required minLength={10} maxLength={128}/></label><label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirm(e.target.value)} required minLength={10} maxLength={128}/></label><button disabled={busy||!oldPassword||newPassword.length<10||newPassword!==confirmPassword}>Change password</button></form></section>
 <section className="panel settings-panel"><h3>Active sessions</h3><small>Up to 100 unexpired sessions. Creation and expiration times are available; device names and reliable last activity are not recorded.</small>{busy&&!sessions.length&&<p role="status">Loading sessions…</p>}{sessions.map(s=><div className="settings-session" key={s.id}><div><strong>{s.current?'This browser':'Other session'}</strong><small>Created {new Date(s.createdAt).toLocaleString()}</small><small>Expires {new Date(s.expiresAt).toLocaleString()}</small></div>{!s.current&&<button disabled={busy} onClick={()=>{if(window.confirm('Revoke this session?'))action('revoke',{id:s.id})}}>Revoke</button>}</div>)}<button disabled={busy} onClick={()=>{if(window.confirm('Sign out all other sessions?'))action('revokeOthers')}}>Sign out other sessions</button></section>
 <section className="panel settings-panel"><h3>Personal data export</h3><p>Download your own Party records in JSON. Each page contains up to 100 records. This is a section-by-section export, not a complete account backup; media files, received message bodies, other people's data and credentials are excluded.</p><label>Export section<select disabled={busy} value={section} onChange={e=>{setSection(e.target.value);setOffset(0);setComplete(false)}}>{sections.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><small>{complete?'Last page requested.':offset?'Next page begins at record '+(offset+1):'First page'}. Keep exported files private.</small><div className="settings-actions"><button disabled={busy||complete} onClick={()=>action('export',{section,offset})}>Download {offset?'next':'first'} page</button><button disabled={busy} onClick={()=>{setOffset(0);setComplete(false)}}>Start over</button></div></section>
 <section className="panel settings-panel"><h3>Recovery</h3><p>Save your current credentials in a trusted password manager or secure offline record. You can change your password while signed in if you know the current password. Forgotten-password self-service is not enabled yet; there is no verified recovery channel. Never share your password with staff or in chat.</p></section></section>
}
