import {useEffect,useRef,useState} from 'react'
import {createBroadcastPeer} from './broadcast-peer.js'
import './BroadcastStudio.css'
const AREAS=['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn']
const REACTIONS=['❤️','🔥','👏','🤯']
const endpoint='/api/afterhours/live'
const title=area=>area[0].toUpperCase()+area.slice(1)
async function request(url,options={}){
 const response=await fetch(url,{credentials:'same-origin',cache:'no-store',...options})
 const data=await response.json().catch(()=>({}))
 if(!response.ok)throw Object.assign(Error(data.error||'Live service unavailable.'),{status:response.status})
 return data
}
const post=(body,keepalive=false)=>request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive})
const initialArea=()=>{const area=new URLSearchParams(window.location.search).get('area');return AREAS.includes(area)?area:'penny'}
function payload(session,action,extra={}){
 return {action,area:session.area,roomId:session.roomId,...(session.peerId?{peerId:session.peerId}:{}),...extra}
}
function release(session){
 if(!session||session.closed)return
 session.closed=true;clearTimeout(session.timer)
 session.peers.forEach(peer=>peer.close());session.peers.clear()
 session.stream?.getTracks().forEach(track=>track.stop())
 // Best effort on navigation; a missing heartbeat also expires the room or viewer.
 return post(payload(session,session.host?'end':'leave'),true).catch(()=>{})
}
export default function BroadcastStudio(){
 const [area,setArea]=useState(initialArea),[access,setAccess]=useState(null),[error,setError]=useState('')
 const [busy,setBusy]=useState(false),[info,setInfo]=useState(null),[media,setMedia]=useState(null),[phase,setPhase]=useState('')
 const [muted,setMuted]=useState(false),[camera,setCamera]=useState(true),[blocked,setBlocked]=useState(false)
 const [draft,setDraft]=useState(''),[chatBusy,setChatBusy]=useState(false)
 const identity=useRef(null),mounted=useRef(false),video=useRef(null),pendingStart=useRef(false),accessRequest=useRef(0)
 const name=title(area)
 function stop(message=''){
  const s=identity.current;identity.current=null;const done=release(s);setInfo(null);setMedia(null);setPhase('');setBlocked(false)
  if(message)setError(message)
  return Promise.resolve(done)
 }
 useEffect(()=>{
  mounted.current=true
  function pageHide(){const s=identity.current;identity.current=null;release(s);if(mounted.current){setInfo(null);setMedia(null)}}
  window.addEventListener('pagehide',pageHide)
  return()=>{mounted.current=false;window.removeEventListener('pagehide',pageHide);const s=identity.current;identity.current=null;release(s)}
 },[])
 async function refresh(selected=area){
  const ticket=++accessRequest.current
  try{
   const data=await request(endpoint+'?session=1&area='+encodeURIComponent(selected))
   if(mounted.current&&ticket===accessRequest.current)setAccess(data)
  }catch(e){
   if(mounted.current&&ticket===accessRequest.current){setAccess({login:e.status===401});if(e.status!==401)setError(e.message)}
  }
 }
 useEffect(()=>{
  setAccess(null);setError('');refresh(area)
  const id=setInterval(()=>{if(!identity.current&&!pendingStart.current&&!document.hidden)refresh(area)},10000)
  return()=>{clearInterval(id);accessRequest.current++}
 },[area])
 useEffect(()=>{
  if(!video.current)return
  const node=video.current
  if(node.srcObject!==media)node.srcObject=media
  if(media)node.play()?.catch(()=>{if(mounted.current&&node.srcObject===media)setBlocked(true)})
  else setBlocked(false)
 },[media])
 function attachPeer(s,id){
  const existing=s.peers.get(id)
  if(existing)return existing
  const peer=createBroadcastPeer({host:s.host,stream:s.stream,configuration:s.configuration,
   onSignal:signal=>{if(identity.current===s)s.pending.set(id,signal)},
   onRemote:stream=>{if(identity.current===s)setMedia(stream)},
   onState:state=>{if(identity.current===s&&!s.host)setPhase(state==='connected'?'Connected':state==='disconnected'?'Connection interrupted':'Connecting…')},
   onError:e=>{if(identity.current===s&&!s.host){setPhase('Connection failed');setError(e.message)}}
  })
  s.peers.set(id,peer);peer.start()
  return peer
 }
 function receive(s,snapshot){
  if(identity.current!==s||s.closed||!snapshot||snapshot.version<(s.version??-1))return
  s.version=snapshot.version;setInfo(snapshot)
  if(s.host){
   const ids=new Set(snapshot.peers.map(p=>p.id))
   for(const [id,peer] of s.peers)if(!ids.has(id)){peer.close();s.peers.delete(id);s.pending.delete(id)}
   for(const item of snapshot.peers)attachPeer(s,item.id).accept(item.signal)
  }else attachPeer(s,s.peerId).accept(snapshot.signal)
 }
 async function pulse(s){
  if(identity.current!==s||s.closed)return
  const sent=[...s.pending].map(([id,signal])=>({id,signal}))
  try{
   const result=await post(payload(s,'pulse',{signals:sent}))
   if(identity.current!==s||s.closed)return
   for(const item of sent)if(s.pending.get(item.id)===item.signal)s.pending.delete(item.id)
   s.lastGood=Date.now();receive(s,result.snapshot)
  }catch(e){
   if(identity.current!==s||s.closed)return
   if([401,403,404].includes(e.status)||Date.now()-s.lastGood>12500){stop(e.message).then(()=>refresh(s.area));return}
  }
  if(identity.current===s&&!s.closed)s.timer=setTimeout(()=>pulse(s),1500)
 }
 async function begin(host){
  if(pendingStart.current||identity.current)return
  pendingStart.current=true;setBusy(true);setError('');let stream=null,s=null
  try{
   if(!window.isSecureContext||!window.RTCPeerConnection)throw Error('This browser does not support secure WebRTC.')
   if(host){
    if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera and microphone access is unavailable.')
    stream=await navigator.mediaDevices.getUserMedia({audio:true,video:{width:{ideal:640},height:{ideal:360},frameRate:{ideal:15,max:24}}})
    if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return}
    if(!stream.getVideoTracks().length||!stream.getAudioTracks().length)throw Error('Both camera and microphone are required to start live.')
   }
   const roomId=host?crypto.randomUUID():access?.rooms?.[0]?.roomId
   if(!roomId)throw Error('No broadcast is currently available.')
   s={host,area,roomId,peerId:host?null:crypto.randomUUID(),stream,peers:new Map(),pending:new Map(),closed:false}
   const result=await post(payload(s,host?'start':'join'))
   if(!mounted.current){release(s);return}
   if(!result.snapshot)throw Error('The broadcast could not be opened.')
   s.configuration=result.configuration;s.lastGood=Date.now();identity.current=s
   setMuted(false);setCamera(true);setBlocked(false);setPhase(host?'Broadcasting':'Connecting…')
   if(host){setMedia(stream);for(const track of stream.getTracks())track.addEventListener('ended',()=>{if(identity.current===s){stop('Camera or microphone disconnected. Broadcast ended.').then(()=>refresh(area))}},{once:true})}
   receive(s,result.snapshot);pulse(s)
  }catch(e){if(s)release(s);else stream?.getTracks().forEach(t=>t.stop());if(mounted.current)setError(e.message)}
  finally{pendingStart.current=false;if(mounted.current)setBusy(false)}
 }
 async function send(text){
  const s=identity.current;if(!s||chatBusy||!text.trim())return
  setChatBusy(true)
  try{const result=await post(payload(s,'chat',{text:text.trim()}));if(identity.current===s){setDraft('');receive(s,result.snapshot)}}
  catch(e){if(identity.current===s)setError(e.message)}
  finally{if(mounted.current)setChatBusy(false)}
 }
 function mute(){const s=identity.current;if(!s?.host)return;s.stream.getAudioTracks().forEach(t=>t.enabled=muted);setMuted(!muted)}
 function toggleCamera(){const s=identity.current;if(!s?.host)return;s.stream.getVideoTracks().forEach(t=>t.enabled=!camera);setCamera(!camera)}
 const host=info?.role==='host',available=access?.rooms?.[0]
 return <main className="live-studio">
  <header><a href={'https://www.wildcarddev.com/'+area+'/after-hours'}>← {name} After Hours</a><h1>♠ {name} Live studio</h1></header>
  <label>Creator <select value={area} disabled={busy||Boolean(info)} onChange={e=>setArea(e.target.value)}>{AREAS.map(a=><option key={a} value={a}>{title(a)}</option>)}</select></label>
  <p className="live-studio__status" role="status">{info?(host?'● Broadcasting · ':phase+' · ')+info.viewers+'/4 viewers':available?'● Live · '+available.viewers+'/4 viewers':'Off air'}</p>
  {error&&<p role="alert">{error}</p>}
  {access?.login?<p><a href="/?app=messenger">Sign in to Messenger</a>, then return to this page.</p>:!access?<p>Checking creator access…</p>:null}
  {!info&&access?.canHost&&!available&&<><p>Start your camera and microphone to host a private, one-way broadcast. Approved subscribers can join. No recording.</p><button type="button" disabled={busy} onClick={()=>begin(true)}>{busy?'Requesting camera…':'Start Live'}</button></>}
  {!info&&access?.canWatch&&available&&<button type="button" disabled={busy||available.viewers>=4} onClick={()=>begin(false)}>{busy?'Joining…':available.viewers>=4?'Broadcast full':'Watch Live'}</button>}
  {!info&&access&&!access.login&&!access.canWatch&&<p>Only approved creator subscribers can watch. <a href={'https://www.wildcarddev.com/'+area+'/after-hours'}>Open creator profile</a>.</p>}
  {!info&&access&&!access.login&&!available&&!access.canHost&&<p>There is no active broadcast right now.</p>}
  <section hidden={!info} aria-label="Live video" className="live-studio__video">
   <video ref={video} autoPlay playsInline muted={Boolean(host)} controls={!host} aria-label={host?'Local camera preview':'Live broadcast'} />
   {blocked&&!host&&<button type="button" onClick={()=>video.current?.play().then(()=>setBlocked(false)).catch(e=>setError(e.message))}>Enable playback / audio</button>}
   <div className="live-studio__controls">{host&&<><button type="button" onClick={mute}>{muted?'Unmute microphone':'Mute microphone'}</button><button type="button" onClick={toggleCamera}>{camera?'Camera off':'Camera on'}</button></>}
    <button type="button" className="live-studio__end" onClick={()=>stop().then(()=>refresh(area))}>{host?'End Live':'Leave Live'}</button>
   </div>
  </section>
  {info&&<section aria-label="Live chat" className="live-studio__chat">
   <h2>Live chat</h2><div className="live-studio__messages">{info.chat.map(m=><p key={m.id}><strong>{m.author}</strong> {m.text}</p>)}</div>
   <div className="live-studio__controls">{REACTIONS.map(emoji=><button type="button" key={emoji} disabled={chatBusy} onClick={()=>send(emoji)} aria-label={'Send '+emoji+' reaction'}>{emoji}</button>)}</div>
   <form onSubmit={e=>{e.preventDefault();send(draft)}}><label>Message <input value={draft} maxLength={280} onChange={e=>setDraft(e.target.value)} placeholder="Join the conversation"/></label><button disabled={chatBusy||!draft.trim()} type="submit">Send</button></form>
  </section>}
  <p className="live-studio__note">Direct WebRTC · up to four viewers · video is not recorded. Some networks may require the existing TURN configuration.</p>
 </main>
}
