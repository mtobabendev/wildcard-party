import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createNativeRtc } from './native-rtc.js'

async function requestJson(url, options={}) {
  const response=await fetch(url,{...options,cache:'no-store'})
  const payload=await response.json().catch(()=>({}))
  if(!response.ok)throw new Error(payload.error||'Call request failed.')
  return payload
}
const post=(body,keepalive=false)=>requestJson('/api/comms/calls',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive})
// An abandoned action may have succeeded on the server. End only its exact ID;
// retry once because cleanup can race a transient network/backend failure.
async function endAbandonedCall(callId){
  if(!callId)return
  for(let attempt=0;attempt<2;attempt++){
    try{
      const result=await post({action:'end',callId},true)
      if(['ended','declined'].includes(result.call?.status))return
    }catch{/* Best effort: never apply an abandoned action to the current UI. */}
  }
}

export default function NativeCall({account,conversation}){
  const [call,setCall]=useState(null)
  const [phase,setPhase]=useState('idle')
  const [error,setError]=useState('')
  const [muted,setMuted]=useState(false)
  const [cameraEnabled,setCameraEnabled]=useState(true)
  const [playBlocked,setPlayBlocked]=useState(false)
  const [diagnostics,setDiagnostics]=useState(null)
  const [mediaReady,setMediaReady]=useState(false)
  const [playback,setPlayback]=useState('waiting')
  const localRef=useRef(null), remoteRef=useRef(null), sessionRef=useRef(null)
  const revision=useRef(0), actionBusy=useRef(false)
  const [busy,setBusy]=useState(false)
  const identity=account?.id, conversationId=conversation?.id
  // Invalidate actions at the committed conversation boundary, before a late
  // response can publish stale call state during passive effect cleanup.
  useLayoutEffect(()=>{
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
    setMediaReady(false);setPlayback('waiting')
    if(!acceptedId)return
    setPhase('connecting')
    let disposed=false,stopped=false,diagnosticTimer,previous=null,sampleEpoch=0,playEpoch=0
    const localMedia=localRef.current,remoteMedia=remoteRef.current
    const current=()=>!disposed&&!stopped
    function playbackState(){
      if(!remoteMedia?.srcObject)return 'waiting'
      if(remoteMedia.muted||remoteMedia.volume===0)return 'muted'
      if(remoteMedia.paused)return 'paused'
      return remoteMedia.readyState<2?'buffering':'playing'
    }
    function refreshPlayback(){
      if(!current())return
      const state=playbackState()
      setPlayback(state)
      if(state==='playing')setPlayBlocked(false)
      else setMediaReady(false)
    }
    async function playRemote(userGesture=false){
      if(!current()||!remoteMedia?.srcObject)return
      if(userGesture){remoteMedia.muted=false;remoteMedia.volume=1}
      const attempt=++playEpoch
      try{
        await remoteMedia.play()
        if(current()&&attempt===playEpoch)setPlayBlocked(false)
      }catch{
        if(current()&&attempt===playEpoch&&remoteMedia.paused)setPlayBlocked(true)
      }finally{
        if(current()&&attempt===playEpoch)refreshPlayback()
      }
    }
    function attachRemote(stream){
      if(!current()||!remoteMedia)return
      if(remoteMedia.srcObject!==stream){
        ++playEpoch
        remoteMedia.srcObject=stream
        remoteMedia.muted=false
        remoteMedia.volume=1
        setPlayBlocked(false)
        setMediaReady(false)
      }
      // ontrack can deliver audio and video separately into the same stream.
      if(remoteMedia.paused)playRemote()
      refreshPlayback()
    }
    function stop(){
      if(stopped)return
      stopped=true;++playEpoch;++sampleEpoch;clearTimeout(diagnosticTimer)
      session.close()
      for(const element of [localMedia,remoteMedia]){
        if(element){element.pause();element.srcObject=null}
      }
      if(!disposed){setDiagnostics(null);setMediaReady(false);setPlayBlocked(false);setPlayback('waiting')}
    }
    const session=createNativeRtc({
      caller:call.callerAccountId===identity,mode:call.mode,
      read:()=>requestJson('/api/comms/calls?rtcCallId='+encodeURIComponent(acceptedId)),
      write:signal=>post({action:'signal',callId:acceptedId,signal}),
      onLocal:stream=>{
        if(current()&&localMedia){localMedia.srcObject=stream;localMedia.play()?.catch(()=>{})}
      },
      onRemote:attachRemote,
      onState:state=>{
        if(!current())return
        setPhase(state)
        if(state!=='connected'){++sampleEpoch;previous=null;setDiagnostics(null);setMediaReady(false)}
      },
      onError:e=>{
        if(!current())return
        stop()
        setError(e.message);setPhase('failed')
        // Release the accepted server record as well as the local media.
        action('end',{callId:acceptedId},e.message)
      }
    })
    const active={session,callId:acceptedId,stop,playRemote,ended:false,ending:false}
    sessionRef.current=active
    const mediaEvents=['playing','pause','volumechange','loadeddata','emptied','waiting']
    mediaEvents.forEach(event=>remoteMedia?.addEventListener(event,refreshPlayback))
    function visibility(){
      ++sampleEpoch;previous=null
      setDiagnostics(null);setMediaReady(false)
    }
    document.addEventListener('visibilitychange',visibility)
    session.start()
    async function sample(){
      if(!current())return
      if(!document.hidden){
        const epoch=sampleEpoch
        const snapshot=await session.getDiagnostics()
        if(!current())return
        if(epoch===sampleEpoch&&!document.hidden){
          const state=playbackState()
          const received=snapshot.statsAvailable?snapshot.received:null
          const progressing=received!=null&&previous!=null&&received>previous
          previous=received
          const liveAudio=remoteMedia?.srcObject?.getAudioTracks().some(t=>t.readyState==='live'&&!t.muted)
          setDiagnostics(snapshot)
          setPlayback(state)
          if(state==='playing')setPlayBlocked(false)
          setMediaReady(snapshot.connection==='connected'&&!!liveAudio&&state==='playing'&&progressing)
        }
      }
      if(current())diagnosticTimer=setTimeout(sample,2000)
    }
    sample()
    return()=>{
      disposed=true;stop()
      document.removeEventListener('visibilitychange',visibility)
      mediaEvents.forEach(event=>remoteMedia?.removeEventListener(event,refreshPlayback))
      if(sessionRef.current===active)sessionRef.current=null
      // A conversation change/unmount must not strand an accepted server call.
      // End is participant-scoped and idempotent for this exact call ID.
      if(!active.ended&&!active.ending)void endAbandonedCall(acceptedId)
    }
  },[acceptedId,identity,conversationId])

  async function action(type,extra={},failure=''){
    if(actionBusy.current)return
    actionBusy.current=true;setBusy(true);const version=++revision.current;setError(failure)
    const active=type==='end'&&sessionRef.current?.callId===extra.callId?sessionRef.current:null
    if(active){active.ending=true;active.stop();if(!failure)setPhase('ending')}
    try{
      const result=await post({action:type,...extra})
      if(active)active.ended=['ended','declined'].includes(result.call?.status)
      if(active&&!active.ended)throw new Error('Call termination was not confirmed.')
      if(version===revision.current)setCall(['ended','declined'].includes(result.call?.status)?null:result.call||null)
      else if(['start','accept'].includes(type)&&['ringing','accepted'].includes(result.call?.status)){
        await endAbandonedCall(result.call.id)
      }
    }catch(e){
      if(version===revision.current){setError(failure?failure+' Unable to end call: '+e.message:e.message);if(active)setPhase('failed')}
      else if(active&&!active.ended)await endAbandonedCall(active.callId)
    }finally{
      if(active)active.ending=false
      actionBusy.current=false;setBusy(false)
    }
  }
  function toggleMute(){
    const next=!muted
    sessionRef.current?.session.local?.getAudioTracks().forEach(t=>{t.enabled=!next})
    setMuted(next)
  }
  function toggleCamera(){
    const next=!cameraEnabled
    sessionRef.current?.session.local?.getVideoTracks().forEach(t=>{t.enabled=next})
    setCameraEnabled(next)
  }
  const outgoing=call?.callerAccountId===identity
  const otherHandle=conversation?.otherAccount?.handle||'account'
  const video=call?.mode==='video'
  const callLabel=phase==='failed'?'CONNECTION FAILED':phase==='ending'?'ENDING CALL':
    phase==='connected'?(mediaReady?'AUDIO STREAM ACTIVE':'PEER CONNECTED - '+(playBlocked?'ENABLE AUDIO':'WAITING FOR AUDIO')):
    'CONNECTING '+(video?'VIDEO':'AUDIO')+'.'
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
      <div className="comms-call-state"><strong>{callLabel}</strong>
        <div><button type="button" disabled={phase!=='connected'} onClick={toggleMute}>{muted?'UNMUTE':'MUTE'}</button>
          {video&&<button type="button" disabled={phase!=='connected'} onClick={toggleCamera}>{cameraEnabled?'CAMERA OFF':'CAMERA ON'}</button>}
          <button type="button" disabled={busy} onClick={()=>action('end',{callId:call.id})}>HANG UP</button>
        </div>
      </div>
      {video?<div className="comms-call-video-grid"><div><small>YOU</small><video ref={localRef} autoPlay muted playsInline/></div>
        <div><small>@{otherHandle}</small><div className="comms-call-remote-media"><video ref={remoteRef} autoPlay playsInline/></div></div></div>
        :<div className="comms-call-remote-media comms-call-audio-media"><audio ref={remoteRef} autoPlay/></div>}
      <details aria-label="Call diagnostics" style={{fontSize:'0.78rem',overflowWrap:'anywhere'}}>
        <summary>Call diagnostics (local only)</summary>
        <div>Microphone: {diagnostics?.microphone||'waiting'}</div>
        <div>Peer: {diagnostics?.connection||'new'} / ICE: {diagnostics?.ice||'new'}</div>
        <div>Audio packets sent: {diagnostics?.sent??'—'} / received: {diagnostics?.received??'—'}{diagnostics&&!diagnostics.statsAvailable?' (unavailable)':''}</div>
        <div>Playback: {playBlocked?'blocked — tap Enable Call Audio':playback}</div>
        <div>Route: {diagnostics?.route||'unknown'}</div>
      </details>
      {(playBlocked||phase==='connected'&&['paused','muted'].includes(playback))&&<button type="button" onClick={()=>sessionRef.current?.playRemote(true)}>ENABLE CALL AUDIO</button>}
    </div>}
  </section>
}
