import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {emptyStripagram,normalizeStripagram,withKandyMirrorPost} from '../src/afterhours/stripagramModel.js'
import {createContentHandler} from '../api/afterhours/creator-content.js'
test('three separate creator defaults and existing demo fields are editable',()=>{
 for(const area of ['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn']){const c=emptyStripagram(area);assert.equal(c.profile.handle,area);assert.deepEqual(normalizeStripagram(c),c)}
 assert.equal(emptyStripagram('penny').posts.length,3)
 assert.equal(emptyStripagram('kandy').posts.length,4)
 assert.equal(emptyStripagram('ashley').posts.length,0)
 const c=emptyStripagram('penny');c.posts[0].spot='url(bad)';assert.equal(normalizeStripagram(c),null)
})
test('stripagram reads and writes are isolated and still require creator grants',async()=>{
 const handler=createContentHandler({account:async()=>({id:'user'}),owner:()=>false,grant:async()=>false,list:async()=>[],stripRead:async()=>{throw Error('must not read')}})
 const req={method:'GET',headers:{},query:{area:'ashley',surface:'stripagram'}}
 const res={setHeader(){},status(n){this.code=n;return this},json(d){this.data=d;return this}}
 await handler(req,res);assert.equal(res.code,403)
 const allow=createContentHandler({account:async()=>({id:'user'}),owner:()=>true,list:async()=>[],read:async()=>{throw Error('wrong surface')},stripRead:async area=>({revision:0,content:emptyStripagram(area)})})
 await allow(req,res);assert.equal(res.code,200);assert.equal(res.data.content.profile.handle,'ashley')
})
test('profile page consumes scoped configuration without inserting HTML',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1]
 assert.doesNotThrow(()=>new Script(inline))
 assert.match(html,/surface=stripagram&area=/)
 assert.match(html,/Object.hasOwn\(people,requestedProfile\)/)
 assert.match(html,/managed\.get\(person\)/)
 assert.doesNotMatch(html,/\.innerHTML\s*=/)
})

test('stripagram owner writes use only the separate revisioned store',async()=>{
 let written
 const handler=createContentHandler({account:async()=>({id:'owner'}),owner:()=>true,list:async()=>[],save:async()=>{throw Error('wrong store')},stripSave:async(area,revision,content)=>{written={area,revision,content};return {revision:revision+1,content}}})
 const content=emptyStripagram('ashley')
 content.profile.bio='Updated creator biography'
 const req={method:'POST',headers:{host:'party.wildcarddev.com',origin:'https://party.wildcarddev.com'},query:{area:'ashley',surface:'stripagram'},body:{revision:0,content}}
 const res={setHeader(){},status(n){this.code=n;return this},json(d){this.data=d;return this}}
 await handler(req,res);assert.equal(res.code,200);assert.equal(written.area,'ashley');assert.equal(written.content.profile.bio,content.profile.bio);assert.equal(res.data.revision,1)
})


test('every Stripagram view retains a visible same-tab main-site return link',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const header=html.match(/<header class="top">[\s\S]*?<\/header>/)[0]
 assert.match(header,/<a class="dev-return" href="https:\/\/www\.wildcarddev\.com\/">← WildCard DEV<\/a>/)
 assert.match(header,/<a class="top-link" href="\/">← WildCard Party<\/a>/)
 assert.ok(html.indexOf(header)<html.indexOf('<section id="profile"'))
 assert.match(html,/\.rail-sites a\{[^}]*min-height:44px/)
 assert.match(html,/\.rail-sites \.dev-return\{width:auto;min-height:44px/)
 assert.doesNotMatch(html,/\.dev-return\s*\{[^}]*display\s*:\s*none/)
})


