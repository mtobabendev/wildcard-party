import test from 'node:test'
import assert from 'node:assert/strict'
import {createBroadcastPeer} from '../src/live/broadcast-peer.js'
const instances=[]
class FakePeer{
 constructor(config){this.config=config;this.transceivers=[];this.ice=[];instances.push(this)}
 addTransceiver(track,options){this.transceivers.push({track,options})}
 async createOffer(){return {type:'offer',sdp:'v=0'}}
 async createAnswer(){return {type:'answer',sdp:'v=0'}}
 async setLocalDescription(desc){this.localDescription=desc}
 async setRemoteDescription(desc){this.remoteDescription=desc}
 async addIceCandidate(c){this.ice.push(c)}
 close(){this.closed=true}
}
test('host sends one-way camera and audio; viewer receives without capture and snapshots repeat safely',async()=>{
 let stopped=0
 const stream={getTracks:()=>[{id:'audio',stop(){stopped++}},{id:'video',stop(){stopped++}}]}
 let offer,answer;const tracks=[],remote={getTracks:()=>tracks,addTrack:t=>tracks.push(t)}
 const host=createBroadcastPeer({host:true,stream,configuration:{iceServers:[]},Peer:FakePeer,onSignal:s=>offer=s})
 const viewer=createBroadcastPeer({host:false,Peer:FakePeer,onSignal:s=>answer=s,makeStream:()=>remote,onRemote:s=>assert.equal(s,remote)})
 await host.start();await viewer.start()
 assert.equal(offer.description.type,'offer')
 assert.equal(instances[0].transceivers.length,2)
 assert.ok(instances[0].transceivers.every(t=>t.options.direction==='sendonly'&&t.options.streams[0]===stream))
 assert.equal(instances[1].transceivers.length,0)
 const candidate={candidate:'candidate:test'}
 await viewer.accept({...offer,candidates:[candidate],complete:true})
 await viewer.accept({...offer,candidates:[candidate],complete:true})
 assert.equal(answer.description.type,'answer')
 assert.deepEqual(instances[1].ice,[candidate,null])
 await host.accept(answer)
 assert.equal(instances[0].remoteDescription.type,'answer')
 instances[1].ontrack({track:{id:'remote-video'}});assert.equal(tracks.length,1)
 viewer.close();host.close();assert.equal(stopped,0);assert.ok(instances.every(p=>p.closed))
})
