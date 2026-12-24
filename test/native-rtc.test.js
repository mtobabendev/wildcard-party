import test from 'node:test'
import assert from 'node:assert/strict'
import {summarizeRtcStats,createNativeRtc} from '../src/comms/native-rtc.js'

test('call diagnostics expose audio totals and selected route without raw addresses',()=>{
 const stats=new Map([
  ['out1',{type:'outbound-rtp',kind:'audio',packetsSent:12}],
  ['out2',{type:'outbound-rtp',mediaType:'audio',packetsSent:8}],
  ['in1',{type:'inbound-rtp',kind:'audio',packetsReceived:17}],
  ['video',{type:'inbound-rtp',kind:'video',packetsReceived:1000}],
  ['transport',{type:'transport',selectedCandidatePairId:'pair'}],
  ['pair',{type:'candidate-pair',localCandidateId:'local',remoteCandidateId:'remote'}],
  ['local',{type:'local-candidate',candidateType:'host',address:'192.0.2.1'}],
  ['remote',{type:'remote-candidate',candidateType:'srflx',address:'192.0.2.2'}]
 ])
 assert.deepEqual(summarizeRtcStats(stats),{sent:20,received:17,route:'direct'})
 stats.get('remote').candidateType='relay'
 assert.equal(summarizeRtcStats(stats).route,'relay')
 stats.delete('transport')
 assert.equal(summarizeRtcStats(stats).route,'unknown')
 assert.deepEqual(summarizeRtcStats(new Map()),{sent:null,received:null,route:'unknown'})
})

test('denied microphone remains visible in diagnostics after session failure',async()=>{
 let failure
 const session=createNativeRtc({caller:true,mode:'audio',Peer:class {},
  mediaDevices:{getUserMedia:async()=>{throw Object.assign(new Error('Denied'),{name:'NotAllowedError'})}},
  read:async()=>({configuration:{}}),onError:error=>{failure=error.message}})
 await session.start()
 assert.equal(failure,'Denied')
 const snapshot=await session.getDiagnostics()
 assert.equal(snapshot.microphone,'blocked')
 assert.equal(snapshot.closed,true)
 assert.equal(snapshot.statsAvailable,false)
})
import {normalizeRtcSignal,rtcConfiguration} from '../lib/rtc-signaling.js'
const candidate={candidate:'candidate:1 1 UDP 2122260223 127.0.0.1 12345 typ host',sdpMid:'0',sdpMLineIndex:0}
const offer={description:{type:'offer',sdp:'v=0\r\n'},candidates:[candidate],complete:true}
test('only correct participant role can publish its description',()=>{
 assert.equal(normalizeRtcSignal(offer,'caller').description.type,'offer')
 assert.equal(normalizeRtcSignal(offer,'callee'),null)
 assert.equal(normalizeRtcSignal({...offer,description:{type:'answer',sdp:'v=0\r\n'}},'callee').description.type,'answer')
})
test('bounded and validated candidate snapshots',()=>{
 assert.equal(normalizeRtcSignal({...offer,candidates:Array(129).fill(candidate)},'caller'),null)
 assert.equal(normalizeRtcSignal({...offer,candidates:[{...candidate,sdpMLineIndex:-1}]},'caller'),null)
 assert.equal(normalizeRtcSignal({...offer,candidates:[{...candidate,candidate:'invalid'}]},'caller'),null)
 assert.equal(normalizeRtcSignal({...offer,description:{type:'offer',sdp:'x'.repeat(70000)}},'caller'),null)
})
test('direct routing is default, optional TURN uses expiring credentials',()=>{
 const direct=rtcConfiguration('account',{},0)
 assert.equal(direct.iceTransportPolicy,'all')
 assert.equal(direct.iceServers.length,1)
 const turn=rtcConfiguration('account',{RTC_TURN_URLS:'turn:relay.example:3478,turns:relay.example:5349',RTC_TURN_SECRET:'test-secret'},0)
 assert.equal(turn.iceTransportPolicy,'all')
 assert.equal(turn.iceServers[1].username,'3600:account')
 assert.notEqual(turn.iceServers[1].credential,'test-secret')
 assert.equal(rtcConfiguration('account',{RTC_TURN_URLS:'https://invalid',RTC_TURN_SECRET:'test-secret'},0).iceServers.length,1)
})