test('Stripagram saves mixed audio and image posts with profile assets in one revision',async()=>{
 const audio='00000000-0000-4000-8000-000000000101',image='00000000-0000-4000-8000-000000000102',video='00000000-0000-4000-8000-000000000103'
 const media=[{id:audio,type:'audio/mpeg'},{id:image,type:'image/png'},{id:video,type:'video/mp4'}]
 const content=emptyStripagram('kandy')
 content.bannerId=image;content.avatarId=video;content.posts[0].mediaId=audio;content.posts[1].mediaId=image;content.posts[2].mediaId=audio
 let written
 const handler=createContentHandler({account:async()=>({id:'owner'}),owner:()=>true,list:async()=>media,stripSave:async(area,revision,value)=>{written=value;return {revision:revision+1,content:value}}})
 const req={method:'POST',headers:{host:'party.wildcarddev.com',origin:'https://party.wildcarddev.com'},query:{area:'kandy',surface:'stripagram'},body:{revision:0,content}}
 const res={setHeader(){},status(n){this.code=n;return this},json(d){this.data=d;return this}}
 await handler(req,res);assert.equal(res.code,200);assert.equal(written.bannerId,image);assert.equal(written.avatarId,video);assert.equal(written.posts[0].mediaId,audio);assert.equal(written.posts[1].mediaId,image)
 req.body.content.bannerId=audio
 await handler(req,res);assert.equal(res.code,400)
 req.body.content.bannerId=image;req.query.surface='afterhours'
 await handler(req,res);assert.equal(res.code,400)
})
test('Stripagram audio post has controls, keeps its poster, and never autoplays',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1]
 const source=inline.slice(inline.indexOf('function assetNode('),inline.indexOf('const nav='))
 const art=inline.slice(inline.indexOf('function art('),inline.indexOf('function showModal('))
 const node=(tag,cls,txt)=>({tagName:tag.toUpperCase(),className:cls,matches(){return tag==="video"},textContent:txt,children:[],style:{setProperty(){}},append(...children){this.children.push(...children)},setAttribute(k,v){this[k]=v}})
 const render=new Function('node','getAsset','mediaUrl','window',source+art+';return art')(node,()=>({type:'audio/mpeg'}),id=>'/api/afterhours/media?id='+id)
 const result=render({who:'kandy',mediaId:'song',title:'Song',subtitle:'Music',mark:'♫',spot:'#123456'})
 assert.equal(result.children[0].className,'art')
 const audio=result.children[1];assert.equal(audio.tagName,'AUDIO');assert.equal(audio.controls,true);assert.equal(audio.preload,'none');assert.notEqual(audio.autoplay,true);assert.equal(audio.src,'/api/afterhours/media?id=song')
})

test('Penny selfie fallback is scoped to the matching post and preserves database media precedence',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1]
 const source=inline.slice(inline.indexOf('function assetNode('),inline.indexOf('const nav='))
 const art=inline.slice(inline.indexOf('function art('),inline.indexOf('function showModal('))
 const node=(tag,cls,txt)=>({tagName:tag.toUpperCase(),className:cls,matches(){return tag==="video"},textContent:txt,children:[],style:{setProperty(){}},append(...children){this.children.push(...children)},setAttribute(k,v){this[k]=v}})
 const render=new Function('node','getAsset','mediaUrl','window',source+art+';return art')(node,(_who,id)=>['assigned','c3b0b63d-c7b6-4e4b-85c1-8572985d8812'].includes(id)?{type:'image/png'}:null,id=>'/api/afterhours/media?id='+id,{})
 const post={who:'penny',id:'00000000-0000-4000-8000-000000000003',title:'Selfie',spot:'#123456'}
 for(const id of [post.id,'lights']){
  const video=render({...post,id});assert.equal(video.tagName,'VIDEO');assert.equal(video.src,'/assets/penny/5479-panel.mp4');assert.equal(video.autoplay,true);assert.equal(video.muted,true);assert.equal(video.loop,true);assert.equal(video.playsInline,true);assert.notEqual(video.controls,true)
 }
 const retired='c3b0b63d-c7b6-4e4b-85c1-8572985d8812'
 assert.equal(render({...post,mediaId:retired}).src,'/assets/penny/5479-panel.mp4')
 assert.equal(render({...post,id:'other',mediaId:retired}).src,'/api/afterhours/media?id='+retired)
 assert.equal(render({...post,who:'kandy',mediaId:retired}).src,'/api/afterhours/media?id='+retired)
 assert.equal(render({...post,mediaId:'assigned'}).src,'/api/afterhours/media?id=assigned')
 assert.equal(render({...post,who:'kandy'}).tagName,'DIV')
 assert.equal(render({...post,id:'other'}).tagName,'DIV')
})

