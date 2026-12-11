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
  attrs:new Map(),getAttribute(k){return k==="src"?this.src:this.attrs.get(k)??null},setAttribute(k,v){if(k==="src")this.src=v;else this.attrs.set(k,v)},removeAttribute(k){if(k==="src")this.src=null;else this.attrs.delete(k)},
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
test('all Stripagram video posts register for visible-only playback while music stays manual',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 assert.match(html,/video\.controls=false;video\.muted=true;video\.loop=true;video\.playsInline=true;video\.preload='none';video\.autoplay=true;decorativeSource\(video,mediaUrl\(id\)\)/)
 assert.match(html,/audio\.controls=true;audio\.preload='none'/)
 assert.match(html,/<script src="\/static\/stripagram-viewport\.js"><\/script>/)
})

test('React cleanup releases registered video and permits safe re-registration',()=>{
 const h=harness(),v=h.video()
 const dispose=h.register(v,'/a.mp4')
 assert.equal(v.controls,false);assert.equal(v.muted,true);assert.equal(v.loop,true);assert.equal(v.disablePictureInPicture,true);assert.equal(v.getAttribute('disablepictureinpicture'),'')
 h.observers[0].see(1);assert.equal(v.paused,false)
 dispose();assert.equal(v.paused,true);assert.equal(v.src,null)
 h.register(v,'/b.mp4');h.observers[1].see(1);assert.equal(v.src,'/b.mp4')
})
test('Party previews share the Stripagram controller; gallery viewers use visible loops while music controls stay independent',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 assert.match(read('index.html'),/stripagram-viewport\.js/)
 assert.match(read('src/App.jsx'),/WildCardDecorativeMedia\?\.register\(videoRef.current, src\)/)
 assert.match(read('src/components/ViewportClip.jsx'),/controls=\{false\}/)
 const area=read('src/afterhours/MemberArea.jsx')
 assert.match(area,/<ViewportClip src=\{mediaSrc\(item.id\)\} active=\{!viewer\}/)
 assert.match(area,/<ViewportClip key=\{current.id\} interactive src=\{mediaSrc\(current.id\)\}/)
 assert.match(area,/<audio key=\{currentTrack\?\.id\} controls/)
})

test('search refreshes only the feed, detached dialog media is released, and variable-ratio media fits its frame',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 assert.match(html,/function render\(\)\{renderNav\(\);renderProfile\(\);renderFeed\(\)\}/)
 assert.match(html,/query=e.target.value.trim\(\).toLowerCase\(\);renderFeed\(\)/)
 assert.match(html,/modal.addEventListener\('close',\(\)=>\$\('modal-content'\).replaceChildren\(\)\)/)
 assert.match(html,/img.decoding='async'/)
 assert.match(html,/\.managed-cover,\.managed-post-media,\.managed-profile-video\{[^}]*width:auto;height:auto;max-width:100%;[^}]*object-fit:cover/)
 assert.doesNotMatch(html,/backdrop-filter:blur\(14px\)/)
})

test('standalone member page loads the viewport controller before rendering its private gallery',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 const html=read('afterhours-members.html')
 assert.ok(html.indexOf('/static/stripagram-viewport.js')>=0)
 assert.ok(html.indexOf('/static/stripagram-viewport.js')<html.indexOf('/src/afterhours/members-main.jsx'))
 const clip=read('src/components/ViewportClip.jsx')
 assert.match(clip,/register\(ref.current, src, \{ interactive \}\)/)
 assert.match(clip,/role:'button'/)
 assert.match(clip,/prefers-reduced-motion/)
 assert.match(read('src/comms/CommsPanel.jsx'),/className="comms-media-player comms-video-player"\s+controls/)
})


test('Stripagram reserves known clip dimensions and remembers private video geometry after unloading',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const code=html.slice(html.indexOf('const clipDimensions='),html.indexOf('// Only the superseded Penny selfie assignment'))
 assert.ok(code.includes('function decorativeSource'))
 const registered=[]
 const create=runInNewContext(code+';decorativeSource',{window:{WildCardDecorativeMedia:{register:(v,src)=>registered.push(src)}}})
 function clip(){const props=new Map(),attrs=new Map();return Object.assign(new EventTarget(),{props,attrs,style:{setProperty:(k,v)=>props.set(k,v)},matches:()=>true,setAttribute:(k,v)=>attrs.set(k,v),videoWidth:0,videoHeight:0})}
 const encore=clip();create(encore,'/assets/kandy-encore.mp4')
 assert.equal(encore.props.get('--clip-width'),'480px');assert.equal(encore.props.get('--clip-ratio'),String(480/608))
 assert.equal(encore.disablePictureInPicture,true);assert.equal(encore.attrs.get('disablepictureinpicture'),'')
 const managed=clip();create(managed,'/api/afterhours/media?id=fixture')
 managed.videoWidth=640;managed.videoHeight=960;managed.dispatchEvent(new Event('loadedmetadata'))
 const stable=[...managed.props];managed.videoWidth=0;managed.videoHeight=0;managed.dispatchEvent(new Event('emptied'))
 assert.deepEqual([...managed.props],stable);assert.equal(managed.props.get('--clip-ratio'),String(640/960))
 assert.equal(registered.length,2)
 assert.match(html,/aspect-ratio:var\(--clip-ratio,1\.77777778\)/)
 assert.doesNotMatch(html,/\.managed-post-media\[data-wcd-decorative\]:not\(\[src\]\)/)
 assert.match(html,/video\[data-wcd-decorative\]\{pointer-events:none\}/)
})

test('native music controls reserve visible geometry independently of decorative video sizing',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 assert.match(html,/audio\.managed-post-media,audio\.managed-profile-video\{width:100%;max-width:480px;height:54px;max-height:none;margin-inline:auto\}/)
 assert.match(html,/audio\.controls=true;audio\.preload='none'/)
})
