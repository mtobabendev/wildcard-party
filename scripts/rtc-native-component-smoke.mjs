/* Local-only NativeCall integration. Real browser WebRTC with synthetic devices,
 * mocked participant API, and normal browser autoplay policy. No production access. */
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {createServer} from 'vite'
import {normalizeRtcSignal} from '../lib/rtc-signaling.js'

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright')
const entry=String.raw`
import React from 'react'
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import NativeCall from '/src/comms/NativeCall.jsx'
import '/src/comms/comms.css'
const role=new URLSearchParams(location.search).get('role')
const identity=role==='caller'?'caller':'callee'
const root=createRoot(document.getElementById('root'))
window.unmountCall=()=>root.unmount()
window.switchConversation=(id='test-conversation')=>flushSync(()=>root.render(React.createElement(React.StrictMode,null,React.createElement(NativeCall,{
  account:{id:identity},conversation:{id,otherAccount:{handle:role==='caller'?'callee':'caller'}}
}))))
window.switchConversation()
`
const server=await createServer({
  server:{host:'127.0.0.1',port:0,open:false,hmr:false},
  plugins:[{
    name:'rtc-component-smoke',
    resolveId(id){if(id==='/__rtc_component_entry.js')return '\0rtc-component-entry.js'},
    load(id){if(id==='\0rtc-component-entry.js')return entry},
    configureServer(vite){
      vite.middlewares.use(async(req,res,next)=>{
        if(req.url?.split('?')[0]!=='/__rtc_component.html')return next()
        const html=await vite.transformIndexHtml('/__rtc_component.html','<!doctype html><html><body><div id="root"></div><script type="module" src="/__rtc_component_entry.js"></script></body></html>')
        res.setHeader('Content-Type','text/html');res.end(html)
      })
    }
  }]
})
let browser
let call=null,sequence=0,snapshots={},ends=[],otherCall=null,heldAction=null,failEndId=null
function holdAction(action,role){
  let arrived,release
  const waiting=new Promise(resolve=>{arrived=resolve})
  const gate=new Promise(resolve=>{release=resolve})
  heldAction={action,role,arrived,gate}
  return {waiting,release}
}
async function actionResponse(route,role,action,status,record){
  const hold=heldAction
  if(hold?.action===action&&hold.role===role){
    heldAction=null
    hold.arrived(record)
    await hold.gate
  }
  return response(route,status,{call:record})
}
const configuration={iceServers:[],iceTransportPolicy:'all'}
const response=(route,status,data)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)})
async function api(route,role){
  const request=route.request(),url=new URL(request.url())
  if(request.method()==='GET'){
    if(url.searchParams.has('rtcCallId')){
      if(call?.status!=='accepted'||url.searchParams.get('rtcCallId')!==call.id)return response(route,404,{error:'Accepted call not found.'})
      return response(route,200,{configuration,signal:snapshots[role==='caller'?'callee':'caller']??null})
    }
    const selected=url.searchParams.get('conversationId')==='other-conversation'?otherCall:call
    return response(route,200,{call:['ringing','accepted'].includes(selected?.status)?selected:null})
  }
  const body=request.postDataJSON()
  if(body.action==='start'){
    assert.ok(!['ringing','accepted'].includes(call?.status))
    snapshots={}
    call={id:'call-'+(++sequence),callerAccountId:role,conversationId:'test-conversation',mode:body.mode,status:'ringing'}
    return actionResponse(route,role,body.action,201,call)
  }
  if(body.action==='end'&&body.callId===otherCall?.id){
    ends.push({role,id:body.callId})
    otherCall={...otherCall,status:'ended'}
    return response(route,200,{call:otherCall})
  }
  assert.equal(body.callId,call.id)
  if(body.action==='accept'){assert.notEqual(role,call.callerAccountId);call={...call,status:'accepted'}}
  else if(body.action==='signal'){
    if(call.status!=='accepted')return response(route,404,{error:'Accepted call not found.'})
    const normalized=normalizeRtcSignal(body.signal,role===call.callerAccountId?'caller':'callee')
    assert.ok(normalized,'invalid RTC snapshot')
    snapshots[role]=normalized
    return response(route,200,{ok:true})
  }else if(body.action==='end'){
    ends.push({role,id:body.callId})
    if(failEndId===body.callId){failEndId=null;return response(route,503,{error:'Synthetic termination failure'})}
    call={...call,status:'ended'}
  }
  else if(body.action==='decline')call={...call,status:'declined'}
  else throw new Error('Unexpected action '+body.action)
  return actionResponse(route,role,body.action,200,call)
}
const button=(page,name)=>page.getByRole('button',{name,exact:true})
async function state(page,text){await page.locator('.comms-call-state strong').filter({hasText:text}).waitFor({timeout:30000})}
async function idle(page){await button(page,'AUDIO CALL').waitFor({timeout:15000})}
async function released(page){
  await page.waitForFunction(()=>window.captured.length>0&&window.captured.every(t=>t.readyState==='ended'),{},{timeout:15000})
  assert.equal(await page.locator('.comms-call-remote-media').count(),0)
}
async function recover(page){
  await page.waitForFunction(()=>document.querySelector('.comms-call-state strong')?.textContent==='AUDIO STREAM ACTIVE'||[...document.querySelectorAll('button')].some(b=>b.textContent==='ENABLE CALL AUDIO'),{},{timeout:30000})
  if(await button(page,'ENABLE CALL AUDIO').isVisible())await button(page,'ENABLE CALL AUDIO').click({timeout:1500}).catch(()=>{})
  await state(page,'AUDIO STREAM ACTIVE')
}
try{
  await server.listen()
  const port=server.httpServer.address().port
  browser=await chromium.launch({headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
  async function pair({blocked=false,deny=false}={}){
    const contexts=await Promise.all([browser.newContext({permissions:['camera','microphone']}),browser.newContext({permissions:['camera','microphone']})])
    const pages=await Promise.all(contexts.map(c=>c.newPage()))
    for(let i=0;i<pages.length;i++){
      const page=pages[i],role=i===0?'caller':'callee'
      await page.addInitScript(({blocked,deny})=>{
        window.captured=[];window.failStats=false;window.blockedAttempts=0
        const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia=async options=>{
          if(deny)throw new DOMException('Synthetic microphone denial','NotAllowedError')
          const stream=await gum(options);window.captured.push(...stream.getTracks());return stream
        }
        const Peer=window.RTCPeerConnection
        window.RTCPeerConnection=class extends Peer {
          constructor(...args){super(...args);window.peer=this}
          getStats(...args){return window.failStats?Promise.reject(new Error('Synthetic stats unavailable')):super.getStats(...args)}
        }
        const play=HTMLMediaElement.prototype.play
        HTMLMediaElement.prototype.play=function(...args){
          if(blocked&&this.closest('.comms-call-remote-media')&&window.blockedAttempts===0){
            ++window.blockedAttempts
            this.autoplay=false;this.pause()
            return Promise.reject(new DOMException('Synthetic autoplay rejection','NotAllowedError'))
          }
          return play.apply(this,args)
        }
      },{blocked:blocked&&i===0,deny:deny&&i===0})
      await page.route('**/api/comms/calls?**',r=>api(r,role))
      await page.route('**/api/comms/calls',r=>api(r,role))
      await page.goto('http://127.0.0.1:'+port+'/__rtc_component.html?role='+role)
      await idle(page)
    }
    return {contexts,pages}
  }
  {
    const {contexts,pages:[a,b]}=await pair({blocked:true})
    await button(a,'AUDIO CALL').click();await button(b,'ACCEPT').click()
    await button(a,'ENABLE CALL AUDIO').waitFor({timeout:30000})
    assert.equal(await a.evaluate(()=>window.blockedAttempts),1)
    assert.notEqual(await a.locator('.comms-call-state strong').textContent(),'AUDIO STREAM ACTIVE')
    assert.equal(await a.locator('details').evaluate(el=>el.open),false)
    await button(a,'ENABLE CALL AUDIO').click()
    await Promise.all([recover(a),recover(b)])
    assert.equal(await button(a,'ENABLE CALL AUDIO').isVisible(),false)
    await a.locator('details summary').click()
    await a.evaluate(()=>{window.failStats=true})
    try{
      await a.waitForFunction(()=>[...document.querySelectorAll('details div')].some(el=>/Audio packets sent: [-\u2014] \/ received: [-\u2014] \(unavailable\)/.test(el.textContent)),{},{timeout:10000})
    }catch(error){
      console.error('Stale-statistics assertion context',await a.evaluate(()=>({hidden:document.hidden,failStats:window.failStats,details:document.querySelector('details')?.textContent,state:document.querySelector('.comms-call-state strong')?.textContent})))
      throw error
    }
    await state(a,'PEER CONNECTED')
    await a.evaluate(()=>{window.failStats=false})
    await state(a,'AUDIO STREAM ACTIVE')
    await button(a,'MUTE').click()
    assert.equal(await a.evaluate(()=>window.captured.find(t=>t.kind==='audio').enabled),false)
    await button(a,'UNMUTE').click()
    assert.equal(await a.evaluate(()=>window.captured.find(t=>t.kind==='audio').enabled),true)
    failEndId=call.id
    const beforeEnd=ends.length
    await button(a,'HANG UP').click()
    await a.getByRole('alert').filter({hasText:'Synthetic termination failure'}).waitFor({timeout:10000})
    await state(a,'CONNECTION FAILED')
    assert.equal(call.status,'accepted')
    await a.waitForFunction(()=>window.captured.every(t=>t.readyState==='ended'))
    await button(a,'HANG UP').click()
    await Promise.all([idle(a),idle(b)])
    await Promise.all([released(a),released(b)])
    assert.equal(call.status,'ended')
    assert.equal(ends.slice(beforeEnd).filter(e=>e.id===call.id&&e.role==='caller').length,2)
    await Promise.all(contexts.map(c=>c.close()))
    console.log('NativeCall audio: actual peer media, synthetic blocked playback and real click recovery, collapsed diagnostics, stale stats, mute/unmute, hangup: PASS')
  }
  {
    const {contexts,pages:[a,b]}=await pair()
    await button(a,'VIDEO CALL').click();await button(b,'ACCEPT').click()
    await Promise.all([recover(a),recover(b)])
    for(const page of [a,b])await page.waitForFunction(()=>document.querySelector('.comms-call-remote-media video')?.videoWidth>0,{},{timeout:10000})
    await button(a,'CAMERA OFF').click()
    assert.equal(await a.evaluate(()=>window.captured.find(t=>t.kind==='video').enabled),false)
    await button(a,'CAMERA ON').click()
    assert.equal(await a.evaluate(()=>window.captured.find(t=>t.kind==='video').enabled),true)
    await a.evaluate(()=>window.unmountCall())
    await idle(b)
    await Promise.all([released(a),released(b)])
    assert.equal(call.status,'ended')
    await Promise.all(contexts.map(c=>c.close()))
    console.log('NativeCall video: actual audio/video reception, camera control, navigation/unmount termination and resource release: PASS')
  }
  {
    const {contexts,pages:[a,b]}=await pair({deny:true})
    await button(a,'AUDIO CALL').click();await button(b,'ACCEPT').click()
    await a.getByRole('alert').filter({hasText:'Synthetic microphone denial'}).waitFor({timeout:15000})
    await Promise.all([idle(a),idle(b)])
    assert.equal(call.status,'ended')
    assert.ok(ends.some(e=>e.id===call.id&&e.role==='caller'))
    assert.equal(await a.evaluate(()=>window.peer),undefined)
    await Promise.all(contexts.map(c=>c.close()))
    console.log('NativeCall permission denial: visible error, no peer allocated, backend call ended: PASS')
  }
  // Successful actions deliberately held after the server changes state.
  // Only the old call ID may be ended, including on retry.
  for(const scenario of ['accept-switch','accept-unmount','start-switch','start-unmount']){
    const {contexts,pages:[a,b]}=await pair()
    const accepting=scenario.startsWith('accept')
    const page=accepting?b:a, role=accepting?'callee':'caller'
    let hold
    if(accepting){
      await button(a,'AUDIO CALL').click()
      hold=holdAction('accept',role)
      await button(b,'ACCEPT').click()
    }else{
      hold=holdAction('start',role)
      await button(a,'AUDIO CALL').click()
    }
    const abandoned=await hold.waiting
    const before=ends.length
    if(scenario.endsWith('unmount')){
      await page.evaluate(()=>window.unmountCall())
      await page.locator('.comms-call').waitFor({state:'detached'})
    }else{
      otherCall={id:'other-'+abandoned.id,callerAccountId:role==='caller'?'callee':'caller',conversationId:'other-conversation',mode:'audio',status:'ringing'}
      await page.evaluate(()=>window.switchConversation('other-conversation'))
      await idle(page)
    }
    if(scenario==='start-switch')failEndId=abandoned.id
    hold.release()
    // Wait for the exact cleanup request(s), not a later remote timeout.
    const until=Date.now()+10000
    while(call.status!=='ended'&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,50))
    assert.equal(call.status,'ended',scenario+' abandoned record remains active')
    const attempts=ends.slice(before).filter(e=>e.role===role)
    assert.equal(attempts.length,scenario==='start-switch'?2:1)
    assert.ok(attempts.every(e=>e.id===abandoned.id))
    if(otherCall){
      assert.equal(otherCall.status,'ringing')
      await button(page,'ACCEPT').waitFor({timeout:10000})
      otherCall=null
    }
    assert.equal(await page.evaluate(()=>window.peer),undefined)
    await Promise.all(contexts.map(c=>c.close()))
    console.log('NativeCall '+scenario+': obsolete response, exact-ID cleanup, no stale peer: PASS')
  }
}finally{
  await browser?.close()
  await server.close()
}
