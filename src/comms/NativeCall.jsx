import { useEffect, useRef, useState } from 'react'
import { createNativeRtc } from './native-rtc.js'

async function requestJson(url, options={}) {
  const response=await fetch(url,{...options,cache:'no-store'})
  const payload=await response.json().catch(()=>({}))
  if(!response.ok)throw new Error(payload.error||'Call request failed.')
  return payload
}
const post=body=>requestJson('/api/comms/calls',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})

export default function NativeCall({account,conversation}){
  const [call,setCall]=useState(null)
  const [phase,setPhase]=useState('idle')
  const [error,setError]=useState('')
  const [muted,setMuted]=useState(false)
  const [cameraEnabled,setCameraEnabled]=useState(true)
  const [playBlocked,setPlayBlocked]=useState(false)
  const [diagnostics,setDiagnostics]=useState(null)
  const localRef=useRef(null), remoteRef=useRef(null), sessionRef=useRef(null)
  const revision=useRef(0), actionBusy=useRef(false)
  const [busy,setBusy]=useState(false)
  const identity=account?.id, conversationId=conversation?.id
  useEffect(()=>{
    let disposed=false,timer
    setCall(null);setError('')
    async function poll(){
      if(disposed)return
      const version=revision.current
      try{
        if(!document.hidden&&!actionBusy.current){
          const result=await requestJson('/api/comms/calls?conversationId='+encodeURIComponent(conversationId))
          if(!disposed&&version===revision.current&&!actionBusy.current)setCall(result.call||null)
        }
      }catch(e){if(!disposed&&version===revision.current)setError(e.message)}
      finally{if(!disposed)timer=setTimeout(poll,document.hidden?5000:2000)}
    }
    if(identity&&conversationId)poll()
    return()=>{disposed=true;clearTimeout(timer);revision.current++}
  },[identity,conversationId])

  const acceptedId=call?.status==='accepted'&&call.conversationId===conversationId?call.id:null
  useEffect(()=>{
    setPhase('idle');setMuted(false);setCameraEnabled(true);setPlayBlocked(false);setDiagnostics(null)
    if(!acceptedId)return
    setPhase('connecting')
    let disposed=false,diagnosticTimer
    const attach=(ref,stream,remote=false)=>{
      if(disposed||!ref.current)return
      ref.current.srcObject=stream
      ref.current.play()?.catch(()=>{if(!disposed&&remote)setPlayBlocked(true)})
    }
    const session=createNativeRtc({
      caller:call.callerAccountId===identity,mode:call.mode,
      read:()=>requestJson('/api/comms/calls?rtcCallId='+encodeURIComponent(acceptedId)),
      write:signal=>post({action:'signal',callId:acceptedId,signal}),
      onLocal:stream=>attach(localRef,stream),
      onRemote:stream=>attach(remoteRef,stream,true),
      onState:setPhase,
      onError:e=>{
        if(disposed)return
        setError(e.message);setPhase('failed')
        // Keep the failure visible and permit either participant to hang up.
      }
    })
    sessionRef.current=session
    session.start()
    async function sample(){
      if(disposed)return
      if(!document.hidden){
        const snapshot=await session.getDiagnostics()
        if(disposed)return
        const media=remoteRef.current
        const playback=!media?.srcObject?'waiting':media.muted||media.volume===0?'muted':media.paused?'paused':media.readyState<2?'buffering':'playing'
        setDiagnostics({...snapshot,playback})
        if(snapshot.closed)return
      }
      if(!disposed)diagnosticTimer=setTimeout(sample,2000)
    }
    sample()
    return()=>{
      disposed=true;clearTimeout(diagnosticTimer);session.close()
      if(sessionRef.current===session)sessionRef.current=null
      if(localRef.current)localRef.current.srcObject=null
      if(remoteRef.current)remoteRef.current.srcObject=null
    }
  },[acceptedId,identity,conversationId])

  async function action(type,extra={}){
    if(actionBusy.current)return
    actionBusy.current=true;setBusy(true);const version=++revision.current;setError('')
    try{
      const result=await post({action:type,...extra})
      if(version===revision.current)setCall(['ended','declined'].includes(result.call?.status)?null:result.call||null)
    }catch(e){if(version===revision.current)setError(e.message)}
    finally{actionBusy.current=false;setBusy(false)}
  }
  function toggleMute(){
    const next=!muted
    sessionRef.current?.local?.getAudioTracks().forEach(t=>{t.enabled=!next})
    setMuted(next)
  }
  function toggleCamera(){
    const next=!cameraEnabled
    sessionRef.current?.local?.getVideoTracks().forEach(t=>{t.enabled=next})
    setCameraEnabled(next)
  }
  const outgoing=call?.callerAccountId===identity
  const otherHandle=conversation?.otherAccount?.handle||'account'
  const video=call?.mode==='video'
  return <section className="comms-call" aria-label="Conversation call controls">
    {error&&<p className="comms-call-error" role="alert">{error}</p>}
    {!call&&<div className="comms-call-actions">
      <button type="button" disabled={busy} onClick={()=>action('start',{conversationId,mode:'audio'})}>AUDIO CALL</button>
      <button type="button" disabled={busy} onClick={()=>action('start',{conversationId,mode:'video'})}>VIDEO CALL</button>
    </div>}
    {call?.status==='ringing'&&<div className="comms-call-state">
      <strong>{outgoing?'CALLING @'+otherHandle+'.':'INCOMING '+(video?'VIDEO':'AUDIO')+' CALL'}</strong>
      <div>{outgoing?<button type="button" disabled={busy} onClick={()=>action('end',{callId:call.id})}>HANG UP</button>:<>
        <button type="button" disabled={busy} onClick={()=>action('accept',{callId:call.id})}>ACCEPT</button>
        <button type="button" disabled={busy} onClick={()=>action('decline',{callId:call.id})}>DECLINE</button>
      </>}</div>
    </div>}
    {acceptedId&&<div className="comms-call-active">
      <div className="comms-call-state"><strong>{phase==='failed'?'CONNECTION FAILED':phase==='connected'?(video?'VIDEO':'AUDIO')+' PEER CONNECTED':'CONNECTING '+(video?'VIDEO':'AUDIO')+'.'}</strong>
        <div><button type="button" disabled={phase!=='connected'} onClick={toggleMute}>{muted?'UNMUTE':'MUTE'}</button>
          {video&&<button type="button" disabled={phase!=='connected'} onClick={toggleCamera}>{cameraEnabled?'CAMERA OFF':'CAMERA ON'}</button>}
          <button type="button" disabled={busy} onClick={()=>action('end',{callId:call.id})}>HANG UP</button>
        </div>
      </div>
      {video?<div className="comms-call-video-grid"><div><small>YOU</small><video ref={localRef} autoPlay muted playsInline/></div>
        <div><small>@{otherHandle}</small><div className="comms-call-remote-media"><video ref={remoteRef} autoPlay playsInline/></div></div></div>
        :<div className="comms-call-remote-media comms-call-audio-media"><audio ref={remoteRef} autoPlay/></div>}
      <details open aria-label="Call diagnostics" style={{fontSize:'0.78rem',overflowWrap:'anywhere'}}>
        <summary>Call diagnostics (local only)</summary>
        <div>Microphone: {diagnostics?.microphone||'waiting'}</div>
        <div>Peer: {diagnostics?.connection||'new'} / ICE: {diagnostics?.ice||'new'}</div>
        <div>Audio packets sent: {diagnostics?.sent??'—'} / received: {diagnostics?.received??'—'}{diagnostics&&!diagnostics.statsAvailable?' (last known / unavailable)':''}</div>
        <div>Playback: {playBlocked?'blocked — tap Enable Call Audio':diagnostics?.playback||'waiting'}</div>
        <div>Route: {diagnostics?.route||'unknown'}</div>
      </details>
      {playBlocked&&<button type="button" onClick={()=>remoteRef.current?.play().then(()=>setPlayBlocked(false)).catch(e=>setError(e.message))}>ENABLE CALL AUDIO</button>}
    </div>}
  </section>
}
