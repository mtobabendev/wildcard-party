// Only aggregate counters and candidate types leave the peer diagnostics helper.
export function summarizeRtcStats(stats) {
  let sent=0,received=0,sawSent=false,sawReceived=false,pair=null
  for(const report of stats.values()){
    if(report.type==='outbound-rtp'&&(report.kind||report.mediaType)==='audio'&&typeof report.packetsSent==='number'){
      sent+=report.packetsSent;sawSent=true
    }
    if(report.type==='inbound-rtp'&&(report.kind||report.mediaType)==='audio'&&typeof report.packetsReceived==='number'){
      received+=report.packetsReceived;sawReceived=true
    }
    if(report.type==='transport'&&report.selectedCandidatePairId)pair=stats.get(report.selectedCandidatePairId)||pair
  }
  if(!pair)pair=[...stats.values()].find(r=>r.type==='candidate-pair'&&r.selected===true)
  const localType=pair&&stats.get(pair.localCandidateId)?.candidateType
  const remoteType=pair&&stats.get(pair.remoteCandidateId)?.candidateType
  const route=localType==='relay'||remoteType==='relay'?'relay':
    ['host','srflx','prflx'].includes(localType)&&['host','srflx','prflx'].includes(remoteType)?'direct':'unknown'
  return {sent:sawSent?sent:null,received:sawReceived?received:null,route}
}

// A single peer per accepted call. Signaling snapshots are idempotent.
export function createNativeRtc({caller,mode,read,write,onLocal,onRemote,onState,onError,
  mediaDevices=globalThis.navigator?.mediaDevices, Peer=globalThis.RTCPeerConnection,
  makeStream=()=>new MediaStream(), pollMs=1000, timeoutMs=60000}) {
  let closed=false, pc, local, remote, timer, deadline, disconnectTimer, dirty=false, complete=false, description=null
  let remoteDescription=false, remoteComplete=false, remoteEndApplied=false, writing=false
  const candidates=[], applied=new Set()
  let capture='waiting', lastStats={sent:null,received:null,route:'unknown'}, finalState=null
  async function getDiagnostics(){
    const track=local?.getAudioTracks()[0]
    const microphone=closed?capture:track?(track.readyState==='ended'?'ended':!track.enabled?'muted':track.muted?'source muted':'active'):capture
    const connection=finalState?.connection||pc?.connectionState||'new'
    const ice=finalState?.ice||pc?.iceConnectionState||'new'
    let statsAvailable=false
    if(pc&&!closed){
      try{
        const stats=await pc.getStats()
        if(!closed){lastStats=summarizeRtcStats(stats);statsAvailable=true}
      }catch{/* Unsupported or closed peer; leave counters unavailable. */}
    }
    return {microphone,connection,ice,...lastStats,statsAvailable,closed}
  }
  const report=error=>{if(!closed){close();onError(error)}}
  function close(){
    if(closed)return
    finalState={connection:pc?.connectionState||'new',ice:pc?.iceConnectionState||'new'}
    closed=true
    if(capture==='active')capture='ended'
    clearTimeout(timer);clearTimeout(deadline);clearTimeout(disconnectTimer)
    if(pc){pc.onicecandidate=null;pc.ontrack=null;pc.onconnectionstatechange=null;pc.close()}
    local?.getTracks().forEach(track=>track.stop())
  }
  function snapshot(){return {description,candidates:[...candidates],complete}}
  async function flush(){
    if(closed||writing||!dirty||!description)return
    writing=true;dirty=false
    try{await write(snapshot())}catch(error){if(!closed){dirty=true;throw error}}finally{writing=false}
  }
  async function apply(signal){
    if(!signal||closed)return
    if(signal.description&&!remoteDescription){
      await pc.setRemoteDescription(signal.description)
      if(closed)return
      remoteDescription=true
      if(!caller){
        await pc.setLocalDescription(await pc.createAnswer())
        if(closed)return
        description={type:pc.localDescription.type,sdp:pc.localDescription.sdp};dirty=true
      }
    }
    if(!remoteDescription)return
    for(const candidate of signal.candidates||[]){
      const key=JSON.stringify(candidate)
      if(applied.has(key))continue
      await pc.addIceCandidate(candidate)
      if(closed)return
      applied.add(key)
    }
    if(signal.complete&&!remoteEndApplied){
      await pc.addIceCandidate(null)
      remoteEndApplied=true
    }
    remoteComplete=!!signal.complete
  }
  async function tick(){
    if(closed)return
    try{
      await flush()
      const result=await read()
      if(closed)return
      await apply(result.signal)
      await flush()
      if(closed)return
      if(pc.connectionState==='connected'&&complete&&remoteComplete&&!dirty)return
      timer=setTimeout(tick,pollMs)
    }catch(error){report(error)}
  }
  async function start(){
    try{
      if(!mediaDevices?.getUserMedia||!Peer)throw new Error('This browser does not support secure WebRTC calls.')
      deadline=setTimeout(()=>report(new Error('Media connection timed out. Try another network or configure TURN fallback.')),timeoutMs)
      const initial=await read()
      if(closed)return
      capture='requesting'
      const stream=await mediaDevices.getUserMedia({audio:true,video:mode==='video'?{width:{ideal:640},height:{ideal:360},frameRate:{ideal:15,max:24}}:false})
      if(closed){stream.getTracks().forEach(t=>t.stop());return}
      local=stream;capture=local.getAudioTracks().length?'active':'unavailable';onLocal(local)
      pc=new Peer(initial.configuration)
      remote=makeStream()
      pc.ontrack=event=>{
        if(closed)return
        if(!remote.getTracks().some(t=>t.id===event.track.id))remote.addTrack(event.track)
        onRemote(remote)
      }
      pc.onicecandidate=event=>{
        if(closed)return
        if(event.candidate)candidates.push(event.candidate.toJSON())
        else complete=true
        dirty=true
      }
      pc.onconnectionstatechange=()=>{
        if(closed)return
        const state=pc.connectionState
        if(state==='connected'){clearTimeout(deadline);clearTimeout(disconnectTimer);onState('connected')}
        else if(state==='failed'){report(new Error('Media connection failed. Try another network or configure TURN fallback.'))}
        else if(state==='disconnected'){
          onState('connecting');clearTimeout(disconnectTimer)
          disconnectTimer=setTimeout(()=>report(new Error('Media connection was interrupted. Please redial.')),15000)
        }
      }
      local.getTracks().forEach(track=>pc.addTrack(track,local))
      if(caller){
        await pc.setLocalDescription(await pc.createOffer())
        if(closed)return
        description={type:pc.localDescription.type,sdp:pc.localDescription.sdp};dirty=true
      }
      await apply(initial.signal)
      await tick()
    }catch(error){
      if(capture==='requesting')capture=['NotAllowedError','SecurityError','PermissionDeniedError'].includes(error?.name)?'blocked':'unavailable'
      report(error)
    }
  }
  return {start,close,getDiagnostics,get local(){return local}}
}
