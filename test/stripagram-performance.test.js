import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext,Script} from 'node:vm'
const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
const source=html.slice(html.indexOf('const trackedMedia='),html.indexOf('function getAsset('))
test('managed video lifecycle starts only visible avatars and releases removed media',()=>{
 const result=runInNewContext(`
 let visibleVideos=[],callback,observed=new Set();
 const document={hidden:false,querySelectorAll:()=>visibleVideos,addEventListener(){}};
 const modal={open:false,contains:()=>false};
 class IntersectionObserver{constructor(cb){callback=cb}observe(v){observed.add(v)}unobserve(v){observed.delete(v)}}
 function video(controls=false){return {controls,paused:true,preload:'none',dataset:{managedSrc:'/media'},src:controls?'/media':'',plays:0,loads:0,getAttribute(k){return this[k]},play(){this.paused=false;this.plays++;return Promise.resolve()},pause(){this.paused=true},removeAttribute(k){this[k]=''},load(){this.loads++}}}
 ${source}
 const auto=video(),manual=video(true);
 visibleVideos=[auto,manual];syncMedia();
 const initial=[auto.src,auto.plays,manual.preload,manual.plays];
 function intersect(v,on){callback([{target:v,isIntersecting:on,intersectionRatio:on?1:0}])}
 intersect(auto,true);intersect(manual,true);
 const onscreen=[auto.src,auto.plays,manual.preload,manual.plays];
 intersect(auto,false);
 const offscreen=auto.paused;
 intersect(auto,true);document.hidden=true;refreshMedia();
 const hidden=auto.paused;
 document.hidden=false;refreshMedia();
 const returned=!auto.paused;
 manual.play();intersect(manual,false);intersect(manual,true);
 const manualNotResumed=manual.paused;
 visibleVideos=[];syncMedia();
 ({initial,onscreen,offscreen,hidden,returned,manualNotResumed,released:[auto.src,auto.loads,observed.size,trackedMedia.size]})
 `);
 assert.deepEqual(JSON.parse(JSON.stringify(result)),{initial:['',0,'none',0],onscreen:['/media',1,'metadata',0],offscreen:true,hidden:true,returned:true,manualNotResumed:true,released:['',1,0,0]});
});
test('profile search preserves profile media and video setup remains lazy',()=>{
 assert.match(html,/query=e.target.value.trim\(\).toLowerCase\(\);renderFeed\(\)/);
 assert.match(html,/video.preload='none'/);
 assert.doesNotMatch(html,/video.autoplay=true/);
 assert.match(html,/img.decoding='async'/);
 assert.doesNotThrow(()=>new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]));
});