test('Kandy cover alone loops silently and preserves managed video and motion preference',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1]
 const source=inline.slice(inline.indexOf('const clipDimensions='),inline.indexOf('// Only the superseded'))+inline.slice(inline.indexOf('function profileCover('),inline.indexOf('function renderProfile('))
 const image={tagName:'IMG',src:'/api/afterhours/media?id=old'},assigned={tagName:'VIDEO'},fallback={tagName:'DIV'}
 const node=(tag,cls)=>({tagName:tag.toUpperCase(),className:cls,matches(){return tag==="video"},style:{setProperty(){}},setAttribute(k,v){this[k]=v},addEventListener(k,fn){this[k]=fn},replaceWith(el){this.replacement=el}})
 let reduced=false
 const cover=new Function('assetNode','publicDirectorMedia','node','window',source+';return profileCover')((_who,id)=>id==='video'?assigned:id==='old'?image:null,()=>fallback,node,{matchMedia:()=>({matches:reduced})})
 const v=cover('kandy',{bannerId:'old'})
 assert.equal(v.src,'/assets/kandy-stripagram-cover.mp4')
 assert.equal(v.poster,image.src)
 for(const k of ['muted','defaultMuted','loop','playsInline','autoplay'])assert.equal(v[k],true)
 assert.notEqual(v.controls,true)
 v.error();assert.equal(v.replacement,image)
 assert.equal(cover('penny',{bannerId:'old'}),image)
 assert.equal(cover('kandy',{coverVideoId:'video',bannerId:'old'}),assigned)
 assert.equal(cover('kandy',{}),fallback)
 reduced=true;assert.equal(cover('kandy',{bannerId:'old'}),image)
})


test('Kandy Encore keeps independent audio and uses its catalog title',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1]
 const source=inline.slice(inline.indexOf('function assetNode('),inline.indexOf('const nav='))
 const art=inline.slice(inline.indexOf('function art('),inline.indexOf('function showModal('))
 const node=(tag,cls,txt)=>({tagName:tag.toUpperCase(),className:cls,matches(){return tag==="video"},textContent:txt,children:[],style:{setProperty(){}},append(...children){this.children.push(...children)},setAttribute(k,v){this[k]=v},addEventListener(k,fn){this[k]=fn}})
 const media={type:'audio/mpeg',name:'wc-vault__Music__Example Song.mp3'}
 const render=new Function('node','getAsset','mediaUrl','window',source+art+';return art')(node,()=>media,id=>'/api/afterhours/media?id='+id,{matchMedia:()=>({matches:false})})
 const p={who:'kandy',id:'00000000-0000-4000-8000-000000000006',mediaId:'song',title:'Encore',subtitle:'Final number',mark:'♫',spot:'#123456'}
 const [v,label,audio]=render(p).children
 assert.equal(v.tagName,'VIDEO');assert.equal(v.src,'/assets/kandy-encore.mp4')
 for(const key of ['muted','loop','autoplay','playsInline'])assert.equal(v[key],true)
 assert.equal(label.textContent,'Example Song');assert.equal(audio.tagName,'AUDIO');assert.equal(audio.controls,true);assert.notEqual(audio.autoplay,true)
 assert.equal(audio.src,'/api/afterhours/media?id=song')
 assert.equal(render({...p,who:'penny'}).children[0].className,'art')
 assert.equal(render({...p,id:'other'}).children[0].className,'art')
 for(const id of ['violet','00000000-0000-4000-8000-000000000002']){
  const [video,title,player]=render({...p,id,title:'Violet Frequency'}).children
  assert.equal(video.src,'/assets/kandy-violet-frequency.mp4')
  assert.equal(video.autoplay,true);assert.equal(video.muted,true);assert.equal(video.loop,true);assert.equal(video.playsInline,true);assert.notEqual(video.controls,true)
  assert.equal(title.textContent,'Example Song');assert.equal(player.tagName,'AUDIO');assert.equal(player.controls,true);assert.notEqual(player.autoplay,true)
  assert.equal(player.src,'/api/afterhours/media?id=song')
 }
})

