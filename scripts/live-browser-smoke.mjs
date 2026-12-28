import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn,label,timeout=15000){
 const deadline=Date.now()+timeout
 while(Date.now()<deadline){const result=await fn();if(result)return result;await pause(100)}
 throw Error('Timed out: '+label)
}
const module=await readFile(new URL('../src/live/broadcast-peer.js',import.meta.url))
const html=`<!doctype html><video id="viewer" muted autoplay playsinline></video>
<script type="module">
import {createBroadcastPeer} from '/peer.js'
window.runBroadcastCheck=async()=>{
 const stream=await navigator.mediaDevices.getUserMedia({video:{width:320,height:180},audio:true})
 const elements=[],errors=[],video=document.querySelector('#viewer')
 let hostSignal,viewerSignal,hostPC,viewerPC,host,viewer
 try{
  host=createBroadcastPeer({host:true,stream,configuration:{iceServers:[]},
   Peer:class extends RTCPeerConnection{constructor(config){super(config);hostPC=this}},
   onSignal:s=>hostSignal=s,onError:e=>errors.push(e.message)})
  viewer=createBroadcastPeer({host:false,configuration:{iceServers:[]},
   Peer:class extends RTCPeerConnection{constructor(config){super(config);viewerPC=this}},
   onSignal:s=>viewerSignal=s,onRemote:s=>{if(video.srcObject!==s){video.srcObject=s;video.play().catch(e=>errors.push(e.message))}},onError:e=>errors.push(e.message)})
  await viewer.start();await host.start()
  const deadline=Date.now()+25000
  let inbound=[]
  while(Date.now()<deadline){
   if(errors.length)throw Error(errors.join('; '))
   await viewer.accept(hostSignal);await host.accept(viewerSignal)
   const stats=await viewerPC.getStats()
   inbound=[...stats.values()].filter(r=>r.type==='inbound-rtp'&&r.bytesReceived>0).map(r=>r.kind||r.mediaType)
   if(hostPC.connectionState==='connected'&&viewerPC.connectionState==='connected'&&inbound.includes('audio')&&inbound.includes('video')&&video.videoWidth>0&&video.currentTime>0)break
   await new Promise(r=>setTimeout(r,150))
  }
  const result={host:hostPC.connectionState,viewer:viewerPC.connectionState,inbound,videoWidth:video.videoWidth,playing:video.currentTime>0,
   viewerSending:viewerPC.getSenders().some(s=>Boolean(s.track)),hostTrackCount:stream.getTracks().length}
  viewer.close();host.close()
  result.sharedCapturePreserved=stream.getTracks().every(t=>t.readyState==='live')
  stream.getTracks().forEach(t=>t.stop())
  result.captureReleased=stream.getTracks().every(t=>t.readyState==='ended')
  return result
 }finally{viewer?.close();host?.close();stream.getTracks().forEach(t=>t.stop())}
}
</script>`
const server=createServer((req,res)=>{
 if(req.url==='/peer.js'){res.setHeader('Content-Type','text/javascript');res.end(module)}
 else{res.setHeader('Content-Type','text/html');res.end(html)}
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const dir=await mkdtemp(join(tmpdir(),'wc-live-test-'))
let child,socket
try{
 child=spawn(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage',
 '--disable-background-networking','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
 '--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'})
 let spawnError;child.on('error',e=>spawnError=e)
 const port=await until(async()=>{if(spawnError)throw spawnError;if(child.exitCode!==null)throw Error('Chrome exited '+child.exitCode);
  try{return (await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{return false}},'Chrome debugging port')
 const target=await until(async()=>{try{return (await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page')}catch{return false}},'Chrome page')
 socket=new WebSocket(target.webSocketDebuggerUrl)
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})})
 let serial=0;const pending=new Map()
 socket.addEventListener('message',e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result)})
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},40000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}))})
 async function evaluate(expression){const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value}
 await call('Page.enable')
 await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port})
 await until(()=>evaluate("typeof window.runBroadcastCheck==='function'"),'browser smoke harness')
 const result=await evaluate('window.runBroadcastCheck()')
 assert.equal(result.host,'connected');assert.equal(result.viewer,'connected')
 assert.ok(result.inbound.includes('audio')&&result.inbound.includes('video'))
 assert.ok(result.videoWidth>0&&result.playing)
 assert.equal(result.viewerSending,false);assert.equal(result.hostTrackCount,2)
 assert.equal(result.sharedCapturePreserved,true);assert.equal(result.captureReleased,true)
 console.log('Native one-way browser audio and video, receive-only viewer, preserved and released host capture: PASS',JSON.stringify(result))
}finally{
 socket?.close();if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(resolve=>child.once('exit',resolve)),pause(3000)])}
 await new Promise(resolve=>server.close(resolve))
 await rm(dir,{recursive:true,force:true}).catch(()=>{})
}
