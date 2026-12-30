import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {RELATIONSHIP_AREAS,relationshipPatch,relationshipState} from '../lib/stripagram-relationships-model.js'

const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
const viewport=readFileSync(new URL('../public/static/stripagram-viewport.js',import.meta.url),'utf8')
test('relationship requests accept only known creators and explicit boolean settings',()=>{
 assert.equal(RELATIONSHIP_AREAS.length,10)
 for(const area of RELATIONSHIP_AREAS)for(const key of ['following','favorite','closeFriend','mutePosts','muteReels','muteNotifications','restricted']){
  assert.deepEqual(relationshipPatch({area,key,value:false}),{area,key,value:false})
 }
 for(const invalid of [null,{}, {area:'unknown',key:'following',value:true},{area:'penny',key:'subscription',value:true},{area:'penny',key:'following',value:'true'},{area:'penny',key:'following',value:true,accountId:'other'}])assert.equal(relationshipPatch(invalid),null)
 assert.deepEqual(relationshipState({favorite:true,close_friend:true},{muted:true,restricted:false}),{following:false,favorite:false,closeFriend:false,mutePosts:false,muteReels:false,inboxAvailable:true,muteNotifications:true,restricted:false})
})
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn,label,timeout=12000){
 const end=Date.now()+timeout
 while(Date.now()<end){const v=await fn();if(v)return v;await pause(80)}
 throw Error('Timed out: '+label)
}
test('signed-in mobile follow sheet opens at bottom, persists settings, dismisses, and never subscribes',{skip:!process.env.CHROME_BIN,timeout:90000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wc-follow-'))
 const prefs=Object.fromEntries(RELATIONSHIP_AREAS.map(a=>[a,relationshipState({},a==='penny'?{}:null)]))
 let signedIn=true,fail=false;const writes=[],unexpected=[]
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  const json=(data,status=200)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))}
  if(path==='/stripagram/'){res.setHeader('Content-Type','text/html');res.end(html)}
  else if(path==='/static/stripagram-viewport.js'){res.setHeader('Content-Type','text/javascript');res.end(viewport)}
  else if(path==='/api/auth/me')json({account:signedIn?{id:'test-member'}:null})
  else if(path==='/api/stripagram/relationships'){
   if(!signedIn)return json({error:'Sign in'},401)
   if(req.method==='GET')return json({relationships:prefs})
   const parts=[];for await(const p of req)parts.push(p)
   const patch=relationshipPatch(JSON.parse(Buffer.concat(parts)));assert.ok(patch);writes.push(patch)
   if(fail)return json({error:'Save failed'},503)
   const {area,key,value}=patch;const state=prefs[area];state[key]=value
   if(key==='following'&&!value){state.favorite=false;state.closeFriend=false}
   json({relationship:state})
  }else{if(req.method==='POST')unexpected.push(path);res.statusCode=404;res.end('Fixture: no external media or API')}
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port
 const chrome=spawn(process.env.CHROME_BIN,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'})
 let socket
 try{
  const port=await until(async()=>{try{return (await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{return false}},'debugging port')
  const target=await until(async()=>{try{return (await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page')}catch{return false}},'browser tab')
  socket=new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})})
  let serial=0;const pending=new Map()
  socket.addEventListener('message',event=>{const m=JSON.parse(event.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)})
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},12000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}))})
  async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()')
  const follow='.profile-relationship',sheet='#relationship-sheet',row=key=>'[data-relationship-key="'+key+'"]'
  const waitText=(selector,txt)=>until(()=>evaluate('document.querySelector('+JSON.stringify(selector)+')?.textContent.includes('+JSON.stringify(txt)+')'),txt)
  const waitOpen=open=>until(()=>evaluate("document.querySelector('#relationship-sheet').open==="+open+(open?'':" && document.querySelector('.profile-relationship').getAttribute('aria-expanded')==='false'")),'sheet open='+open)
  const setScreen=(width,height)=>call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:height})
  const geometry=()=>evaluate("(()=>{const e=document.querySelector('#relationship-sheet'),r=e.getBoundingClientRect();return {bottom:r.bottom,screen:innerHeight,left:r.left,right:r.right,width:innerWidth,fit:e.scrollWidth<=e.clientWidth+1}})()")
  await call('Page.enable');await call('Network.enable');await call('Network.setBlockedURLs',{urls:['https://*']})
  await setScreen(390,844);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
  await call('Page.navigate',{url:origin+'/stripagram/?profile=penny'})
  await waitText(follow,'Follow')
  await click(follow);await waitText(follow,'Following')
  assert.equal(writes.length,1)
  await click(follow);await waitOpen(true);await pause(300)
  let g=await geometry();assert.ok(Math.abs(g.bottom-g.screen)<2&&g.left>=0&&g.right<=g.width+1&&g.fit,JSON.stringify(g))
  for(const key of ['favorite','closeFriend','mutePosts','muteReels','muteNotifications','restricted']){
   await click(row(key));await until(()=>evaluate('document.querySelector('+JSON.stringify(row(key))+')?.getAttribute("aria-pressed")==="true"&&!document.querySelector('+JSON.stringify(row(key))+').disabled'),key)
  }
  await call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await waitOpen(false)
  await until(()=>evaluate('document.activeElement.classList.contains("profile-relationship")'),'focus restored to Follow control')
  await call('Page.reload');await until(()=>evaluate("document.readyState==='complete'&&document.querySelector('.profile-relationship')?.textContent==='Following ▾'&&!document.querySelector('.profile-relationship').disabled"),'restored following');await click(follow);await waitOpen(true)
  for(const key of ['favorite','closeFriend','mutePosts','muteReels','muteNotifications','restricted'])assert.equal(await evaluate('document.querySelector('+JSON.stringify(row(key))+').getAttribute("aria-pressed")'),'true')
  await setScreen(240,430);await pause(300);g=await geometry();assert.ok(Math.abs(g.bottom-g.screen)<2&&g.fit,JSON.stringify(g))
  await setScreen(390,844);await pause(300)
  const grip=await evaluate("(()=>{const r=document.querySelector('#relationship-grip').getBoundingClientRect();return {x:(r.left+r.right)/2,y:(r.top+r.bottom)/2}})()")
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:grip.x,y:grip.y,id:1}]})
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:grip.x,y:grip.y+100,id:1}]})
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await waitOpen(false)
  await click(follow);await waitOpen(true);await pause(300)
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:10,y:20,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await waitOpen(false)
  await click(follow);await waitOpen(true);fail=true;await click(row('favorite'));await waitText('#relationship-status','Save failed');assert.equal(prefs.penny.favorite,true)
  fail=false;await click(row('unfollow'));await waitOpen(false);await until(()=>evaluate("document.querySelector('.profile-relationship').textContent==='Follow'"),'unfollow')
  assert.equal(prefs.penny.following,false);assert.equal(prefs.penny.favorite,false);assert.equal(prefs.penny.closeFriend,false)
  assert.ok(await evaluate("document.querySelector('#profile .gallery').children.length>0"),'unfollow preserves direct profile access')
  await click('#home-brand');await until(()=>evaluate("!document.querySelector('#relationship-feed-filters').hidden"),'home filters')
  await evaluate("Array.from(document.querySelectorAll('#relationship-feed-filters button')).find(b=>b.textContent==='Following').click()")
  assert.equal(await evaluate("document.querySelector('#count').textContent"),'0 posts')
  await evaluate("Array.from(document.querySelectorAll('#relationship-feed-filters button')).find(b=>b.textContent==='All').click()")
  assert.ok(await evaluate("parseInt(document.querySelector('#count').textContent)>0"),'other creators remain visible')
  // A muted creator is still directly accessible, and all ten profiles share controls.
  for(const area of RELATIONSHIP_AREAS.filter(a=>a!=='penny')){
   await call('Page.navigate',{url:origin+'/stripagram/?profile='+area})
   await until(()=>evaluate("document.querySelector('.profile-relationship')?.dataset.creator==="+JSON.stringify(area)+"&&!document.querySelector('.profile-relationship').disabled"),area)
  }
  assert.deepEqual(unexpected,[])
  signedIn=false;await call('Page.reload');await waitText(follow,'Sign in to follow');assert.equal(writes.length,9)
 }finally{
  socket?.close();chrome.kill('SIGKILL');server.closeAllConnections();await new Promise(r=>server.close(r));await pause(200);await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100})
 }
})
