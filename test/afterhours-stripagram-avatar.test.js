import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext,Script} from 'node:vm'
const html=readFileSync(new URL('../public/stripagram/index.html',import.meta.url),'utf8')
test('StripaGram profile avatar expands and collapses for every creator without replacing media',()=>{
 const source=html.slice(html.indexOf('function profileAvatar('),html.indexOf('function renderProfile('))
 for(const who of ['penny','kandy','ashley']){
  const result=runInNewContext(`
    let avatarExpanded=false;
    const people={penny:{name:'Penny'},kandy:{name:'Kandy'},ashley:{name:'Ashley'}};
    const media={who};
    const ring=()=>media;
    const button=(text,cls,onclick)=>({onclick,attrs:{},append(x){this.child=x},setAttribute(k,v){this.attrs[k]=v}});
    const top={expanded:false,classList:{toggle(k,v){top.expanded=v}}};
    ${source}
    const b=profileAvatar(who,top);
    const initial=[top.expanded,b.attrs['aria-pressed'],b.attrs['aria-label']];
    b.onclick();
    const open=[top.expanded,b.attrs['aria-pressed'],b.attrs['aria-label'],b.child===media];
    b.onclick();
    ({initial,open,closed:[top.expanded,b.attrs['aria-pressed'],b.child===media]})
  `,{who});
  const name=who[0].toUpperCase()+who.slice(1);
  assert.equal(JSON.stringify(result.initial),JSON.stringify([false,'false','Enlarge '+name+' profile picture']));
  assert.equal(JSON.stringify(result.open),JSON.stringify([true,'true','Reduce '+name+' profile picture',true]));
  assert.equal(JSON.stringify(result.closed),JSON.stringify([false,'false',true]));
 }
 assert.match(html,/top\.append\(profileAvatar\(person,top\),info\)/)
 assert.match(html,/if\(person!==who\)avatarExpanded=false/)
 assert.match(html,/if\(v!=='profile'\)avatarExpanded=false/)
 assert.match(html,/width:min\(100%,320px\)/)
 assert.doesNotThrow(()=>new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]))
})

