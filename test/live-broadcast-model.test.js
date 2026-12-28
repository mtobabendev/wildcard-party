import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {freshLiveState,normalizeLiveAction,transitionLive,safeLiveSnapshot,LIVE_LEASE_MS,MAX_LIVE_VIEWERS,liveStatus} from '../lib/live-broadcast-model.js'
const host={id:randomUUID(),displayName:'Host'},a={id:randomUUID(),displayName:'Viewer A'},b={id:randomUUID(),displayName:'Viewer B'}
const roomId=randomUUID(),peerA=randomUUID(),peerB=randomUUID(),now=100000
const base={area:'erica',roomId}
const action=(type,peerId=null,extra={})=>normalizeLiveAction({...base,action:type,peerId,...extra})
const newRoom=()=>({area:'erica',id:roomId,hostId:host.id,expiresAt:now+LIVE_LEASE_MS,version:0,state:freshLiveState()})
const change=(row,act,who,time=now)=>{const next=transitionLive(row,act,who,time);assert.ok(!next.error,next.error);return {...row,...next,version:row.version+1}}
const offer={description:{type:'offer',sdp:'v=0\r\n'},candidates:[],complete:true},answer={...offer,description:{...offer.description,type:'answer'}}
test('live actions validate role-specific signals, bounded input and creator IDs',()=>{
 assert.ok(action('pulse',null,{signals:[{id:peerA,signal:offer}]}))
 assert.ok(action('pulse',peerA,{signals:[{id:peerA,signal:answer}]}))
 assert.equal(action('pulse',peerA,{signals:[{id:peerB,signal:answer}]}),null)
 assert.equal(action('pulse',peerA,{signals:[{id:peerA,signal:offer}]}),null)
 assert.equal(action('pulse',null,{signals:[{id:peerA,signal:answer}]}),null)
 assert.equal(action('chat',peerA,{text:'a'.repeat(281)}),null)
 assert.equal(normalizeLiveAction({...base,area:'invalid',action:'start'}),null)
})
test('host and each viewer receive only their own peer signaling; chat hides account IDs',()=>{
 let row=newRoom()
 row=change(row,action('join',peerA),a);row=change(row,action('join',peerB),b)
 row=change(row,action('pulse',null,{signals:[{id:peerA,signal:offer}]}),host)
 row=change(row,action('pulse',peerA,{signals:[{id:peerA,signal:answer}]}),a)
 assert.equal(safeLiveSnapshot(row,a.id,peerA,now).signal.description.type,'offer')
 assert.equal(safeLiveSnapshot(row,b.id,peerB,now).signal,null)
 assert.equal(safeLiveSnapshot(row,b.id,peerA,now),null)
 assert.equal(safeLiveSnapshot(row,host.id,null,now).peers[0].signal.description.type,'answer')
 assert.equal(transitionLive(row,action('pulse',peerA,{signals:[]}),b,now).status,403)
 assert.equal(transitionLive(row,action('end'),b,now).status,403)
 row=change(row,action('chat',peerA,{text:'❤️'}),a)
 const snapshot=safeLiveSnapshot(row,b.id,peerB,now)
 assert.equal(snapshot.chat[0].text,'❤️');assert.equal(snapshot.chat[0].authorId,undefined)
 assert.equal(transitionLive(row,action('chat',peerA,{text:'again'}),a,now+100).status,429)
})
test('viewer capacity, same-account reconnect, expiry, and explicit end',()=>{
 let row=newRoom();const people=Array.from({length:MAX_LIVE_VIEWERS},()=>({id:randomUUID()}))
 for(const user of people)row=change(row,action('join',randomUUID()),user)
 assert.equal(transitionLive(row,action('join',randomUUID()),a,now).status,409)
 row=change(row,action('join',randomUUID()),people[0])
 assert.equal(row.state.peers.length,MAX_LIVE_VIEWERS)
 row=change(row,action('pulse',null,{signals:[]}),host,now+15000)
 assert.equal(liveStatus(row,now+LIVE_LEASE_MS+1).viewers,0)
 assert.equal(liveStatus(newRoom(),now+LIVE_LEASE_MS).live,false)
 assert.deepEqual(transitionLive(row,action('end'),host,now+15000),{ended:true})
})