test('Kandy mirror post is added once without overwriting saved posts and is removable',()=>{
 const base=emptyStripagram('kandy')
 const legacy={...base,posts:base.posts.slice(1)}
 delete legacy.kandyMirrorInitialized
 const next=withKandyMirrorPost(legacy)
 assert.equal(next.posts.length,4)
 assert.deepEqual(next.posts.slice(1),legacy.posts)
 assert.equal(next.posts[0].id,'00000000-0000-4000-8000-000000000007')
 assert.deepEqual(normalizeStripagram(next),next)
 const removed={...next,posts:next.posts.slice(1)}
 assert.deepEqual(withKandyMirrorPost(normalizeStripagram(removed)),removed)
})
test('Kandy mirror plays a silent loop with or without an independently chosen song',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1]
 const source=inline.slice(inline.indexOf('function assetNode('),inline.indexOf('const nav='))
 const art=inline.slice(inline.indexOf('function art('),inline.indexOf('function showModal('))
 const node=(tag,cls,txt)=>({tagName:tag.toUpperCase(),className:cls,matches(){return tag==="video"},textContent:txt,children:[],style:{setProperty(){}},append(...children){this.children.push(...children)},setAttribute(k,v){this[k]=v},addEventListener(k,fn){this[k]=fn}})
 let reduced=false
 const render=new Function('node','getAsset','mediaUrl','window',source+art+';return art')(node,(_who,id)=>id==='song'?{type:'audio/mpeg',name:'Example Song.mp3'}:null,id=>'/api/afterhours/media?id='+id,{matchMedia:()=>({matches:reduced})})
 const p={who:'kandy',id:'00000000-0000-4000-8000-000000000007',title:'Just for Fun',subtitle:'Mirror moment',mark:'K',spot:'#123456'}
 const v=render(p)
 assert.equal(v.src,'/assets/kandy-fun-mirror.mp4')
 for(const k of ['muted','loop','autoplay','playsInline'])assert.equal(v[k],true)
 const [video,title,audio]=render({...p,mediaId:'song'}).children
 assert.equal(video.src,v.src);assert.equal(title.textContent,'Example Song');assert.equal(audio.controls,true);assert.notEqual(audio.autoplay,true)
 reduced=true
 assert.equal(render(p).className,'art')
 assert.equal(render({...p,mediaId:'song'}).children[0].className,'art')
})

test('Erica’s shared reels, verified following link stay separate from managed posts',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
 const source=html.slice(html.indexOf('const people='),html.indexOf('let posts='))+html.slice(html.indexOf('const ericaReels='),html.indexOf('function renderProfile('))
 const node=(tag,cls,txt)=>({tagName:tag.toUpperCase(),className:cls,textContent:txt,children:[],dataset:{},append(...children){this.children.push(...children)},setAttribute(key,value){this[key]=value}})
 let followingModal
 const showModal=(title,body)=>{followingModal={title,body};return followingModal}
 const render=new Function('node','showModal','window','decorativeSource',source+';return {reels:ericaReels,following:followingFor,card:ericaReelCard,modal:showFollowing}')(node,showModal,{matchMedia:()=>({matches:false})},(video,src)=>{video.src=src})
 assert.deepEqual(render.reels.map(r=>r.id),['C7chci0BxcH'])
 const areas=['penny','kandy','ashley','lucy','erica','beth','jenna','annie','ling','jenn']
 for(const area of areas){
  const following=render.following(area)
  assert.equal(following.length,area==='erica'?12:9)
  assert.deepEqual(following.filter(r=>r.area).map(r=>r.area),areas.filter(x=>x!==area))
  render.modal(area)
  for(const followed of areas.filter(x=>x!==area)){
   const link=followingModal.body.children.find(child=>child.href==='/stripagram/?profile='+followed)
   assert.ok(link);assert.ok(link.textContent.endsWith('@'+followed));assert.equal(link.target,undefined)
  }
 }
 assert.deepEqual(render.following('erica').filter(r=>!r.area).map(r=>r.handle),['its.averystrrr','salmunoz','nixxi.cat'])
 for(const reel of render.reels){
  const card=render.card(reel)
  assert.equal(card.dataset.reel,reel.id)
  const frame=card.children[1]
  if(reel.fallback){assert.equal(frame.tagName,'VIDEO');assert.equal(frame.src,'/assets/erica-creative-spotlight.mp4');for(const k of ['muted','loop','playsInline','autoplay'])assert.equal(frame[k],true)}
  else{assert.equal(frame.tagName,'IFRAME');assert.equal(frame.loading,'lazy');assert.equal(frame.src,'https://www.instagram.com/reel/'+reel.id+'/embed/')}
  assert.equal(card.children[3].children[0].href,'https://www.instagram.com/reel/'+reel.id+'/')
 }
 render.modal('erica')
 assert.equal(followingModal.title,'Following')
 for(const area of ['penny','lucy','ashley','kandy','beth','jenna','annie','ling','jenn']){
  const link=followingModal.body.children.find(child=>child.href==='/stripagram/?profile='+area)
  assert.ok(link)
  assert.ok(link.textContent.endsWith('@'+area))
  assert.equal(link.target,undefined)
 }
 for(const handle of ['its.averystrrr','salmunoz','nixxi.cat'])assert.ok(followingModal.body.children.some(child=>child.href==='https://www.instagram.com/'+handle+'/'))
 assert.doesNotMatch(html,/Df49Kw7tc5c|Women who code|DffBvejhqOM|Girls get things done/)
 assert.doesNotMatch(readFileSync(new URL('../src/afterhours/OwnerContentEditor.jsx',import.meta.url),'utf8'),/ig-Df49Kw7tc5c|Women who code|ig-DffBvejhqOM|Girls get things done/)
 assert.match(html,/label==='following'\?button\('','following-control',\(\)=>showFollowing\(person\)/)
 assert.match(html,/view==='profile'&&person==='erica'&&!query/)
})