test('profile creator rail reuses animated avatars without changing static collaboration badges',()=>{
 const railSource=html.split('\n').find(line=>line.includes("const rail=node('div','creator-rail')"))
 assert.ok(railSource)
 const source=html.slice(html.indexOf('function publicDirectorMedia('),html.indexOf('function publicPostImage('))
 const assetSource=html.slice(html.indexOf('function getAsset('),html.indexOf('const clipDimensions='))
 const result=runInNewContext(`
  const people={penny:{name:'Penny',mark:'♠'},kandy:{name:'Kandy',mark:'K'},jenna:{name:'Jenna',mark:'J',poster:'/jenna.webp',avatarIntro:'/jenna.mp4'},beth:{name:'Beth',mark:'B'},annie:{name:'Annie',mark:'A'},erica:{name:'Erica',mark:'E'}};
  const person='erica', card={append(x){this.rail=x}}, visited=[];
  const managed=new Map([
   ['penny',{content:{avatarId:'video'},media:[{id:'video',type:'video/mp4',hasThumbnail:true}]}],
   ['kandy',{content:{avatarId:'no-poster'},media:[{id:'no-poster',type:'video/mp4'}]}],
   ['beth',{content:{avatarId:'image'},media:[{id:'image',type:'image/webp'}]}]
  ]);
  const mediaUrl=id=>'/media/'+id,thumbnailUrl=id=>mediaUrl(id)+'?thumbnail=1';
  const node=(tag,cls,text)=>({tag,cls,text,children:[],events:{},classes:[],append(...items){this.children.push(...items);for(const item of items)item.parent=this},setAttribute(){},getAttribute(k){return this[k]||null},querySelector(){return this.children.flatMap(c=>c.children||[]).find(c=>c.tag==='video')||null},before(item){this.parent.children.unshift(item)},addEventListener(event,fn){this.events[event]=fn},classList:{add(){},remove(){}}});
  const button=(text,cls,onclick)=>({...node('button',cls,text),onclick});
  const document={createTextNode:text=>({tag:'text',text})};
  const window={matchMedia:()=>({matches:false})};
  const decorativeSource=(el,src)=>{el.source=src};
  const profile=who=>visited.push(who);
  ${assetSource}
  ${source}
  ${railSource}
  const portraits=card.rail.children.map(b=>b.children[0].children[0]);
  const circles=portraits.map(p=>p.children.find(c=>c.tag==='video')||p.children[0]);
  const v=circles[1],states=[];v.classList={add(c){states.push('show:'+c)},remove(c){states.push('hide:'+c)}};v.events.playing();v.events.pause();v.events.error();v.events.emptied();
  card.rail.children[2].onclick();
  ({circles:circles.map(({tag,source,poster,muted,loop,playsInline,src,text})=>({tag,source,poster,muted,loop,playsInline,src,text})),visited,fallback:portraits[1].children[0].text,states})
 `,{})
 const [penny,kandy,jenna,beth,annie]=result.circles
 assert.equal(penny.tag,'video');assert.equal(penny.source,'/media/video');assert.equal(penny.poster,'/media/video?thumbnail=1')
 assert.equal(jenna.tag,'video');assert.equal(jenna.source,'/jenna.mp4');assert.equal(jenna.poster,'/jenna.webp')
 assert.equal(kandy.tag,'video');assert.equal(result.fallback,'K');assert.equal(result.states.join(','),'show:avatar-playing,hide:avatar-playing,hide:avatar-playing,hide:avatar-playing');
 for(const avatar of [penny,kandy,jenna]){assert.equal(avatar.muted,true);assert.equal(avatar.loop,true);assert.equal(avatar.playsInline,true)}
 assert.equal(beth.tag,'img');assert.equal(beth.src,'/media/image')
 assert.equal(annie.tag,'text');assert.equal(annie.text,'A')
 assert.match(html,/\.creator-rail \.managed-avatar\{position:absolute;inset:0;width:100%;height:100%;object-fit:cover\}/)
 assert.match(html,/\.creator-rail video\.managed-avatar:not\(\[poster\]\):not\(\.avatar-playing\)\{opacity:0\}/)
 assert.equal(result.circles.length,5);assert.equal(result.visited.join(','),'jenna')
 assert.match(html,/function collaboratorBand\(p\)\{[\s\S]*?b\.append\(staticRing\(who\)/)
})

test('Beth has a real public Stripagram avatar with a WebP poster and no cover replacement',()=>{
 const peopleSource=html.slice(html.indexOf('const people='),html.indexOf('let posts='))
 const mediaSource=html.slice(html.indexOf('function publicDirectorMedia('),html.indexOf('function avatar('))
 const source=new Function('node','window','decorativeSource',peopleSource+mediaSource+';return {people,publicDirectorMedia}')
 const render=source((tag,cls)=>({tag,cls}),{matchMedia:()=>({matches:false})},(v,url)=>{v.src=url})
 const avatar=render.publicDirectorMedia('beth','managed-avatar')
 assert.equal(avatar.tag,'video')
 assert.equal(avatar.src,'/assets/beth/Beth-Stripagram-Avatar.mp4')
 assert.equal(avatar.poster,'/assets/beth/Beth-Stripagram-Avatar.webp')
 assert.equal(avatar.muted,true)
 assert.equal(avatar.loop,true)
 assert.equal(avatar.playsInline,true)
 assert.equal(avatar.autoplay,true)
 assert.equal(render.publicDirectorMedia('beth','managed-cover'),null)
 assert.equal(render.people.beth.className,'beth')
 assert.match(html,/\.portrait\.beth \.managed-avatar\{object-position:50% 12%\}/)
 const video=readFileSync(new URL('../public'+avatar.src,import.meta.url))
 const poster=readFileSync(new URL('../public'+avatar.poster,import.meta.url))
 assert.equal(video.toString('ascii',4,8),'ftyp')
 assert.equal(poster.toString('ascii',8,12),'WEBP')
 assert.ok(video.length>1000&&video.length<2000000)
 assert.ok(poster.length>1000)
})
