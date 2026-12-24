import test from 'node:test'
import assert from 'node:assert/strict'
import {createNativeRtc} from '../src/comms/native-rtc.js'
import {normalizeRtcSignal} from '../lib/rtc-signaling.js'

class Track extends EventTarget {
  constructor(kind='audio',readyState='live'){
    super();Object.assign(this,{kind,readyState,enabled:true,muted:false,id:kind,stops:0})
  }
  stop(){this.stops++;this.readyState='ended'}
  end(){this.readyState='ended';this.dispatchEvent(new Event('ended'))}
}
function stream(tracks=[]){
  return {getTracks:()=>tracks,getAudioTracks:()=>tracks.filter(t=>t.kind==='audio'),addTrack:t=>tracks.push(t)}
}
function fixture(tracks=[new Track()],overrides={}){
  let peer
  const errors=[],writes=[],states=[],remote=[]
  class Peer {
    constructor(){peer=this;this.connectionState='new';this.iceConnectionState='new';this.added=[];this.closes=0}
    addTrack(t,s){this.added.push([t,s])}
    async createOffer(){return {type:'offer',sdp:'v=0\r\n'}}
    async setLocalDescription(d){this.localDescription=d}
    async getStats(){return new Map([['out',{type:'outbound-rtp',kind:'audio',packetsSent:7}],['in',{type:'inbound-rtp',kind:'audio',packetsReceived:9}]])}
    close(){this.closes++;this.connectionState='closed'}
  }
  const local=stream(tracks)
  const session=createNativeRtc({
    caller:true,mode:'audio',Peer,makeStream:()=>stream(),
    mediaDevices:{getUserMedia:async()=>local},
    read:async()=>({configuration:{iceServers:[]},signal:null}),
    write:async s=>writes.push(s),onLocal:()=>{},onRemote:s=>remote.push(s),
    onState:s=>states.push(s),onError:e=>errors.push(e.message),
    ...overrides
  })
  return {session,local,errors,writes,states,remote,get peer(){return peer},Peer}
}

test('missing or already ended microphone fails before peer allocation and releases video tracks',async()=>{
  for(const tracks of [[new Track('video')],[new Track('audio','ended'),new Track('video')]]){
    const f=fixture(tracks)
    await f.session.start()
    assert.equal(f.peer,undefined)
    assert.match(f.errors[0],/No live microphone/)
    assert.ok(tracks.every(t=>t.stops===1))
    const d=await f.session.getDiagnostics()
    assert.equal(d.microphone,'unavailable')
    assert.equal(d.closed,true)
    assert.equal(d.received,null)
  }
})
test('live audio is attached; duplicate remote events keep a single stable stream',async()=>{
  const f=fixture()
  try{
    await f.session.start()
    assert.equal(f.peer.added[0][0],f.local.getTracks()[0])
    const audio=new Track(),video=new Track('video')
    f.peer.ontrack({track:audio});f.peer.ontrack({track:audio});f.peer.ontrack({track:video})
    assert.equal(f.remote[0],f.remote[2])
    assert.deepEqual(f.remote[2].getTracks(),[audio,video])
  }finally{f.session.close()}
})
test('diagnostics discard failed stats samples and closed peer samples',async()=>{
  const f=fixture()
  try{
    await f.session.start()
    assert.equal((await f.session.getDiagnostics()).received,9)
    f.peer.getStats=async()=>{throw new Error('unavailable')}
    let d=await f.session.getDiagnostics()
    assert.equal(d.statsAvailable,false);assert.equal(d.sent,null);assert.equal(d.received,null)
    assert.equal(d.route,'unknown')
    let resolve
    f.peer.getStats=()=>new Promise(r=>{resolve=r})
    const pending=f.session.getDiagnostics()
    f.session.close()
    resolve(new Map([['in',{type:'inbound-rtp',kind:'audio',packetsReceived:99}]]))
    d=await pending
    assert.equal(d.closed,true);assert.equal(d.connection,'closed');assert.equal(d.ice,'closed')
    assert.equal(d.statsAvailable,false);assert.equal(d.received,null)
  }finally{f.session.close()}
})
test('empty ICE generation marker is not sent as invalid candidate; null completes gathering',async()=>{
  const f=fixture()
  const candidate={candidate:'candidate:1 1 UDP 1 127.0.0.1 12345 typ host',sdpMid:'0',sdpMLineIndex:0}
  f.Peer.prototype.setLocalDescription=async function(d){
    this.localDescription=d
    this.onicecandidate({candidate:{candidate:'',toJSON:()=>({candidate:''})}})
    this.onicecandidate({candidate:{...candidate,toJSON:()=>candidate}})
    this.onicecandidate({candidate:null})
  }
  try{
    await f.session.start()
    assert.equal(f.writes.length,1)
    assert.deepEqual(f.writes[0].candidates,[candidate])
    assert.equal(f.writes[0].complete,true)
    assert.ok(normalizeRtcSignal(f.writes[0],'caller'))
  }finally{f.session.close()}
})
test('ended microphone and transport failure release tracks exactly once',async()=>{
  for(const cause of ['microphone','transport']){
    const f=fixture()
    await f.session.start()
    if(cause==='microphone')f.local.getAudioTracks()[0].end()
    else{f.peer.connectionState='failed';f.peer.onconnectionstatechange()}
    assert.match(f.errors[0],cause==='microphone'?/Microphone disconnected/:/Media connection failed/)
    assert.equal(f.peer.closes,1)
    assert.equal(f.local.getAudioTracks()[0].stops,1)
    f.session.close()
    assert.equal(f.peer.closes,1)
    assert.equal((await f.session.getDiagnostics()).closed,true)
  }
})
test('hangup during pending permission acquisition stops late stream without creating a peer',async()=>{
  let resolve,requested
  const acquiring=new Promise(r=>{requested=r})
  const track=new Track()
  const f=fixture([track],{mediaDevices:{getUserMedia:()=>{requested();return new Promise(r=>{resolve=r})}}})
  const starting=f.session.start()
  await acquiring
  f.session.close();resolve(f.local);await starting
  assert.equal(track.stops,1);assert.equal(f.peer,undefined);assert.deepEqual(f.errors,[])
})
test('hangup during pending offer does not publish or apply a late description',async()=>{
  const f=fixture()
  let resolve,started
  const creating=new Promise(r=>{started=r})
  f.Peer.prototype.createOffer=()=>{started();return new Promise(r=>{resolve=r})}
  const running=f.session.start()
  await creating
  f.session.close();resolve({type:'offer',sdp:'v=0\r\n'});await running
  assert.equal(f.peer.localDescription,undefined);assert.deepEqual(f.writes,[]);assert.deepEqual(f.errors,[])
})
