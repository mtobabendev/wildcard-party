import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Script} from 'node:vm'

const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
const viewport=readFileSync(new URL('../public/static/stripagram-viewport.js',import.meta.url),'utf8')
test('Stripagram has feed-first navigation without a hero or duplicate banner',()=>{
 assert.doesNotThrow(()=>new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]))
 assert.doesNotMatch(html,/<section class="hero"|Welcome to<br>|Enter the main floor/)
 assert.match(html,/<nav class="rail" id="rail"/)
 assert.match(html,/<nav class="bottom" id="bottom"/)
 assert.match(html,/<section class="discover-tools" id="discover-tools"/)
 assert.match(html,/b\.href='\/\?app=messenger'/)
 assert.match(html,/<dialog id="messenger-dialog"/)
 assert.match(html,/aria-label="Close Messenger"/)
 assert.match(html,/function globalReels\(\)/)
 assert.match(html,/function renderActivity\(\)/)
 assert.match(html,/showModal\('Menu',wrap\)/)
})
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(fn,label,timeout=15000){
 const end=Date.now()+timeout
 while(Date.now()<end){const v=await fn();if(v)return v;await delay(100)}
 throw Error('Timed out: '+label)
}
test('desktop, mobile and narrow Stripagram navigation reaches real views and preserves session interactions',{skip:!process.env.CHROME_BIN,timeout:120000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'wc-strip-nav-'))
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(path==='/stripagram/'){res.setHeader('Content-Type','text/html');res.end(html)}
  else if(path==='/messenger-embed.html'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Fixture inbox</title><script>const o=location.origin;parent.postMessage({type:"wildcard:messenger:v1:ready"},o);addEventListener("message",e=>{if(e.origin===o&&e.source===parent&&e.data.type==="wildcard:messenger:v1:state"&&e.data.open){document.body.textContent="Fixture Messenger";parent.postMessage({type:"wildcard:messenger:v1:opened"},o)}})</script>')}
  else if(path==='/static/stripagram-viewport.js'){res.setHeader('Content-Type','text/javascript');res.end(viewport)}
  else if(path==='/assets/erica/erica-salmunoz-spotlight.mp4'||path==='/assets/erica/erica-salmunoz-spotlight.webp'){res.setHeader('Content-Type',path.endsWith('.mp4')?'video/mp4':'image/webp');res.end(readFileSync(new URL('../public'+path,import.meta.url)))}
  else{res.statusCode=404;res.end('Fixture: no private data or media')}
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const chrome=spawn(process.env.CHROME_BIN,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'})
 let socket
 try{
  const port=await until(async()=>{try{return (await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{return false}},'Chromium port')
  const target=await until(async()=>{try{return (await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page')}catch{return false}},'Chromium tab')
  socket=new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})})
  let serial=0;const pending=new Map()
  socket.addEventListener('message',event=>{const m=JSON.parse(event.data),p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)})
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},12000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}))})
  async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()')
  async function verifyMessenger(selector,creator){
   const before=await evaluate("({url:location.href,scroll:scrollY,tab:document.querySelector('#profile [aria-selected=true]')?.textContent})")
   await click(selector)
   await until(()=>evaluate("document.querySelector('#messenger-dialog').open && document.querySelector('#messenger-status').hidden"),'embedded Messenger opens')
   const box=await evaluate("(()=>{const d=document.querySelector('#messenger-dialog'),x=document.querySelector('#messenger-close').getBoundingClientRect(),frame=d.querySelector('iframe');return {url:location.href,route:new URL(frame.src).searchParams.get('creator'),full:document.querySelector('#messenger-full').getAttribute('href'),width:x.width,height:x.height,inside:x.right<=innerWidth&&x.bottom<=innerHeight,overflow:d.scrollWidth>d.clientWidth+1}})()")
   assert.equal(box.url,before.url);assert.equal(box.route,creator);assert.ok(box.width>=44&&box.height>=44&&box.inside&&!box.overflow)
   assert.match(box.full,/app=messenger/);if(creator)assert.ok(box.full.includes('creator='+creator))
   await click('#messenger-close')
   await until(()=>evaluate("!document.querySelector('#messenger-dialog').open && !document.querySelector('#messenger-frame-host iframe')"),'embedded Messenger closes and unloads')
   assert.deepEqual(await evaluate("({url:location.href,scroll:scrollY,tab:document.querySelector('#profile [aria-selected=true]')?.textContent})"),before)
  }
  const layout=()=>evaluate("(()=>{const rect=e=>e.getBoundingClientRect();return {viewport:innerWidth,scroll:document.documentElement.scrollWidth,header:rect(document.querySelector('.top')).width,feed:rect(document.querySelector('#feed')).width,rail:getComputedStyle(document.querySelector('#rail')).display,bottom:getComputedStyle(document.querySelector('#bottom')).display,returnLink:rect(document.querySelector('.dev-return')).height,stories:document.querySelectorAll('.story').length}})()")
  await call('Page.enable');await call('Network.enable');await call('Network.setBlockedURLs',{urls:['https://*']})
  await call('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false})
  await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/stripagram/'})
  await until(()=>evaluate("document.querySelectorAll('#feed>.post').length>0"),'feed')
  let l=await layout()
  assert.ok(l.header<140&&l.feed<=540&&l.scroll<=l.viewport+1&&l.returnLink>=44)
  assert.equal(l.stories,10);assert.equal(l.bottom,'none')
  assert.match(await evaluate("document.querySelector('#rail [aria-label=Messages]').getAttribute('href')"),/app=messenger/)
  await verifyMessenger('#rail [aria-label=Messages]',null)
  await click('#feed [aria-label="Like post"]')
  await click('#rail [aria-label=Activity]')
  assert.match(await evaluate("document.querySelector('#feed').textContent"),/Liked/)
  await click('#rail [aria-label=Discover]')
  assert.equal(await evaluate("document.querySelector('#discover-tools').hidden"),false)
  await evaluate("(()=>{const e=document.querySelector('#search');e.value='lucy';e.dispatchEvent(new Event('input',{bubbles:true}))})()")
  assert.match(await evaluate("document.querySelector('[aria-label=\"Matching creators\"]').textContent"),/Lucy/)
  await click('#rail [aria-label=Reels]')
  assert.equal(await evaluate("document.querySelector('#heading').textContent"),'Reels')
  assert.match(await evaluate("document.querySelector('#feed').textContent"),/Creative spotlight/)
  assert.doesNotMatch(await evaluate("document.querySelector('#feed').textContent"),/Women who code|Girls get things done/)
  await evaluate("[...document.querySelectorAll('#feed>.post')].find(p=>p.textContent.includes('Creative spotlight')).querySelector('[aria-label=\"Bookmark post\"]').click()")
  await click('#rail [aria-label=Menu]')
  await click('.community-menu [aria-label="Saved and reposts"]')
  assert.match(await evaluate("document.querySelector('#feed').textContent"),/Creative spotlight/)
  assert.doesNotMatch(await evaluate("document.querySelector('#feed').textContent"),/Women who code|Girls get things done/)
  await click('#rail [aria-label=Reels]')
  await click('#feed .reel-open')
  assert.equal(await evaluate("document.querySelector('dialog').open"),true)
  const firstReel=await evaluate("document.querySelector('#modal-title').textContent")
  await click('dialog [aria-label="Next reel"]')
  assert.notEqual(await evaluate("document.querySelector('#modal-title').textContent"),firstReel)
  await click('#modal-close')
  await click('#rail [aria-label=Menu]')
  assert.equal(await evaluate("document.querySelector('dialog').open"),true)
  await click('.community-menu [aria-label=VIP]')
  assert.match(await evaluate("document.querySelector('#heading').textContent"),/VIP/)
  for(const width of [390,240]){
   await call('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:844})
   await click('#bottom [aria-label=Home]')
   l=await layout()
   assert.ok(l.scroll<=l.viewport+1&&l.feed<=l.viewport&&l.returnLink>=44,'no overflow or missing return at '+width)
   assert.equal(l.rail,'none');assert.notEqual(l.bottom,'none')
   await verifyMessenger('#bottom [aria-label=Messages]',null)
   await click('#mobile-tools [aria-label=Menu]');assert.equal(await evaluate("document.querySelector('dialog').open"),true)
   await click('#modal-close')
  }
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,screenWidth:390,screenHeight:844})
  await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/stripagram/?profile=erica'})
  await until(()=>evaluate("!!document.querySelector('#profile [aria-label=\"Open Creator spotlight · Sal Munoz\"]')"),'Erica spotlight profile tile')
  assert.equal(await evaluate("document.querySelector('#feed').hidden"),true)
  assert.equal(await evaluate("!!document.querySelector('#profile [aria-label=\"Open Girls get things done\"]')"),false)
  assert.equal(await evaluate("getComputedStyle(document.querySelector('#profile .gallery')).gridTemplateColumns.split(' ').length"),3)
  assert.match(await evaluate("document.querySelector('#profile .profile-message').getAttribute('href')"),/app=messenger/)
  await verifyMessenger('#profile .profile-message','erica')
  assert.equal(await evaluate("document.querySelector('#profile [aria-label=\"View Erica following\"] b').textContent"),'12')
  await click('#profile [aria-label="View Erica following"]')
  for(const area of ['penny','lucy','ashley','kandy','beth','jenna','annie','ling','jenn']){
   assert.ok((await evaluate("document.querySelector('dialog a[href=\"/stripagram/?profile="+area+"\"]').textContent")).endsWith('@'+area))
  }
  assert.equal(await evaluate("document.querySelector('dialog a[href=\"https://www.instagram.com/salmunoz/\"]').textContent"),'@salmunoz ↗')
  assert.equal(await evaluate("document.querySelector('dialog a[href=\"https://www.instagram.com/nixxi.cat/\"]').textContent"),'@nixxi.cat ↗')
  await click('#modal-close')
  await click('#profile [aria-label="Open Creator spotlight · Sal Munoz"]')
  await until(()=>evaluate("document.querySelector('dialog[open] video[aria-label=\"Creator spotlight · Sal Munoz\"]')?.readyState>=2"),'Sal Munoz local video decoded',30000)
  const decoded=await evaluate("(()=>{const v=document.querySelector('dialog[open] video[aria-label=\"Creator spotlight · Sal Munoz\"]');return {width:v.videoWidth,height:v.videoHeight}})()")
  assert.ok(Math.abs(decoded.width-576)<=4&&decoded.height===1030,'decoded portrait display dimensions (sample aspect ratio may round width)')
  assert.equal(await evaluate("document.querySelector('dialog[open] .credit-link').getAttribute('href')"),'https://www.instagram.com/salmunoz/')
  await until(()=>evaluate("document.querySelector('dialog[open] video[aria-label=\"Creator spotlight · Sal Munoz\"]')?.currentTime>0.1"),'actual muted video playback',10000)
  await click('#modal-close')
  await click('#profile [aria-label="Show post list"]')
  assert.equal(await evaluate("document.querySelector('#feed').hidden"),false)
  assert.match(await evaluate("document.querySelector('#feed').textContent"),/Sal Munoz/)
  await click('#profile [aria-label="Show media grid"]')
  assert.equal(await evaluate("document.querySelector('#feed').hidden"),true)
  for(const width of [390,240]){
   await call('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true,screenWidth:width,screenHeight:844})
   assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1 && document.querySelector('#profile .gallery').scrollWidth<=document.querySelector('#profile .gallery').clientWidth+1"),'profile fits '+width+' px')
  }
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true,screenWidth:390,screenHeight:844})
  for(const [area,name] of [['beth','Beth'],['jenna','Jenna'],['annie','Annie'],['ling','Ling'],['jenn','Jenn']]){
   await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/stripagram/?profile='+area})
   await until(()=>evaluate("document.querySelector('#profile h2')?.textContent==="+JSON.stringify(name)),name+' profile')
   assert.equal(await evaluate("document.querySelector('#profile .profile-handle').textContent"),'@'+area)
   assert.equal(await evaluate("document.querySelector('#profile .stats .following-control b').textContent"),'9')
   assert.equal(await evaluate("document.querySelector('#profile .profile-message').getAttribute('href')"),'/?app=messenger&creator='+area)
   assert.ok(await evaluate("!!document.querySelector('#profile a[href=\\\"https://www.wildcarddev.com/"+area+"/after-hours\\\"]')"))
   await click('#profile .following-control')
   assert.equal(await evaluate("document.querySelectorAll('dialog[open] a[href^=\\\"/stripagram/?profile=\\\"]').length"),9)
   await click('#modal-close')
  }
 }finally{socket?.close();chrome.kill();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true}).catch(()=>{})}
})
