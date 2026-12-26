import {useRef,useState} from 'react'
import ReportButton from '../profiles/ReportButton.jsx'

export default function ConversationMenu({conversation,onPreferences,onBlock}) {
 const dialog=useRef(null),trigger=useRef(null)
 const [open,setOpen]=useState(false),[nickname,setNickname]=useState(''),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(''),[confirmBlock,setConfirmBlock]=useState(false)
 const other=conversation.otherAccount, preferences=conversation.preferences||{}
 const profileUrl='https://party.wildcarddev.com/?member='+encodeURIComponent(other?.id||'')
 function show(){setNickname(preferences.nickname||'');setFeedback('');setConfirmBlock(false);dialog.current?.showModal();setOpen(true)}
 function close(){dialog.current?.close()}
 async function run(action){if(busy)return;setBusy(true);setFeedback('');try{await action()}catch(error){setFeedback(error.message||'Could not complete that action.')}finally{setBusy(false)}}
 async function copy(){try{await navigator.clipboard.writeText(profileUrl);setFeedback('Profile link copied.')}catch{setFeedback(profileUrl)}}
 return <>
  <button ref={trigger} type="button" className="comms-conversation-menu-trigger" aria-label="Conversation options" aria-haspopup="dialog" aria-expanded={open} onClick={show}>⋮</button>
  <dialog ref={dialog} className="comms-conversation-drawer" aria-label="Conversation options" onClose={()=>{setOpen(false);trigger.current?.focus()}} onClick={event=>{if(event.target===dialog.current)close()}}>
   <div className="comms-conversation-drawer-panel">
    <header><div><small>♠ WILDCARD MESSENGER</small><h2>{preferences.nickname||other?.displayName||'Conversation'}</h2><small>@{other?.handle}</small></div><button type="button" aria-label="Close conversation options" onClick={close}>×</button></header>
    <section aria-label="Profile actions">
     <a href={profileUrl} target="_blank" rel="noopener noreferrer">View member profile ↗</a>
     <button type="button" disabled={busy} onClick={copy}>Copy profile link</button>
    </section>
    <form onSubmit={event=>{event.preventDefault();run(async()=>{await onPreferences({nickname});setFeedback('Nickname saved.')})}}>
     <label>Private nickname<input value={nickname} maxLength={80} onChange={event=>setNickname(event.target.value)} placeholder={other?.displayName}/></label>
     <button type="submit" disabled={busy||nickname.trim()===(preferences.nickname||'')}>Save nickname</button>
    </form>
    <section aria-label="Conversation settings">
     <button type="button" disabled={busy} aria-pressed={!!preferences.favorite} onClick={()=>run(()=>onPreferences({favorite:!preferences.favorite}))}>{preferences.favorite?'Remove from favorites':'Add to favorites'}</button>
     <button type="button" disabled={busy} aria-pressed={!!preferences.muted} onClick={()=>run(()=>onPreferences({muted:!preferences.muted}))}>{preferences.muted?'Unmute notifications':'Mute notifications'}</button>
     <button type="button" disabled={busy} onClick={()=>run(async()=>{await onPreferences({archived:!preferences.archived});close()})}>{preferences.archived?'Restore to inbox':'Archive chat'}</button>
    </section>
    <section aria-label="Safety settings">
     <button type="button" disabled={busy} aria-pressed={!!preferences.restricted} onClick={()=>run(async()=>{await onPreferences({restricted:!preferences.restricted});close()})}>{preferences.restricted?'Remove restriction':'Restrict chat'}</button>
     <small>Restricted chats go into their own inbox filter and stop sending notifications. The member can still message you.</small>
     <ReportButton kind="conversation" target={conversation.id} description="The Owner receives the member handle and your reason, not your private messages." />
     {!confirmBlock?<button type="button" disabled={busy||(other?.isAutomated&&!other?.isCreatorAssistant)} onClick={()=>setConfirmBlock(true)}>Block member</button>:<><p>Block this member from contacting you? You can unblock them in Friends.</p><button type="button" disabled={busy} onClick={()=>run(onBlock)}>Confirm block</button><button type="button" disabled={busy} onClick={()=>setConfirmBlock(false)}>Cancel</button></>}
    </section>
    {feedback&&<p className="comms-drawer-feedback" role="status">{feedback}</p>}
   </div>
  </dialog>
 </>
}
