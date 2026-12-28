import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runInNewContext} from 'node:vm'

const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
const viewport=readFileSync(new URL('../public/static/stripagram-viewport.js',import.meta.url),'utf8')
test('swipe direction uses clear axes and ignores taps and diagonals',()=>{
 const code=html.slice(html.indexOf('function reelGesture('),html.indexOf('function bindReelGesture('))
 const gesture=runInNewContext(code+';reelGesture')
 assert.equal(gesture(2,-5),null)
 assert.equal(gesture(80,-80),null)
 assert.equal(gesture(10,-100),'reply')
 assert.equal(gesture(-100,10),'next')
 assert.equal(gesture(100,10),'previous')
 assert.equal(gesture(0,100),null)
})
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn,label,timeout=12000){
 const end=Date.now()+timeout
 while(Date.now()<end){const v=await fn();if(v)return v;await pause(100)}
 throw Error('Timed out: '+label)
}

test('mobile Chromium swipes up, adds a session reaction and comment, and preserves both while changing reels',{skip:!process.env.CHROME_BIN,timeout:90000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wc-reel-'))
 let signedIn=false,memberReaction=null,memberComments=[],memberWrites=0;
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  // Only the application HTML and existing viewport script are served.
  // No media files, external requests, account sessions or real posts.
  if(path==='/stripagram/'){res.setHeader('Content-Type','text/html');res.end(html)}
  else if(path==='/static/stripagram-viewport.js'){res.setHeader('Content-Type','text/javascript');res.end(viewport)}
  else if(path==='/api/auth/me'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({account:signedIn?{id:'test-member'}:null}))}
  else if(path==='/api/stripagram/engagement'){
   res.setHeader('Content-Type','application/json');if(!signedIn){res.statusCode=401;res.end(JSON.stringify({error:'Sign in'}));return}
   if(req.method==='POST'){
    const parts=[];for await(const part of req)parts.push(part);const data=JSON.parse(Buffer.concat(parts));memberWrites++;
    if(data.action==='reaction')memberReaction=data.value;
    if(data.action==='comment')memberComments.push({id:data.clientId,body:data.body,handle:'member',mine:true,canDelete:true});
    if(data.action==='delete')memberComments=memberComments.filter(c=>c.id!==data.commentId)
   }
   res.end(JSON.stringify({comments:memberComments,commentCount:memberComments.length,reactionCount:memberReaction?1:0,reaction:memberReaction}));
  }
  else{res.statusCode=404;res.end('Fixture: no media or API')}
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port
 const chrome=spawn(process.env.CHROME_BIN,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'})
 let socket
 try{
  const port=await until(async()=>{try{return (await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{return false}},'Chromium debugging port')
  const target=await until(async()=>{try{return (await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page')}catch{return false}},'Chromium tab')
  socket=new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})})
  let serial=0;const pending=new Map()
  socket.addEventListener('message',event=>{const m=JSON.parse(event.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)})
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},12000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}))})
  async function evaluate(expression){
   const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
   if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text)
   return r.result.value
  }
  await call('Page.enable');await call('Network.enable')
  await call('Network.setBlockedURLs',{urls:['https://*','http://*instagram.com/*']})
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,screenWidth:390,screenHeight:844})
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
  await call('Page.navigate',{url:origin+'/stripagram/?profile=erica'})
  await until(()=>evaluate("Array.from(document.querySelectorAll('.profile-tabs button')).some(b=>b.textContent==='Reels')"),'Erica profile tabs')
  await evaluate("Array.from(document.querySelectorAll('.profile-tabs button')).find(b=>b.textContent==='Reels').click()")
  await until(()=>evaluate("document.querySelectorAll('#profile .gallery button').length>=2"),'multiple reel tiles')
  await evaluate("document.querySelector('#profile .gallery button').click()")
  await until(()=>evaluate("!!document.querySelector('dialog[open] .reel-reply-trigger')"),'reel viewer')
  const title=await evaluate("document.querySelector('#modal-title').textContent")
  async function swipe(direction,selector='.reel-reply-trigger'){
   const box=await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}})()`)
   assert.ok(box.width>8&&box.height>8,'gesture target visible')
   const x=(box.left+box.right)/2,y=(box.top+box.bottom)/2
   const delta=direction==='up'?[0,-104]:direction==='left'?[-104,0]:[104,0]
   await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]})
   await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+delta[0]/2,y:y+delta[1]/2,id:1}]})
   await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+delta[0],y:y+delta[1],id:1}]})
   await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
  await swipe('up',await evaluate("!!document.querySelector('.swipe-reel video[data-reel-gesture]')")?'.swipe-reel video[data-reel-gesture]':'.reel-reply-trigger')
  await until(()=>evaluate("!document.querySelector('#reel-reply-sheet').hidden"),'swipe-up opens reply panel')
  assert.equal(await evaluate("document.querySelector('#modal-title').textContent"),title,'vertical gesture does not change reel')
  assert.equal(await evaluate("document.querySelectorAll('.reel-reaction').length"),8)
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.reel-reaction-grid')).gridTemplateColumns.split(' ').length"),4)
  for(const [label,emoji] of [['Eggplant','🍆'],['Mind blown','🤯']]){
   const selector=JSON.stringify('[aria-label="React: '+label+'"]')
   assert.equal(await evaluate('document.querySelector('+selector+').textContent'),emoji)
   await evaluate('document.querySelector('+selector+').click()')
   assert.equal(await evaluate('document.querySelector('+selector+').getAttribute("aria-pressed")'),'true')
  }
  const layout=await evaluate(`(()=>{const e=document.querySelector('#reel-reply-sheet'),r=e.getBoundingClientRect();return {width:r.width,visible:r.bottom>0&&r.top<innerHeight,fits:e.scrollWidth<=e.clientWidth+1}})()`)
  assert.ok(layout.width>0&&layout.visible&&layout.fits,'mobile reply panel visible and unclipped')
  await evaluate("document.querySelector('[aria-label=\"React: Fire\"]').click()")
  assert.equal(await evaluate("document.querySelector('[aria-label=\"React: Fire\"]').getAttribute('aria-pressed')"),'true')
  await evaluate("document.querySelector('#reel-reply-sheet input').focus()")
  await call('Input.insertText',{text:'Test reply'})
  await evaluate("document.querySelector('#reel-reply-sheet form').requestSubmit()")
  assert.match(await evaluate("document.querySelector('#reel-reply-sheet .comments').textContent"),/Test reply/)
  assert.equal(await evaluate("document.querySelector('.swipe-reel [aria-label=\"Comment on post\"] .action-count').textContent"),'1')
  await evaluate("document.querySelector('.reel-reply-close').click()")
  await swipe('left')
  await until(()=>evaluate("document.querySelector('#modal-title').textContent!=="+JSON.stringify(title)),'horizontal swipe goes to next reel')
  await evaluate("document.querySelector('.reel-reply-trigger').click()")
  assert.equal(await evaluate("document.querySelector('[aria-label=\"React: Fire\"]').getAttribute('aria-pressed')"),'false','reaction is per reel')
  assert.doesNotMatch(await evaluate("document.querySelector('#reel-reply-sheet .comments').textContent"),/Test reply/)
  await evaluate("document.querySelector('.reel-reply-close').click()")
  await swipe('right')
  await until(()=>evaluate("document.querySelector('#modal-title').textContent==="+JSON.stringify(title)),'horizontal swipe returns to first reel')
  await evaluate("document.querySelector('.reel-reply-trigger').click()")
  assert.equal(await evaluate("document.querySelector('[aria-label=\"React: Fire\"]').getAttribute('aria-pressed')"),'true')
  assert.match(await evaluate("document.querySelector('#reel-reply-sheet .comments').textContent"),/Test reply/)
  await evaluate("document.querySelector('[aria-label=\"React: Fire\"]').click()")
  assert.equal(await evaluate("document.querySelector('[aria-label=\"React: Fire\"]').getAttribute('aria-pressed')"),'false')
  assert.equal(memberWrites,0,'guest demo never writes to the server')
  signedIn=true;
  async function openMemberReel(){
   await call('Page.navigate',{url:origin+'/stripagram/?profile=erica&post=e5d73665-8585-4ee7-acc1-3b8073a82612'});
   await until(()=>evaluate("!!document.querySelector('dialog[open] .reel-reply-trigger')"),'signed-in public reel');
   await evaluate("document.querySelector('.reel-reply-trigger').click()");
   await until(()=>evaluate("document.querySelector('#reel-reply-sheet small:last-child')?.textContent.includes('Saved to your WildCard account') && !document.querySelector('[aria-label=\"React: Fire\"]').disabled"),'saved interactions loaded');
  }
  await openMemberReel();
  await evaluate("document.querySelector('[aria-label=\"React: Fire\"]').click()");
  await until(()=>evaluate("document.querySelector('[aria-label=\"React: Fire\"]').getAttribute('aria-pressed')==='true'"),'saved reaction');
  await evaluate("(()=>{const form=document.querySelector('#reel-reply-sheet form');form.querySelector('input').value='Member reply';form.requestSubmit()})()");
  await until(()=>evaluate("document.querySelector('#reel-reply-sheet .comments').textContent.includes('Member reply')"),'saved member reply');
  assert.equal(memberWrites,2);assert.equal(memberReaction,'🔥');assert.equal(memberComments.length,1);
  await openMemberReel();
  assert.match(await evaluate("document.querySelector('#reel-reply-sheet .comments').textContent"),/@member Member reply/);
  assert.equal(await evaluate("document.querySelector('[aria-label=\"React: Fire\"]').getAttribute('aria-pressed')"),'true');
  await evaluate("document.querySelector('#reel-reply-sheet [aria-label=\"Delete comment\"]').click()");
  await until(()=>evaluate("!document.querySelector('#reel-reply-sheet .comments').textContent.includes('Member reply')"),'saved deletion');
  assert.equal(memberWrites,3);assert.equal(memberComments.length,0);
  console.log('Verified mobile guest gestures and signed-in reaction/comment/reload/deletion using a fixture API.');
 }finally{
  socket?.close();chrome.kill('SIGTERM');await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),pause(2000)]);server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200})
 }
})