test('Stripagram galleries and creator collaboration metadata validate without weakening media access',()=>{
 const c=emptyStripagram('erica')
 const image='00000000-0000-4000-8000-000000000221',image2='00000000-0000-4000-8000-000000000222',video='00000000-0000-4000-8000-000000000223'
 const p={id:'00000000-0000-4000-8000-000000000225',title:'Gallery',body:'After Hours',mediaId:null,link:'',place:'Gallery',type:'backstage',subtitle:'',mark:'E',spot:'#653b94',likes:0,galleryIds:[image,image2],collaborators:['penny'],reactions:{penny:'💜'}}
 c.posts=[p];c.reposts=[{area:'penny',id:'00000000-0000-4000-8000-000000000001'}]
 assert.deepEqual(normalizeStripagram(c,'erica'),c)
 assert.equal(normalizeStripagram({...c,posts:[{...p,galleryIds:[image,image]}]},'erica'),null)
 assert.equal(normalizeStripagram({...c,posts:[{...p,mediaId:video}]},'erica'),null)
 assert.equal(normalizeStripagram({...c,posts:[{...p,collaborators:['erica']}]},'erica'),null)
 assert.equal(normalizeStripagram({...c,posts:[{...p,reactions:{penny:'<script>'}}]},'erica'),null)
 assert.equal(normalizeStripagram({...c,reposts:[{area:'erica',id:p.id}]},'erica'),null)
 assert.equal(normalizeStripagram({...c,reposts:[{area:'lucy',id:'ig-DffBvejhqOM'}]},'erica'),null)
})
test('Creator content save enforces private gallery media and image thumbnails',async()=>{
 const image='00000000-0000-4000-8000-000000000221',image2='00000000-0000-4000-8000-000000000222',video='00000000-0000-4000-8000-000000000223'
 const content=emptyStripagram('erica')
 const p={id:'00000000-0000-4000-8000-000000000225',title:'Gallery',body:'After Hours',mediaId:null,link:'',place:'Gallery',type:'backstage',subtitle:'',mark:'E',spot:'#653b94',likes:0,galleryIds:[image,image2],collaborators:['penny'],reactions:{penny:'💜'}}
 content.posts=[p];const media=[{id:image,type:'image/webp'},{id:image2,type:'image/webp'},{id:video,type:'video/mp4'}]
 let saved
 const handler=createContentHandler({account:async()=>({id:'owner'}),owner:()=>true,list:async()=>media,stripSave:async(area,rev,c)=>{saved=c;return {revision:rev+1,content:c}}})
 const req={method:'POST',headers:{host:'party.wildcarddev.com',origin:'https://party.wildcarddev.com'},query:{area:'erica',surface:'stripagram'},body:{revision:0,content}}
 const res={setHeader(){},status(n){this.code=n;return this},json(d){this.data=d;return this}}
 await handler(req,res);assert.equal(res.code,200);assert.deepEqual(saved.posts[0].galleryIds,[image,image2])
 req.body.content.posts=[{...p,galleryIds:[video]}];await handler(req,res);assert.equal(res.code,400)
 req.body.content.posts=[{...p,galleryIds:[],mediaId:video,posterId:image}];await handler(req,res);assert.equal(res.code,200)
 req.body.content.posts=[{...p,galleryIds:[],mediaId:video,posterId:video}];await handler(req,res);assert.equal(res.code,400)
 req.body.content.posts=[{...p,galleryIds:['00000000-0000-4000-8000-000000000999']}];await handler(req,res);assert.equal(res.code,400)
})

