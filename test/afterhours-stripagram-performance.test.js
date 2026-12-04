import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../public/static/stripagram-viewport.js',import.meta.url),'utf8')
function harness(mode='lightweight'){
 const observers=[],mutations=[]
 const document=Object.assign(new EventTarget(),{hidden:false,documentElement:{}})
 const window={navigator:{hardwareConcurrency:8},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})}
 class IntersectionObserver{
  constructor(cb){this.cb=cb;observers.push(this)}
  observe(target){this.target=target}
  disconnect(){this.disconnected=true}
  see(ratio){this.cb([{target:this.target,isIntersecting:ratio>0,intersectionRatio:ratio}])}
 }
 class MutationObserver{constructor(cb){this.cb=cb;mutations.push(this)}observe(){}}
 window.IntersectionObserver=IntersectionObserver
 runInNewContext(source,{window,document,IntersectionObserver,MutationObserver,URL,location:{href:'https://party.wildcarddev.com/stripagram/?performance='+mode},localStorage:{getItem:()=>null}})
 const video=()=>Object.assign(new EventTarget(),{
  isConnected:true,dataset:{},src:null,paused:true,loads:0,plays:0,
  getAttribute(){return this.src},setAttribute(_,v){this.src=v},removeAttribute(){this.src=null},
  pause(){this.paused=true},play(){this.paused=false;this.plays++;return Promise.resolve()},load(){this.loads++},
 })
 return {document,register:window.WildCardDecorativeMedia.register,observers,mutations,video}
}
test('lightweight registers without loading, caps playback, releases on hide and removal',()=>{
 const h=harness(),a=h.video(),b=h.video()
 h.register(a,'/a.mp4');h.register(b,'/b.mp4')
 assert.equal(a.src,null);assert.equal(b.src,null)
 assert.equal(a.preload,'none');assert.equal(a.autoplay,false)
 h.observers[0].see(.5);assert.equal(a.src,'/a.mp4');assert.equal(a.paused,false)
 h.observers[1].see(1);assert.equal(a.src,null);assert.equal(a.paused,true);assert.equal(b.src,'/b.mp4')
 h.document.hidden=true;h.document.dispatchEvent(new Event('visibilitychange'))
 assert.equal(b.src,null);assert.equal(b.paused,true)
 h.document.hidden=false;h.document.dispatchEvent(new Event('visibilitychange'))
 assert.equal(b.src,'/b.mp4')
 b.isConnected=false;h.mutations[0].cb()
 assert.equal(b.src,null);assert.equal(h.observers[1].disconnected,true)
 assert.equal(a.src,'/a.mp4')
 h.observers[0].see(0);assert.equal(a.src,null)
 h.observers[0].see(1);assert.equal(a.src,'/a.mp4')
})
test('cinematic retains multiple visible videos but never plays offscreen',()=>{
 const h=harness('cinematic'),a=h.video(),b=h.video()
 h.register(a,'/a.mp4');h.register(b,'/b.mp4')
 h.observers[0].see(1);h.observers[1].see(1)
 assert.equal(a.src,'/a.mp4');assert.equal(b.src,'/b.mp4')
 h.observers[0].see(0);assert.equal(a.src,null);assert.equal(b.src,'/b.mp4')
})
test('manual players are not registered by the generic asset factory',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 assert.match(html,/if\(!controls\)\{video\.autoplay=true;decorativeSource\(video,mediaUrl\(id\)\)\}else video\.src=mediaUrl\(id\)/)
 assert.match(html,/audio\.controls=true;audio\.preload='none'/)
 assert.match(html,/<script src="\/static\/stripagram-viewport\.js"><\/script>/)
})
