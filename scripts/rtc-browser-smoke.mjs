import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {normalizeRtcSignal} from '../lib/rtc-signaling.js'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
const code=await readFile(new URL('../src/comms/native-rtc.js',import.meta.url))
const html='<button id="enable-audio">Enable call audio</button><video id="local" muted autoplay playsinline></video><video id="remote" autoplay playsinline></video><script type="module">import {createNativeRtc} from "/rtc.js";window.createNativeRtc=createNativeRtc</script>'
let snapshots={}
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost')
  if(url.pathname==='/rtc.js'){res.setHeader('Content-Type','text/javascript');res.end(code);return}
  if(url.pathname==='/signal'){
    const role=url.searchParams.get('role')
    if(req.method==='POST'){
      let body='';for await(const chunk of req)body+=chunk
      const s=normalizeRtcSignal(JSON.parse(body),role)
      if(!s){res.statusCode=400;res.end('{}');return}
      snapshots[role]=s;res.end('{}');return
    }
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({signal:snapshots[role==='caller'?'callee':'caller']??null,configuration:{iceServers:[],iceTransportPolicy:'all'}}));return
  }
  res.setHeader('Content-Type','text/html');res.end(html)
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
let browser
try{
 browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
 const base='http://127.0.0.1:'+server.address().port
 for(const mode of ['audio','video','video']){
  snapshots={}
  const contexts=await Promise.all([browser.newContext({permissions:['camera','microphone']}),browser.newContext({permissions:['camera','microphone']})])
  const pages=await Promise.all(contexts.map(c=>c.newPage()))
  await Promise.all(pages.map(async(p,i)=>{
   await p.goto(base);await p.waitForFunction(()=>!!window.createNativeRtc)
   await p.evaluate(({role,mode})=>{
    window.phase='connecting';window.err=null;window.remoteKinds=[];window.localTracks=[]
    if(mode==='audio'){
      const audio=document.createElement('audio');audio.id='remote';audio.autoplay=true
      document.getElementById('remote').replaceWith(audio)
    }
    const url='/signal?role='+role
    window.session=window.createNativeRtc({caller:role==='caller',mode,pollMs:100,timeoutMs:20000, Peer:class extends RTCPeerConnection {constructor(config){super(config);window.peer=this}},
      read:()=>fetch(url).then(r=>r.json()),write:s=>fetch(url,{method:'POST',body:JSON.stringify(s)}).then(r=>{if(!r.ok)throw new Error('Invalid signal')}),
      onLocal:s=>{window.localTracks=s.getTracks();document.getElementById('local').srcObject=s},
      onRemote:s=>{window.remoteKinds=s.getTracks().map(t=>t.kind);document.getElementById('remote').srcObject=s},
      onState:s=>window.phase=s,onError:e=>{window.err=e.message;window.phase='failed'}})
    document.getElementById('enable-audio').onclick=()=>document.getElementById('remote').play().catch(e=>window.err=e.message)
    window.session.start()
   },{role:i===0?'caller':'callee',mode})
  }))
  for(const p of pages){
    await p.waitForFunction(()=>window.phase==='connected'||window.phase==='failed',{},{timeout:25000})
    const state=await p.evaluate(()=>({phase:window.phase,error:window.err,kinds:window.remoteKinds}))
    assert.equal(state.phase,'connected',JSON.stringify(state))
    await p.waitForFunction(m=>window.remoteKinds.includes('audio')&&(m==='audio'||(window.remoteKinds.includes('video')&&document.getElementById('remote').videoWidth>0)),mode,{timeout:10000})
    if(await p.locator('#remote').evaluate(v=>v.paused))await p.locator('#enable-audio').click()
    if(mode==='video')assert.ok(await p.locator('#remote').evaluate(v=>v.currentTime>0||v.readyState>=2))
    await p.waitForFunction(async m=>{
      const stats=await window.peer.getStats()
      const packets=[...stats.values()].filter(r=>r.type==='inbound-rtp'&&r.bytesReceived>0)
      return packets.some(r=>r.kind==='audio')&&(m==='audio'||packets.some(r=>r.kind==='video'))
    },mode,{timeout:10000})
  }
  for(const p of pages){
    await p.waitForFunction(async()=>{
      const d=await window.session.getDiagnostics()
      const media=document.getElementById('remote')
      return d.microphone==='active'&&d.connection==='connected'&&d.sent>0&&d.received>0&&d.route==='direct'&&d.statsAvailable&&!media.paused&&media.readyState>=2
    },{},{timeout:10000})
    await p.evaluate(()=>window.session.local.getAudioTracks().forEach(t=>t.enabled=false))
    assert.equal(await p.evaluate(async()=> (await window.session.getDiagnostics()).microphone),'muted')
    await p.evaluate(()=>window.session.local.getAudioTracks().forEach(t=>t.enabled=true))
  }
  for(const p of pages){
    await p.evaluate(()=>window.session.close())
    assert.ok(await p.evaluate(()=>window.localTracks.every(t=>t.readyState==='ended')))
  }
  console.log(mode+' two-way native browser media, audio diagnostics, mute and track release: PASS')
  await Promise.all(contexts.map(c=>c.close()))
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