test('Erica public swim and gallery posts resolve without a signed-in catalog and never duplicate managed copies',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8');
 const decl=html.slice(html.indexOf('const ericaPublicPosts='),html.indexOf('const managed=new Map()'));
 const all=html.slice(html.indexOf('function allPosts('),html.indexOf('function creatorReposts('));
 const render=new Function('posts','ericaReels',decl+all+';return allPosts()');
 const publicPosts=render([],[]).filter(p=>p.who==='erica');
 assert.equal(publicPosts.length,4);
 const [,gallery,swim,sal]=publicPosts;
 assert.equal(sal.creditHandle,'salmunoz');assert.match(sal.caption,/@salmunoz/);assert.match(sal.title,/Sal Munoz/);
 assert.equal(gallery.publicGallery.length,7);assert.deepEqual(gallery.collaborators,['penny']);
 assert.match(swim.caption,/Swimwear is optional after hours/);
 for(const url of [...gallery.publicGallery,swim.publicVideo,swim.publicPoster,sal.publicVideo,sal.publicPoster]){
  assert.match(url,/^\/assets\/erica\//);
  assert.ok(readFileSync(new URL('../public'+url,import.meta.url)).length>1000);
 }
 const managed={...swim,mediaId:'private-video',posterId:'private-poster',caption:'Updated caption'};
 const combined=render([managed,{who:'erica',id:'different',title:'Other post'}],[]).filter(p=>p.who==='erica');
 assert.equal(combined.length,5);
 const updatedSwim=combined.find(p=>p.id===swim.id);
 assert.equal(updatedSwim.mediaId,null);
 assert.equal(updatedSwim.publicVideo,swim.publicVideo);assert.equal(updatedSwim.caption,'Updated caption');
 assert.match(html,/if\(p\.publicGallery\?\.length\|\|p\.galleryIds\?\.length\)return photoGallery\(p\)/);
 assert.match(html,/Boolean\(p\.reel\|\|p\.publicVideo\)/);
})


test('Annie public Neon Trio gallery is a single ordered post with three real WebP assets',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8');
 const decl=html.slice(html.indexOf('const ericaPublicPosts='),html.indexOf('const managed=new Map()'));
 const all=html.slice(html.indexOf('function allPosts('),html.indexOf('function creatorReposts('));
 const render=new Function('posts','ericaReels',decl+all+';return allPosts()');
 const annie=render([],[]).filter(p=>p.who==='annie');
 assert.equal(annie.length,1);const [p]=annie;
 assert.equal(p.id,'1e9ed3c9-9707-40d1-92d1-056d3367e28c');
 assert.deepEqual(p.publicGallery,['/assets/annie/Annie-Neon-Trio-1.webp','/assets/annie/Annie-Neon-Trio-2.webp','/assets/annie/Annie-Neon-Trio-3.webp']);
 for(const url of p.publicGallery){const bytes=readFileSync(new URL('../public'+url,import.meta.url));assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length>1000)}
 const combined=render([{...p,caption:'Updated',mediaId:'private'},{who:'erica',id:p.id,title:'Unrelated'}],[]);
 assert.equal(combined.filter(item=>item.who==='annie'&&item.id===p.id).length,1);
 assert.equal(combined.find(item=>item.who==='annie').caption,'Updated');
 assert.equal(combined.find(item=>item.who==='annie').mediaId,null);
 assert.ok(combined.some(item=>item.who==='erica'&&item.id===p.id));
})