import {randomUUID} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import pg from 'pg'
import {ensureSocialSchema} from '../lib/social-db.js'
import {registerAccount,createSession,ensureIdentitySchema} from '../lib/auth-db.js'
import {openConversation,ensureCommsSchema} from '../lib/comms-db.js'
import calls from '../api/comms/calls.js'

test('isolated PostgreSQL: authenticated signal exchange, participant isolation and hangup', {
 skip:!process.env.PARTY_RTC_TEST_URL
},async()=>{
 const url=process.env.PARTY_RTC_TEST_URL
 assert.equal(url,'postgresql://party_test:party_test@127.0.0.1:5432/party_test')
 process.env.PARTY_DATABASE_URL=url
 await ensureIdentitySchema()
 await ensureSocialSchema()
 await ensureCommsSchema()
 const setup=new pg.Pool({connectionString:url})
 try {
  for(const name of ['007_party_friendships.sql','008_party_profile_privacy.sql','009_party_post_engagement.sql']){
   await setup.query(readFileSync(new URL('../db/'+name,import.meta.url),'utf8'))
  }
 } finally { await setup.end() }
 function response(){
  const out={headers:{},code:0,data:null}
  const res={setHeader:(k,v)=>out.headers[k]=v,status:n=>{out.code=n;return res},json:v=>{out.data=v;return res}}
  return {out,res}
 }
 async function account(){
  const a=await registerAccount({handle:'rtc_'+randomUUID().slice(0,8),displayName:'RTC test',password:'test-password-rtc'})
  const {out,res}=response();await createSession(res,a.id)
  return {...a,cookie:out.headers['Set-Cookie'].split(';')[0]}
 }
 async function request(method,a,body,query={}){
  const {out,res}=response()
  await calls({method,body,query,headers:{cookie:a?.cookie||'',origin:'https://party.example',host:'party.example'}},res)
  return out
 }
 const [a,b,c]=await Promise.all([account(),account(),account()])
 const conversation=await openConversation(a.id,b.id)
 const started=await request('POST',a,{action:'start',conversationId:conversation.id,mode:'video'})
 assert.equal(started.code,201,JSON.stringify(started.data))
 const callId=started.data.call.id
 const query={rtcCallId:callId}
 assert.equal((await request('GET',null,null,query)).code,401)
 assert.equal((await request('GET',a,null,query)).code,404)
 assert.equal((await request('POST',b,{action:'accept',callId})).code,200)
 assert.equal((await request('GET',c,null,query)).code,404)
 assert.equal((await request('POST',c,{action:'signal',callId,signal:offer})).code,404)
 assert.equal((await request('POST',b,{action:'signal',callId,signal:offer})).code,400)
 assert.equal((await request('POST',a,{action:'signal',callId,signal:offer})).code,200)
 assert.equal((await request('GET',b,null,query)).data.signal.description.type,'offer')
 const answer={...offer,description:{type:'answer',sdp:'v=0\r\n'}}
 assert.equal((await request('POST',b,{action:'signal',callId,signal:answer})).code,200)
 assert.equal((await request('GET',a,null,query)).data.signal.description.type,'answer')
 assert.equal((await request('POST',b,{action:'end',callId})).code,200)
 assert.equal((await request('GET',a,null,query)).code,404)
 assert.equal((await request('POST',a,{action:'signal',callId,signal:offer})).code,404)
 assert.equal((await request('POST',a,{action:'start',conversationId:conversation.id,mode:'audio'})).code,201)
})

test('LAN-only RTC never requests STUN or TURN',()=>{
 assert.deepEqual(rtcConfiguration('account',{RTC_LAN_ONLY:'1',RTC_TURN_URLS:'turn:relay.example:3478',RTC_TURN_SECRET:'test-secret'},0),{iceServers:[],iceTransportPolicy:'all'})
})
test('native calling has no retired commercial SDK or token endpoint',()=>{
 const root=path=>new URL('../'+path,import.meta.url)
 const pkg=JSON.parse(readFileSync(root('package.json'),'utf8'))
 for(const section of ['dependencies','devDependencies','optionalDependencies']){
  assert.equal(pkg[section]?.twilio,undefined)
  assert.equal(pkg[section]?.['twilio-video'],undefined)
 }
 assert.equal(existsSync(root('api/comms/video-token.js')),false)
 assert.equal(existsSync(root('src/comms/TwilioCall.jsx')),false)
 const source=readFileSync(root('src/comms/CommsPanel.jsx'),'utf8')
 assert.match(source,/<NativeCall account=/)
})
