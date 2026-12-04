// A single peer per accepted call. Signaling snapshots are idempotent.
export function createNativeRtc({caller,mode,read,write,onLocal,onRemote,onState,onError,
  mediaDevices=globalThis.navigator?.mediaDevices, Peer=globalThis.RTCPeerConnection,
  makeStream=()=>new MediaStream(), pollMs=1000, timeoutMs=60000}) {
  let closed=false, pc, local, remote, timer, deadline, disconnectTimer, dirty=false, complete=false, description=null
  let remoteDescription=false, remoteComplete=false, remoteEndApplied=false, writing=false
  const candidates=[], applied=new Set()
  const report=error=>{if(!closed){close();onError(error)}}
  function close(){
    if(closed)return
    closed=true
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
      const stream=await mediaDevices.getUserMedia({audio:true,video:mode==='video'?{width:{ideal:640},height:{ideal:360},frameRate:{ideal:15,max:24}}:false})
      if(closed){stream.getTracks().forEach(t=>t.stop());return}
      local=stream;onLocal(local)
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
    }catch(error){report(error)}
  }
  return {start,close,get local(){return local}}
}