test('Ashley and Beth creator spotlights retain correct public credits; Jenna avatar does not replace the cover',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8');
 const decl=html.slice(html.indexOf('const ericaPublicPosts='),html.indexOf('const managed=new Map()'));
 const all=html.slice(html.indexOf('function allPosts('),html.indexOf('function creatorReposts('));
 const render=new Function('posts','ericaReels',decl+all+';return allPosts()');
 const publicPosts=render([],[]);
 for(const [who,handle,id] of [['ashley','rainhearts','91ec9f6e-b44a-4d61-98bc-25fe28189afd'],['beth','lilianaheartsss','63e22a6a-2be3-4340-8be1-6efde449e03d']]){
  const p=publicPosts.find(post=>post.who===who&&post.id===id);assert.ok(p);
  assert.equal(p.creditHandle,handle);
  assert.ok(p.publicVideo&&p.publicPoster);
  for(const url of [p.publicVideo,p.publicPoster])assert.ok(readFileSync(new URL('../public'+url,import.meta.url)).length>1000);
  const combined=render([{...p,mediaId:'private-id'}],[]).filter(post=>post.who===who&&post.id===id);assert.equal(combined.length,1);assert.equal(combined[0].mediaId,null)
 }
 const peopleSource=html.slice(html.indexOf('const people='),html.indexOf('let posts='));
 const mediaSource=html.slice(html.indexOf('function publicDirectorMedia('),html.indexOf('function avatar('));
 const publicMedia=new Function('node','window','decorativeSource',peopleSource+mediaSource+';return publicDirectorMedia')((tag,cls)=>({tag,cls}),{matchMedia:()=>({matches:false})},(v,url)=>{v.src=url});
 const avatar=publicMedia('jenna','managed-avatar');assert.equal(avatar.src,'/assets/jenna/Jenna-Stripagram-Avatar.mp4');assert.equal(avatar.poster,'/assets/jenna/Jenna-Stripagram-Avatar.webp');assert.equal(avatar.muted,true);assert.equal(avatar.loop,true);assert.equal(publicMedia('jenna','managed-cover'),null);
 for(const path of [avatar.src,avatar.poster])assert.ok(readFileSync(new URL('../public'+path,import.meta.url)).length>1000)
})


test('Jenna publishes Beth Poolside as one ordered five-photo gallery without duplicates',()=>{
 const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8');
 const decl=html.slice(html.indexOf('const ericaPublicPosts='),html.indexOf('const managed=new Map()'));
 const all=html.slice(html.indexOf('function allPosts('),html.indexOf('function creatorReposts('));
 const render=new Function('posts','ericaReels',decl+all+';return allPosts()');
 const items=render([],[]).filter(p=>p.who==='jenna');assert.equal(items.length,1);
 const [p]=items;assert.equal(p.id,'b6645151-03f4-4b23-85df-13a9553c907f');assert.deepEqual(p.publicGallery,['/assets/jenna/Beth-Poolside-1.webp','/assets/jenna/Beth-Poolside-2.webp','/assets/jenna/Beth-Poolside-3.webp','/assets/jenna/Beth-Poolside-4.webp','/assets/jenna/Beth-Poolside-5.webp']);
 for(const url of p.publicGallery){const bytes=readFileSync(new URL('../public'+url,import.meta.url));assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length>1000)}
 const combined=render([{...p,caption:'Updated',mediaId:'private'},{who:'beth',id:p.id,title:'Unrelated'}],[]);
 assert.equal(combined.filter(item=>item.who==='jenna'&&item.id===p.id).length,1);
 assert.equal(combined.find(item=>item.who==='jenna').mediaId,null);
 assert.ok(combined.some(item=>item.who==='beth'&&item.id===p.id));
})
