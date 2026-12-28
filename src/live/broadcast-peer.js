// One-way direct WebRTC media. Only the host supplies a stream; viewers do not request capture.
export function createBroadcastPeer({host,stream,configuration,onSignal,onState=()=>{},onRemote=()=>{},onError=()=>{},Peer=globalThis.RTCPeerConnection,makeStream=()=>new MediaStream()}){
 let closed=false,pc,description=null,complete=false,remoteApplied=false,remoteEnd=false,remoteQueue=Promise.resolve()
 const candidates=[],applied=new Set()
 const emit=()=>{if(!closed&&description)onSignal({description,candidates:[...candidates],complete})}
 function close(){
  if(closed)return
  closed=true
  if(pc){pc.onicecandidate=null;pc.ontrack=null;pc.onconnectionstatechange=null;pc.close()}
 }
 function fail(error){if(!closed){close();onError(error)}}
 async function setLocal(value){
  await pc.setLocalDescription(value)
  if(closed)return
  description={type:pc.localDescription.type,sdp:pc.localDescription.sdp}
  emit()
 }
 async function start(){
  try{
   if(!Peer)throw Error('Secure WebRTC is not available in this browser.')
   if(host&&!stream?.getTracks().length)throw Error('Host camera and microphone are unavailable.')
   pc=new Peer(configuration)
   const remote=host?null:makeStream()
   pc.onicecandidate=event=>{
    if(closed)return
    if(event.candidate){if(candidates.length<128)candidates.push(event.candidate.toJSON())}
    else complete=true
    emit()
   }
   pc.ontrack=event=>{
    if(closed||host)return
    if(!remote.getTracks().some(track=>track.id===event.track.id))remote.addTrack(event.track)
    onRemote(remote)
   }
   pc.onconnectionstatechange=()=>{
    if(closed)return
    onState(pc.connectionState)
    if(pc.connectionState==='failed')fail(Error('Direct media connection failed. Leave and try another network.'))
   }
   if(host){
    for(const track of stream.getTracks())pc.addTransceiver(track,{direction:'sendonly',streams:[stream]})
    await setLocal(await pc.createOffer())
   }
  }catch(error){fail(error)}
 }
 async function apply(signal){
  if(closed||!signal||!pc)return
  if(signal.description&&!remoteApplied){
   await pc.setRemoteDescription(signal.description)
   if(closed)return
   remoteApplied=true
   if(!host)await setLocal(await pc.createAnswer())
  }
  if(!remoteApplied)return
  for(const candidate of signal.candidates||[]){
   const key=JSON.stringify(candidate)
   if(applied.has(key))continue
   await pc.addIceCandidate(candidate)
   if(closed)return
   applied.add(key)
  }
  if(signal.complete&&!remoteEnd){await pc.addIceCandidate(null);remoteEnd=true}
 }
 function accept(signal){
  remoteQueue=remoteQueue.then(()=>apply(signal)).catch(fail)
  return remoteQueue
 }
 return {start,accept,close,get closed(){return closed}}
}
